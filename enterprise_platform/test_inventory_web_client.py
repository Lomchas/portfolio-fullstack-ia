"""Cross-language acceptance: actual JS inventory model against ephemeral Python HTTP server."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path
from test_inventory_vertical import InventoryHarness

NODE_SCENARIO=r'''
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createClient,ApiError} from './web/client.mjs';
import {createInventoryModel} from './web/inventory.mjs';
const fixture=JSON.parse(readFileSync(0,'utf8'));
const origin=fixture.origin;
const keys=[];let dropFirst=true,committedResponseDropped=false;
const fetcher=async(path,options)=>{
 const response=await fetch(origin+path,options);
 if(path==='/api/v1/inventory/proposals'&&options.method==='POST'){
   keys.push(options.headers.get('Idempotency-Key'));
   if(dropFirst&&response.ok){dropFirst=false;await response.arrayBuffer();committedResponseDropped=true;throw new Error('Synthetic lost reply after commit');}
 }
 return response;
};
async function login(role){
 const c=createClient(fetcher);c.setToken(fixture.tokens[role]);
 const user=await c.me();assert.equal(user.role,role);
 const sites=await c.sites();assert.deepEqual(sites.items,['dock-1']);
 const m=createInventoryModel(c,user,sites.items);assert.equal(await m.load(),true);
 return {c,m};
}
const sku=m=>m.snapshot.stock.find(x=>x.sku==='SKU-03');
const operator=await login('operator'),baseline=operator.m.snapshot.summary;
assert.equal(sku(operator.m).quantity,30);
assert.equal(await operator.m.propose(sku(operator.m),27,'count-discrepancy'),false);
assert.equal(committedResponseDropped,true);
assert.ok(operator.m.snapshot.pending);assert.equal(operator.m.snapshot.fresh,false);
// Server has committed despite the missing client response, but stock must remain unchanged.
let remote=await operator.c.inventorySummary('dock-1');assert.equal(remote.proposals.pending,1);assert.equal(remote.unitsTotal,baseline.unitsTotal);
assert.equal(await operator.m.retry(),true);assert.equal(keys.length,2);assert.ok(keys[0]);assert.equal(keys[0],keys[1]);
assert.equal(operator.m.snapshot.pending,undefined);assert.equal(operator.m.snapshot.proposals.length,1);
assert.equal(sku(operator.m).quantity,30);assert.equal(operator.m.snapshot.summary.movementCount,baseline.movementCount);
const p=operator.m.snapshot.proposals[0];assert.equal(await operator.m.review(p,'approve'),false);
operator.m.clear();operator.c.clear();assert.equal(operator.m.snapshot.stock.length,0);assert.equal(operator.m.snapshot.siteId,'');assert.equal(await operator.m.load(),false);
await assert.rejects(operator.c.me(),e=>e instanceof ApiError&&e.status===401);
const supervisor=await login('supervisor');assert.equal(await supervisor.m.propose(sku(supervisor.m),28,'count-discrepancy'),false);
const pending=supervisor.m.snapshot.proposals.find(x=>x.id===p.id);assert.equal(pending.status,'pending');
assert.equal(await supervisor.m.review(pending,'approve'),true);assert.equal(sku(supervisor.m).quantity,27);assert.equal(sku(supervisor.m).revision,2);
assert.equal(supervisor.m.snapshot.summary.unitsTotal,baseline.unitsTotal-3);assert.equal(supervisor.m.snapshot.summary.movementCount,baseline.movementCount+1);
assert.equal(supervisor.m.snapshot.summary.proposals.approved,1);supervisor.m.clear();supervisor.c.clear();
const auditor=await login('auditor'),item=auditor.m.snapshot.proposals.find(x=>x.id===p.id);
assert.equal(item.status,'approved');assert.equal(await auditor.m.propose(sku(auditor.m),26,'count-discrepancy'),false);assert.equal(await auditor.m.review(item,'reject','invalid-count'),false);
await auditor.m.showAudit(item);assert.deepEqual(auditor.m.snapshot.audit.map(e=>[e.eventType,e.version,e.actorId]),[['inventory.adjustment.proposed.v1',1,'operator'],['inventory.adjustment.approved.v1',2,'supervisor']]);
assert.equal(auditor.m.snapshot.summary.movementCount,baseline.movementCount+1);
auditor.m.clear();auditor.c.clear();assert.deepEqual(auditor.m.snapshot.audit,[]);await assert.rejects(auditor.c.me(),e=>e instanceof ApiError&&e.status===401);
'''

class InventoryWebClientTest(unittest.TestCase):
    def test_node_model_real_http_lost_reply_and_authorized_review(self):
        node=shutil.which('node')
        if not node:self.skipTest('Node unavailable')
        version=subprocess.run([node,'--version'],capture_output=True,text=True,timeout=5,check=True).stdout.strip()
        self.assertTrue(version.startswith('v24.'),'Node 24 required for real client regression')
        with InventoryHarness() as fixture:
            # Ephemeral local credentials are transferred on stdin only. Never argv, files, or log output.
            payload={'origin':fixture.origin.removesuffix('/api/v1'),'tokens':{role:fixture.tokens['demo-a/'+role] for role in ('operator','supervisor','auditor')}}
            proc=subprocess.run([node,'--input-type=module','-e',NODE_SCENARIO],cwd=Path(__file__).resolve().parent,input=json.dumps(payload),capture_output=True,text=True,timeout=40)
            diagnostic=proc.stderr[-3000:]
            for token in payload['tokens'].values():diagnostic=diagnostic.replace(token,'[redacted]')
            self.assertEqual(proc.returncode,0,diagnostic)
            # Final verification through a separate HTTP client, independent of JS view state.
            self.assertEqual((fixture.stock()['quantity'],fixture.stock()['revision']),(27,2))
            _,body=fixture.call('/inventory/proposals?siteId=dock-1&status=all')
            self.assertEqual(len(body['items']),1);self.assertEqual(body['items'][0]['status'],'approved')

if __name__=='__main__':unittest.main()
