import test from "node:test";
import assert from "node:assert/strict";
import {createEnvelope,parseEnvelope,mergeById,OPS_MAX_BYTES,OPS_MAX_RECORDS} from "../public/lab/ops-envelope.mjs";
const example={kind:"incidents",source:"campo",id:"synthetic:shift-01",createdAt:"2026-12-31T09:00:00-05:00",
 records:[{id:"case-2",type:"calidad",priority:"alta",ageMinutes:3,team:"Calidad"},
 {team:"Calidad",ageMinutes:3,priority:"alta",type:"calidad",id:"case-2"},
 {id:"case-1",type:"calidad",priority:"baja",ageMinutes:1,team:"Calidad"}]};
test("envelope round trip, canonical keys, exact duplicates and first input order",()=>{
 const value=createEnvelope(example);
 assert.equal(value.schemaVersion,1); assert.equal(value.createdAt,"2026-12-31T14:00:00.000Z");
 assert.deepEqual(value.records.map(r=>r.id),["case-2","case-1"]);
 assert.deepEqual(parseEnvelope(JSON.stringify(value),{kind:"incidents",source:"campo"}),value);
 assert.deepEqual(Object.keys(value.records[0]),["ageMinutes","id","priority","team","type"]);
 assert.equal(example.records.length,3);
});
test("stable inventory fixture and idempotent, nonmutating merge",()=>{
 const record={id:"closure-01:0",closureId:"closure-01",siteId:"A",sku:"CAFE 01",product:"Café",expected:15,counted:17,delta:2};
 const env=createEnvelope({kind:"inventory-adjustments",source:"conteo",id:"adjustment-1",createdAt:"2026-12-31T00:00:00Z",records:[record]});
 const old=Object.freeze([]), incoming=Object.freeze(env.records.map(Object.freeze));
 const first=mergeById(old,incoming);
 assert.equal(first.added,1); assert.equal(first.duplicates,0);
 const again=mergeById(first.records,[{...record},{...record}]);
 assert.equal(again.added,0); assert.equal(again.duplicates,2); assert.deepEqual(again.records,first.records);
 assert.notEqual(again.records[0],first.records[0]); assert.equal(old.length,0);
});
test("conflicting IDs reject atomically in either source, even if keys reorder",()=>{
 const old=[{id:"x",meta:{a:1,b:2}}], incoming=[{id:"y"}, {id:"x",meta:{b:3,a:1}}];
 assert.throws(()=>mergeById(old,incoming),/contradictorio/);
 assert.deepEqual(old,[{id:"x",meta:{a:1,b:2}}]);
 assert.deepEqual(incoming,[{id:"y"},{id:"x",meta:{b:3,a:1}}]);
 assert.throws(()=>createEnvelope({...example,records:[{id:"x",a:1},{id:"x",a:2}]}),/contradictorio/);
 assert.equal(mergeById(old,[{id:"x",meta:{b:2,a:1}}]).duplicates,1);
});
test("version, expected source and kind, exact fields, ISO calendar and ids",()=>{
 const env=createEnvelope(example);
 for(const bad of [{...env,schemaVersion:2},{...env,unknown:true},{...env,records:null},{...env,id:"bad id"},
   {...env,id:"bad\n"},{...env,source:"ñ"},{...env,createdAt:"2026-02-30T00:00:00Z"},
   {...env,createdAt:"2026-12-31T00:00:00"},{...env,createdAt:"2026-12-31T00:00:00+14:01"},
   {...env,records:[{id:"x".repeat(129)}]},{...env,records:[["x"]]}]) assert.throws(()=>parseEnvelope(bad));
 assert.throws(()=>parseEnvelope(env,{kind:"not-incidents"})); assert.throws(()=>parseEnvelope(env,{source:"guardia"}));
 assert.throws(()=>parseEnvelope("{bad")); assert.throws(()=>parseEnvelope("null"));
 assert.deepEqual(createEnvelope({...example,records:[]}).records,[]);
});
test("prototype keys, accessors, cycles, sparse arrays and non-JSON data rejected",()=>{
 for(const key of ["__proto__","constructor","prototype"]) {
   const nested=JSON.parse('{"id":"x","nested":{"'+key+'":1}}');
   assert.throws(()=>createEnvelope({...example,records:[nested]}),/Clave/);
 }
 const inherited=Object.create({bad:true}); inherited.id="x";
 const cyclic={id:"x"}; cyclic.self=cyclic;
 const getter={id:"x"}; Object.defineProperty(getter,"secret",{enumerable:true,get(){throw Error("must not call")}});
 for(const row of [inherited,cyclic,getter,{id:"x",n:Infinity},{id:"x",x:undefined},{id:"x",a:Array(2)},{id:"x",date:new Date()}]) assert.throws(()=>createEnvelope({...example,records:[row]}));
 assert.equal({}.polluted,undefined);
});
test("record count and byte limits enforced before deduplication; combined merge cap",()=>{
 const records=Array.from({length:OPS_MAX_RECORDS},(_,i)=>({id:"id:"+i}));
 assert.equal(createEnvelope({...example,records}).records.length,OPS_MAX_RECORDS);
 assert.throws(()=>createEnvelope({...example,records:[...records,records[0]]}),/2000/);
 assert.throws(()=>mergeById(records,[{id:"new"}]),/2000/);
 assert.throws(()=>createEnvelope({...example,records:[{id:"x",body:"x".repeat(OPS_MAX_BYTES)}]}),/2 MiB/);
 assert.throws(()=>parseEnvelope(" ".repeat(OPS_MAX_BYTES+1)),/2 MiB/);
 assert.throws(()=>mergeById([{id:"x",body:"é".repeat(500000)}],[{id:"y",body:"é".repeat(600000)}]),/2 MiB/);
});
