import test from "node:test";
import assert from "node:assert/strict";
import {readCrmStorage, writeCrmStorage, serializeCrm, storedShape, shouldPersist, STORAGE_KEY, completeBackup, restoreCrmStorage} from "../app/lib/persistence.ts";

function storage(raw, failWrite=false) {
  let value=raw, writes=0;
  return {access:()=>({getItem(key){assert.equal(key,STORAGE_KEY);return value;},setItem(key,next){assert.equal(key,STORAGE_KEY);writes++;if(failWrite)throw new Error("quota");value=next;}}),
    get raw(){return value;},get writes(){return writes;},external(next){value=next;}};
}
const fallback={hydrated:true,leads:[{id:"seed"}]};
const sanitize=x=>x?.leads instanceof Array ? {...x,hydrated:true} : null;
test("invalid JSON and invalid shape are preserved exactly without writing",()=>{
  for (const raw of ["", "{not json", "null", '{"leads":null}', '{"leads":[1]}']) {
    const s=storage(raw);
    const result=readCrmStorage(s.access,fallback,x=>x?.leads?.every?.(l=>typeof l?.id==="string")?sanitize(x):null);
    assert.equal(result.kind,"invalid");assert.equal(result.raw,raw);assert.deepEqual(result.state,fallback);
    assert.equal(shouldPersist("invalid",false,false,serializeCrm(fallback),"other"),false);assert.equal(s.raw,raw);assert.equal(s.writes,0);
  }
});
test("valid snapshot retained and no hydration write even with formatting",()=>{
  const raw=' { "leads": [{"id":"actual"}] } ';
  const s=storage(raw);const result=readCrmStorage(s.access,fallback,sanitize);
  assert.equal(result.kind,"valid");assert.equal(result.state.leads[0].id,"actual");
  const baseline=serializeCrm(result.state);assert.equal(shouldPersist("ready",false,false,baseline,baseline),false);
  const next=serializeCrm({...result.state,leads:[{id:"actual"},{id:"new"}]});
  assert.equal(shouldPersist("ready",false,false,next,baseline),true);
  assert.equal(writeCrmStorage(s.access,result.raw,next).kind,"saved");
  assert.equal(s.raw,next);assert.equal(s.writes,1);assert.equal(JSON.parse(next).hydrated,undefined);
});
test("first visit does not save seed on hydration but can save edits",()=>{
  const s=storage(null);const r=readCrmStorage(s.access,fallback,sanitize);
  assert.equal(r.kind,"empty");assert.equal(s.writes,0);assert.equal(writeCrmStorage(s.access,null,'{"leads":[]}').kind,"saved");
});
test("quota error keeps previous data and only explicit retry allowed",()=>{
  const s=storage("original",true);
  assert.equal(writeCrmStorage(s.access,"original","next").kind,"write-error");assert.equal(s.raw,"original");
  assert.equal(shouldPersist("write-error",false,false,"next","original"),false);
  assert.equal(shouldPersist("write-error",false,true,"next","original"),true);
});
test("conflict does not overwrite newer storage; explicit reset may replace read value",()=>{
  const s=storage("old");s.external("newer");
  const r=writeCrmStorage(s.access,"old","next");assert.equal(r.kind,"conflict");assert.equal(r.raw,"newer");assert.equal(s.writes,0);
  assert.equal(shouldPersist("conflict",false,false,"next","old"),false);
  assert.equal(shouldPersist("invalid",true,false,"seed","old"),true);
  assert.equal(writeCrmStorage(s.access,"newer","seed").kind,"saved");
});
test("blocked storage and exceptions never cause seed writes",()=>{
  const r=readCrmStorage(()=>{throw Error("blocked");},fallback,sanitize);
  assert.equal(r.kind,"unavailable");assert.equal(shouldPersist(r.kind,false,false,"next","baseline"),false);
  const s=storage("{}"); const thrown=readCrmStorage(s.access,fallback,()=>{throw Error("malformed");});
  assert.equal(thrown.kind,"invalid");assert.equal(s.writes,0);
});
test("structurally unsafe records and nested fields rejected",()=>{
  const base={users:[],pipelines:[],leads:[],activities:[],quotes:[],settings:{tags:[]}};
  assert.equal(storedShape(base),true);
  assert.equal(storedShape({...base,pipelines:[null]}),false);
  assert.equal(storedShape({...base,settings:{tags:"bad"}}),false);
  assert.equal(storedShape({...base,quotes:[{items:"invalid"}]}),false);
  assert.equal(storedShape({...base,leads:[{id:"only-id",tags:[]}]}),false);
});

const validBackup=()=>({
 users:[{id:"u",name:"User",role:"admin",email:"test@example.invalid",avatarColor:"blue"}],
 pipelines:[{id:"p",name:"Sales",description:"Demo",stages:[{id:"s",name:"New",color:"blue",probability:10,order:0}]}],
 leads:[{id:"l",name:"Contact",company:"Demo",email:"",phone:"",value:10,currency:"COP",pipelineId:"p",stageId:"s",status:"open",ownerId:"u",tags:[],source:"",expectedClose:"",createdAt:"2027-01-01",updatedAt:"2027-01-01"}],
 activities:[{id:"a",leadId:"l",type:"nota",title:"Test",detail:"",date:"2027-01-01",done:false,createdBy:"u"}],
 quotes:[{id:"q",leadId:"l",number:"Q1",items:[{id:"i",description:"Item",qty:1,price:10}],discount:0,tax:0,status:"borrador",notes:"",createdAt:"2027-01-01",validUntil:"2027-02-01"}],
 settings:{companyName:"Demo",currency:"COP",lossReasons:[],tags:[],activePipelineId:"p",activeRole:"admin",activeUserId:"u"}
});
test("full backups round trip without dropping relationships",()=>{
 const backup=validBackup(),s=storage("old");assert.equal(completeBackup(backup),true);
 assert.equal(restoreCrmStorage(s.access,"old",backup).kind,"saved");assert.deepEqual(JSON.parse(s.raw),backup);
});
test("incomplete and orphaned backups reject without writing",()=>{
 for(const alter of [b=>delete b.activities,b=>delete b.settings.tags,b=>b.leads[0].stageId="missing",b=>b.activities[0].createdBy="missing",b=>b.quotes[0].leadId="missing",b=>b.users.push(b.users[0])]){
   const b=validBackup(),s=storage("original");alter(b);assert.equal(completeBackup(b),false);
   assert.throws(()=>restoreCrmStorage(s.access,"original",b));assert.equal(s.writes,0);assert.equal(s.raw,"original");
 }
});
test("restore rejects changes since file reading began",()=>{
 const b=validBackup(),s=storage("original");s.external("later-tab");assert.equal(restoreCrmStorage(s.access,"original",b).kind,"conflict");
 assert.equal(s.raw,"later-tab");assert.equal(s.writes,0);
});
