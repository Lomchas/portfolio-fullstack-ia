import test from "node:test";
import assert from "node:assert/strict";
import {sameSnapshot,mutateSnapshot,LocalConflictError} from "../public/lab/offline.mjs";

// Simulates serialized read-write transactions, not a replacement for browser
// IndexedDB testing. The app invokes this exact mutation function.
function model(initial) {
  let data=structuredClone(initial),tail=Promise.resolve(),writes=0;
  return {
    get data(){return structuredClone(data);},get writes(){return writes;},
    transaction(name,mode) {
      assert.equal(name,"entries");assert.equal(mode,"readwrite");
      let draft,aborted=false,done;
      const prior=tail;tail=new Promise(resolve=>{done=resolve;});
      const txn={objectStore:()=>({
        getAll(){const request={};prior.then(()=>{
          draft=structuredClone(data);request.result=structuredClone(draft);request.onsuccess();
          if(!aborted){data=draft;txn.oncomplete();done();}
        });return request;},
        add(row){if(draft.some(r=>r.id===row.id))throw Error("duplicate");draft.push(structuredClone(row));writes++;},
        put(row){draft=draft.filter(r=>r.id!==row.id);draft.push(structuredClone(row));writes++;},
        delete(id){draft=draft.filter(r=>r.id!==id);writes++;},
        clear(){draft=[];writes++;}
      }),abort(){aborted=true;txn.onabort();done();}};
      return txn;
    }
  };
}
test("snapshot ignores UI sort but rejects stale record, added row or missing expected state",()=>{
  const a={id:"a",qty:1},b={id:"b",qty:2};
  assert.equal(sameSnapshot([a,b],[b,a]),true);
  assert.equal(sameSnapshot([a,b],[{...a,qty:2},b]),false);
  assert.equal(sameSnapshot([a,b],[a]),false);
  assert.equal(sameSnapshot([],undefined),false);
  assert.equal(sameSnapshot([a,b],[a,a]),false);
});
test("two concurrent Conteo commands using same snapshot allow one, reject outdated second",async()=>{
  const before=[{id:"count",time:1,qty:1}],db=model(before);
  const first=mutateSnapshot(db,before,s=>s.add({id:"one",time:2,qty:1}));
  const second=mutateSnapshot(db,before,s=>s.add({id:"two",time:2,qty:1}));
  await first;await assert.rejects(second,LocalConflictError);
  assert.deepEqual(db.data.map(r=>r.id),["count","one"]);assert.equal(db.writes,1);
});
test("Campo stale close/delete cannot overwrite a resolution from another tab",async()=>{
  const before=[{id:"finding",closed:null}],db=model(before);
  await mutateSnapshot(db,before,s=>s.put({id:"finding",closed:{reviewer:"QA"}}));
  await assert.rejects(mutateSnapshot(db,before,s=>s.delete("finding")),LocalConflictError);
  assert.equal(db.data[0].closed.reviewer,"QA");
});
test("restore compares snapshot before replacing and failure leaves records unchanged",async()=>{
  const before=[{id:"before"}],db=model(before);
  await mutateSnapshot(db,before,s=>s.add({id:"new"}));
  await assert.rejects(mutateSnapshot(db,before,s=>{s.clear();s.add({id:"backup"});}),LocalConflictError);
  const actual=db.data;
  await assert.rejects(mutateSnapshot(db,actual,s=>{s.clear();s.add({id:"same"});s.add({id:"same"});}),/duplicate/);
  assert.deepEqual(db.data,actual);
  await mutateSnapshot(db,actual,s=>{s.clear();s.add({id:"restored"});});
  assert.deepEqual(db.data,[{id:"restored"}]);
});
