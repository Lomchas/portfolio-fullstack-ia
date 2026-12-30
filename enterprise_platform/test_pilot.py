import json
import sqlite3
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from uuid import uuid4

from server import make_server,seed,open_db

class PilotTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.db=str(Path(self.temp.name)/'test.sqlite')
        self.tokens=seed(self.db)
        self.start()
    def start(self):
        self.server=make_server(self.db,0)
        self.origin=f'http://127.0.0.1:{self.server.server_port}/api/v1'
        self.thread=threading.Thread(target=self.server.serve_forever,daemon=True)
        self.thread.start()
    def stop(self):
        self.server.shutdown(); self.server.server_close(); self.thread.join()
    def tearDown(self):
        self.stop(); self.temp.cleanup()
    def call(self,path,actor='demo-a/operator',data=None,key=None):
        h={}
        if actor: h['Authorization']='Bearer '+self.tokens[actor]
        if data is not None: h['Content-Type']='application/json'; h['Idempotency-Key']=key or str(uuid4())
        req=Request(self.origin+path,headers=h,data=None if data is None else json.dumps(data).encode())
        try:
            with urlopen(req,timeout=5) as r: return r.status,json.load(r)
        except HTTPError as e: return e.code,json.load(e)
    def finding(self,site='dock-1'):
        return dict(id=str(uuid4()),siteId=site,category='quality',priority='high',detectedAt='2026-12-30T12:00:00Z')
    def report(self,data=None,actor='demo-a/operator',key=None):
        data=data or self.finding(); status,response=self.call('/findings',actor,data,key)
        self.assertEqual(status,201,response); return response['incident']
    def assign(self,id_,version=1,assignee='operator',actor='demo-a/supervisor',key=None):
        return self.call(f'/incidents/{id_}/assign',actor,dict(version=version,assignee=assignee),key)
    def verify(self,id_,version=2,actor='demo-a/supervisor',key=None):
        return self.call(f'/findings/{id_}/verify',actor,dict(version=version,result='corrected'),key)
    def test_flow_restart_audit(self):
        row=self.report(); id_=row['id']
        self.assertEqual(row['status'],'open')
        self.assertEqual(self.assign(id_)[1]['incident']['version'],2)
        self.assertEqual(self.verify(id_)[1]['incident']['status'],'closed')
        self.stop(); self.start()
        self.assertEqual(self.call('/incidents')[1]['items'][0]['status'],'closed')
        status,body=self.call(f'/incidents/{id_}/audit','demo-a/auditor')
        self.assertEqual(status,200); self.assertEqual([e['aggregateVersion'] for e in body['items']],[1,2,3])
        self.assertEqual([e['eventType'] for e in body['items']],['campo.hallazgo.reportado.v1','guardia.incidencia.asignada.v1','campo.hallazgo.verificado.v1'])
        conn=open_db(self.db)
        with self.assertRaises(sqlite3.IntegrityError): conn.execute('DELETE FROM audit_events')
        conn.close()
    def test_roles_sites_and_tenant_isolation(self):
        d=self.finding(); id_=self.report(d)['id']
        self.assertEqual(self.call('/incidents',None)[0],401)
        self.assertEqual(self.call('/incidents','demo-b/operator')[1]['items'],[])
        self.assertEqual(self.call('/incidents','demo-a/other-site')[1]['items'],[])
        self.assertEqual(self.assign(id_,actor='demo-b/supervisor')[0],404)
        self.assertEqual(self.assign(id_,actor='demo-a/other-site')[0],404)
        self.assertEqual(self.assign(id_,actor='demo-a/operator')[0],403)
        self.assertEqual(self.call('/findings','demo-a/auditor',self.finding())[0],403)
        self.assertEqual(self.assign(id_,assignee='other-site')[0],422)
        self.assertEqual(self.assign(id_,assignee='auditor')[0],422)
        self.assertEqual(self.call('/findings','demo-a/operator',self.finding('dock-2'))[0],404)
        self.assertEqual(self.call(f'/incidents/{id_}/audit','demo-b/auditor')[0],404)
        self.assertEqual(self.call(f'/incidents/{id_}/audit','demo-a/operator')[0],403)
        self.report(d,actor='demo-b/operator') # same ID, different tenant
        self.assertEqual(self.call('/incidents','demo-b/operator')[1]['items'][0]['id'],id_)
    def test_idempotency_and_conflicts(self):
        d=self.finding(); key=str(uuid4()); orig=self.report(d,key=key)
        self.assertEqual(self.report(d,key=key),orig)
        self.assertEqual(self.call('/findings',data=dict(d,priority='low'),key=key)[0],409)
        self.assertEqual(self.call('/findings',data=d)[0],409)
        key2=str(uuid4())
        first=self.assign(orig['id'],key=key2); self.assertEqual(first[0],200)
        self.assertEqual(self.assign(orig['id'],key=key2),first)
        status,body=self.assign(orig['id'])
        self.assertEqual(status,409); self.assertEqual(body['error']['currentVersion'],2)
        key3=str(uuid4()); result=self.verify(orig['id'],key=key3)
        self.assertEqual(result[0],200); self.assertEqual(self.verify(orig['id'],key=key3),result)
        self.assertEqual(self.assign(orig['id'],version=3)[0],409)
    def test_validation_and_separation(self):
        d=self.finding()
        for change in [dict(tenantId='demo-b'),dict(siteId='../dock-1'),dict(category=None),dict(priority='invalid'),dict(id='bad'),dict(detectedAt='2026-02-30T00:00:00Z')]:
            self.assertIn(self.call('/findings',data=dict(d,**change))[0],(404,422))
        self.assertEqual(self.call('/incidents')[1]['items'],[])
        id_=self.report(d)['id']; self.assertEqual(self.verify(id_,1)[0],409)
        self.assertEqual(self.assign(id_,assignee='supervisor')[0],200)
        self.assertEqual(self.verify(id_)[0],403)
        self.assertEqual(self.assign(id_,version=2,assignee='operator')[0],200)
        self.assertEqual(self.verify(id_,version=3)[0],200)
    def test_concurrent_replay_100(self):
        d=self.finding(); key=str(uuid4())
        with ThreadPoolExecutor(max_workers=8) as pool:
            results=list(pool.map(lambda _:self.call('/findings',data=d,key=key),range(100)))
        self.assertTrue(all(r==results[0] and r[0]==201 for r in results))
        self.assertEqual(len(self.call('/incidents')[1]['items']),1)
        self.assertEqual(len(self.call(f"/incidents/{d['id']}/audit",'demo-a/auditor')[1]['items']),1)
    def test_transaction_rollback(self):
        conn=open_db(self.db); conn.execute("CREATE TRIGGER fail_event BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'injected'); END"); conn.close()
        d=self.finding(); key=str(uuid4())
        self.assertEqual(self.call('/findings',data=d,key=key)[0],503)
        self.assertEqual(self.call('/incidents')[1]['items'],[])
        conn=open_db(self.db); self.assertEqual(conn.execute('SELECT count(*) FROM commands').fetchone()[0],0); conn.execute('DROP TRIGGER fail_event'); conn.close()
        self.report(d,key=key)
    def test_http_input(self):
        for data,ctype,expected in [(b'{"a":1,"a":2}','application/json',400),(b'{','application/json',400),(b'{}','text/plain',415),(b' '*8193,'application/json',413)]:
            req=Request(self.origin+'/findings',data=data,headers={'Authorization':'Bearer '+self.tokens['demo-a/operator'],'Content-Type':ctype,'Idempotency-Key':str(uuid4())})
            with self.assertRaises(HTTPError) as e: urlopen(req,timeout=5)
            self.assertEqual(e.exception.code,expected)
        self.assertEqual(self.call('/findings',data=self.finding(),key='not-uuid')[0],422)

if __name__=='__main__': unittest.main()
