"""Real HTTP acceptance of the synthetic inventory approval vertical."""
import json
import tempfile
import subprocess
import sys
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request,urlopen
from uuid import uuid4
from server import make_server,seed

class InventoryHarness:
    def __enter__(self):
        self.temp=tempfile.TemporaryDirectory()
        self.db=str(Path(self.temp.name)/'inventory.sqlite')
        # Keep synthetic bearer tokens in memory only; never print or persist plaintext.
        self.tokens=seed(self.db)
        self.start();return self
    def start(self):
        self.server=make_server(self.db,0)
        self.origin=f'http://127.0.0.1:{self.server.server_port}/api/v1'
        self.thread=threading.Thread(target=self.server.serve_forever,daemon=True);self.thread.start()
    def stop(self):
        self.server.shutdown();self.server.server_close();self.thread.join()
    def __exit__(self,*_):
        self.stop();self.tokens.clear();self.temp.cleanup()
    def call(self,path,actor='demo-a/operator',data=None,key=None):
        h={}
        if actor:h['Authorization']='Bearer '+self.tokens[actor]
        if data is not None:h.update({'Content-Type':'application/json','Idempotency-Key':key or str(uuid4())})
        request=Request(self.origin+path,headers=h,data=None if data is None else json.dumps(data).encode())
        try:
            with urlopen(request,timeout=10) as result:return result.status,json.load(result)
        except HTTPError as e:
            try:return e.code,json.load(e)
            finally:e.close()
    def snapshot_restore(self):
        backup=str(Path(self.temp.name)/'backup.sqlite');restored=str(Path(self.temp.name)/'restored.sqlite')
        cli=lambda action,source,target: subprocess.run([sys.executable,str(Path(__file__).with_name('server.py')),action,'--db',source,'--output',target],capture_output=True,text=True,timeout=15)
        if cli('backup',self.db,backup).returncode!=0:raise AssertionError('Backup CLI failed')
        original=Path(backup).read_bytes()
        if cli('backup',self.db,backup).returncode==0 or Path(backup).read_bytes()!=original:raise AssertionError('Backup overwritten')
        if cli('restore',backup,restored).returncode!=0:raise AssertionError('Restore CLI failed')
        self.stop();self.db=restored;self.start()
    def create_proposal(self, counted=27, expected=30, revision=1):
        request={'id':str(uuid4()),'siteId':'dock-1','sku':'SKU-03','expectedStock':expected,
                 'expectedRevision':revision,'counted':counted,'reason':'count-discrepancy'}
        key=str(uuid4());status,response=self.call('/inventory/proposals',data=request,key=key)
        if status!=201:raise AssertionError(f'Expected proposal 201; got {status}')
        return {'request':request,'key':key,'status':status,'response':response,'id':request['id']}
    def replay_proposal(self,setup):return self.call('/inventory/proposals',data=setup['request'],key=setup['key'])
    def stock(self,actor='demo-a/operator',site='dock-1'):
        status,data=self.call(f'/inventory/stock?siteId={site}&sku=SKU-03',actor)
        if status!=200 or len(data.get('items',[]))!=1:raise AssertionError(f'Expected one stock row; got {status}')
        return data['items'][0]
    def summary(self):return self.call('/inventory/summary?siteId=dock-1','demo-a/auditor')[1]
    def decision(self,proposal_id,actor='demo-a/supervisor',method='approve',key=None):
        data={'version':1}
        if method=='reject':data['reason']='insufficient-evidence'
        return self.call(f'/inventory/proposals/{proposal_id}/{method}',actor,data,key)
    def audit(self,proposal_id,actor='demo-a/auditor'):
        return self.call(f'/inventory/proposals/{proposal_id}/audit',actor)

class InventoryVerticalTest(unittest.TestCase):
    def test_real_http_review_100_retries_and_restore(self):
        with InventoryHarness() as f:
            original=f.stock();self.assertEqual((original['quantity'],original['revision']),(30,1))
            tenant_b=f.stock('demo-b/operator');site_b=f.stock('demo-a/other-site','dock-2')
            baseline=f.summary();proposal=f.create_proposal();pid=proposal['id']
            self.assertEqual(proposal['response']['proposal']['status'],'pending')
            self.assertEqual(f.stock(),original)
            with ThreadPoolExecutor(max_workers=4) as pool:
                results=list(pool.map(lambda _:f.replay_proposal(proposal),range(100)))
            self.assertTrue(all(r==(201,proposal['response']) for r in results))
            self.assertEqual(len(f.call('/inventory/proposals?siteId=dock-1&status=all')[1]['items']),1)
            self.assertEqual(f.summary()['movementCount'],baseline['movementCount'])
            self.assertEqual(f.audit(pid)[0],200);self.assertEqual(len(f.audit(pid)[1]['items']),1)
            for actor in ('demo-a/operator','demo-a/auditor'):
                self.assertEqual(f.decision(pid,actor=actor)[0],403)
            for actor in ('demo-a/other-site','demo-b/supervisor'):
                self.assertEqual(f.decision(pid,actor=actor)[0],404)
            key=str(uuid4());approved=f.decision(pid,key=key)
            self.assertEqual(approved[0],200);self.assertEqual(approved[1]['proposal']['status'],'approved')
            self.assertEqual((f.stock()['quantity'],f.stock()['revision']),(27,2))
            self.assertEqual(f.stock('demo-b/operator'),tenant_b);self.assertEqual(f.stock('demo-a/other-site','dock-2'),site_b)
            expected_audit=f.audit(pid);self.assertEqual(expected_audit[0],200);self.assertEqual(len(expected_audit[1]['items']),2)
            events=expected_audit[1]['items']
            self.assertEqual([(e['eventType'],e['version'],e['actorId']) for e in events],[('inventory.adjustment.proposed.v1',1,'operator'),('inventory.adjustment.approved.v1',2,'supervisor')])
            self.assertEqual(events[0]['details']['delta'],-3)
            self.assertEqual({k:events[1]['details'][k] for k in ('before','after','delta','revisionAfter')},{'before':30,'after':27,'delta':-3,'revisionAfter':2})
            self.assertEqual(events[1]['details']['movementId'],approved[1]['movement']['id'])
            self.assertEqual(f.audit(pid,'demo-b/auditor')[0],404)
            self.assertEqual(f.audit(pid,'demo-a/operator')[0],403)
            summary=f.summary();self.assertEqual(summary['movementCount'],baseline['movementCount']+1);self.assertEqual(summary['unitsTotal'],baseline['unitsTotal']-3)
            f.snapshot_restore()
            self.assertEqual(f.audit(pid),expected_audit);self.assertEqual(f.summary(),summary)
            self.assertEqual(f.decision(pid,key=key),approved);self.assertEqual(f.replay_proposal(proposal),(201,proposal['response']))
            self.assertEqual(f.stock()['quantity'],27);self.assertEqual(f.summary(),summary)
    def test_reject_and_concurrent_approval_are_atomic(self):
        with InventoryHarness() as f:
            baseline=f.summary();p=f.create_proposal();pid=p['id']
            rejected=f.decision(pid,method='reject');self.assertEqual(rejected[0],200);self.assertEqual(rejected[1]['proposal']['status'],'rejected')
            self.assertEqual(f.stock()['quantity'],30);self.assertEqual(f.summary()['movementCount'],baseline['movementCount'])
            self.assertEqual(f.decision(pid)[0],409)
            events=f.audit(pid)[1]['items'];self.assertEqual(events[-1]['eventType'],'inventory.adjustment.rejected.v1');self.assertEqual(events[-1]['details'],{'reason':'insufficient-evidence'})
            p=f.create_proposal(counted=26);pid=p['id']
            with ThreadPoolExecutor(max_workers=2) as pool:
                result=list(pool.map(lambda _:f.decision(pid),range(2)))
            self.assertEqual(sorted(r[0] for r in result),[200,409]);self.assertEqual(f.stock()['quantity'],26)
            self.assertEqual(f.summary()['movementCount'],baseline['movementCount']+1)
            self.assertEqual(len(f.audit(pid)[1]['items']),2)

if __name__=='__main__':unittest.main()
