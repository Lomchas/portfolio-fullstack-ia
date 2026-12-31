import json
import sqlite3
import subprocess
import sys
from datetime import datetime,timezone
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from uuid import uuid4

from server import make_server,seed,open_db,canonical,sha,init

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
    def correct(self,id_,version=2,actor='demo-a/operator',key=None):
        return self.call(f'/findings/{id_}/correct',actor,dict(version=version,result='corrected'),key)
    def verify(self,id_,version=3,actor='demo-a/supervisor',key=None):
        return self.call(f'/findings/{id_}/verify',actor,dict(version=version,result='corrected'),key)
    def test_flow_restart_audit(self):
        row=self.report(); id_=row['id']
        self.assertEqual(row['status'],'open')
        self.assertEqual(self.assign(id_)[1]['incident']['version'],2)
        self.assertEqual(self.correct(id_)[1]['incident']['status'],'corrected')
        self.assertEqual(self.verify(id_)[1]['incident']['status'],'closed')
        self.stop(); self.start()
        self.assertEqual(self.call('/incidents')[1]['items'][0]['status'],'closed')
        status,body=self.call(f'/incidents/{id_}/audit','demo-a/auditor')
        self.assertEqual(status,200); self.assertEqual([e['aggregateVersion'] for e in body['items']],[1,2,3,4])
        self.assertEqual([e['eventType'] for e in body['items']],['campo.hallazgo.reportado.v1','guardia.incidencia.asignada.v1','campo.hallazgo.corregido.v1','campo.hallazgo.verificado.v1'])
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
        key_correct=str(uuid4()); corrected=self.correct(orig['id'],key=key_correct)
        self.assertEqual(corrected[0],200); self.assertEqual(self.correct(orig['id'],key=key_correct),corrected)
        key3=str(uuid4()); result=self.verify(orig['id'],key=key3)
        self.assertEqual(result[0],200); self.assertEqual(self.verify(orig['id'],key=key3),result)
        self.assertEqual(self.assign(orig['id'],version=4)[0],409)
        self.assertEqual(self.correct(orig['id'],key=key_correct),corrected)
    def test_validation_and_separation(self):
        d=self.finding()
        for change in [dict(tenantId='demo-b'),dict(siteId='../dock-1'),dict(category=None),dict(priority='invalid'),dict(id='bad'),dict(detectedAt='2026-02-30T00:00:00Z')]:
            self.assertIn(self.call('/findings',data=dict(d,**change))[0],(404,422))
        self.assertEqual(self.call('/incidents')[1]['items'],[])
        id_=self.report(d)['id']; self.assertEqual(self.verify(id_,1)[0],409)
        self.assertEqual(self.assign(id_,assignee='supervisor')[0],200)
        self.assertEqual(self.verify(id_,version=2)[0],409)
        self.assertEqual(self.correct(id_,actor='demo-a/operator')[0],403)
        self.assertEqual(self.assign(id_,version=2,assignee='operator')[0],200)
        self.assertEqual(self.correct(id_,version=3)[0],200)
        self.assertEqual(self.verify(id_,version=4)[0],200)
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

    def test_received_at_independent_and_immutable(self):
        future=self.finding(); future['detectedAt']='2099-12-31T23:59:59Z'
        before=datetime.now(timezone.utc)
        row=self.report(future)
        after=datetime.now(timezone.utc)
        received=datetime.fromisoformat(row['receivedAt'])
        # The server truncates to milliseconds.
        self.assertGreaterEqual(received.timestamp(),before.timestamp()-0.001)
        self.assertLessEqual(received,after)
        self.assertNotEqual(row['receivedAt'],row['detectedAt'])
        self.assertEqual(self.assign(row['id'])[1]['incident']['receivedAt'],row['receivedAt'])
        conn=open_db(self.db)
        with self.assertRaises(sqlite3.IntegrityError):
            conn.execute("UPDATE incidents SET received_at='2099-01-01T00:00:00Z'")
        conn.close()

    def test_backup_restore_cli_wal_and_no_overwrite(self):
        d=self.finding(); key=str(uuid4())
        # Hold a connection so the committed WAL need not be checkpointed.
        source=open_db(self.db)
        source.execute('SELECT count(*) FROM tenants').fetchone()
        self.report(d,key=key)
        self.assertTrue(Path(self.db+'-wal').is_file())
        backup=str(Path(self.temp.name)/'backup.sqlite')
        restored=str(Path(self.temp.name)/'restored.sqlite')
        tool=str(Path(__file__).with_name('server.py'))
        def cli(action,src,dst):
            return subprocess.run([sys.executable,tool,action,'--db',src,'--output',dst],capture_output=True,text=True,timeout=15)
        self.assertEqual(cli('backup',self.db,backup).returncode,0)
        saved=Path(backup).read_bytes()
        self.assertNotEqual(cli('backup',self.db,backup).returncode,0)
        self.assertEqual(Path(backup).read_bytes(),saved)
        self.assertEqual(self.assign(d['id'])[0],200)
        self.assertEqual(cli('restore',backup,restored).returncode,0)
        self.assertNotEqual(cli('restore',backup,self.db).returncode,0)
        source.close()
        self.stop(); self.db=restored; self.start()
        self.assertEqual(self.call('/incidents')[1]['items'][0]['status'],'open')
        self.assertEqual(len(self.call(f"/incidents/{d['id']}/audit",'demo-a/auditor')[1]['items']),1)
        self.assertEqual(self.report(d,key=key)['version'],1)
        self.assertEqual(self.assign(d['id'])[0],200)

    def test_correction_separation_and_timestamps(self):
        id_=self.report()['id']
        self.assertEqual(self.correct(id_,version=1)[0],409)
        self.assertEqual(self.assign(id_,assignee='supervisor')[0],200)
        self.assertEqual(self.correct(id_,actor='demo-b/supervisor')[0],404)
        self.assertEqual(self.correct(id_,actor='demo-a/other-site')[0],404)
        self.assertEqual(self.correct(id_,actor='demo-a/auditor')[0],403)
        self.assertEqual(self.correct(id_,actor='demo-a/operator')[0],403)
        before=datetime.now(timezone.utc)
        status,body=self.correct(id_,actor='demo-a/supervisor')
        self.assertEqual(status,200)
        row=body['incident']
        self.assertEqual(row['corrector'],'supervisor')
        self.assertGreaterEqual(datetime.fromisoformat(row['correctedAt']).timestamp(),before.timestamp()-.001)
        self.assertEqual(self.verify(id_)[0],403)
        self.assertEqual(self.assign(id_,version=3,assignee='operator')[0],409)
        conn=open_db(self.db)
        with self.assertRaises(sqlite3.IntegrityError):
            conn.execute("UPDATE incidents SET assignee='operator',corrector='operator' WHERE id=?",(id_,))
        conn.close()
        self.assertEqual(self.call('/incidents')[1]['items'][0]['corrector'],'supervisor')

    def test_correction_vs_reassign_race(self):
        id_=self.report()['id']; self.assertEqual(self.assign(id_)[0],200)
        with ThreadPoolExecutor(max_workers=2) as pool:
            one=pool.submit(self.correct,id_)
            two=pool.submit(self.assign,id_,version=2,assignee='supervisor')
            results=[one.result(),two.result()]
        self.assertEqual(sorted(status for status,_ in results),[200,409])
        row=self.call('/incidents')[1]['items'][0]
        if row['status']=='corrected':
            self.assertEqual(row['corrector'],'operator')
            self.assertEqual(self.assign(id_,version=3,assignee='supervisor')[0],409)
        else:
            self.assertEqual(row['assignee'],'supervisor')
            self.assertEqual(self.correct(id_,version=3)[0],403)

    def test_explicit_migration_preserves_source_and_history(self):
        # Build actual legacy schema using revision-controlled fixture, not reverse-altering v3.
        for version in (0,1,2):
            with self.subTest(version=version):
                source=str(Path(self.temp.name)/f'legacy{version}.sqlite')
                dest=str(Path(self.temp.name)/f'v4-{version}.sqlite')
                legacy=open_db(source)
                legacy.executescript((Path(__file__).parent/'fixtures/schema_v0.sql').read_text())
                current=open_db(self.db)
                for table in ('tenants','sites','actors','memberships'):
                    rows=current.execute('SELECT * FROM '+table).fetchall()
                    legacy.executemany('INSERT INTO '+table+' VALUES ('+','.join('?' for _ in rows[0])+')',[tuple(r) for r in rows])
                current.close()
                data=self.finding(); id_=data['id']; stamp='2026-12-30T12:00:00.000Z'
                legacy.execute('INSERT INTO incidents VALUES (?,?,?,?,?,?,?,?,?,?)',('demo-a',id_,'dock-1','quality','high',stamp,'closed','operator',3,stamp))
                details=canonical({'siteId':'dock-1'})
                for revision,actor,event in [(1,'operator','campo.hallazgo.reportado.v1'),(2,'supervisor','guardia.incidencia.asignada.v1'),(3,'supervisor','campo.hallazgo.verificado.v1')]:
                    legacy.execute('INSERT INTO audit_events VALUES (?,?,?,?,?,?,?,?,?)',('demo-a',str(uuid4()),id_,actor,event,revision,stamp,str(uuid4()),details))
                key=str(uuid4()); old_payload={'incident':{'id':id_,'status':'closed','version':3}}
                old_command={'version':2,'result':'corrected'}
                legacy.execute('INSERT INTO commands VALUES (?,?,?,?,?,?,?)',('demo-a','supervisor',key,f'/api/v1/findings/{id_}/verify',sha(canonical(old_command)),200,canonical(old_payload)))
                if version==1:
                    legacy.execute('PRAGMA user_version=1')
                if version==2:
                    legacy.execute('ALTER TABLE incidents ADD COLUMN received_at TEXT')
                    legacy.execute('UPDATE incidents SET received_at=?',(stamp,))
                    legacy.execute('PRAGMA user_version=2')
                legacy.close()
                source_bytes=Path(source).read_bytes()
                with self.assertRaises(RuntimeError): init(source)
                tool=str(Path(__file__).with_name('server.py'))
                result=subprocess.run([sys.executable,tool,'migrate','--db',source,'--output',dest],capture_output=True,text=True,timeout=15)
                self.assertEqual(result.returncode,0,result.stderr)
                self.assertEqual(Path(source).read_bytes(),source_bytes)
                duplicate=subprocess.run([sys.executable,tool,'migrate','--db',source,'--output',dest],capture_output=True,text=True,timeout=15)
                self.assertNotEqual(duplicate.returncode,0)
                migrated=open_db(dest)
                self.assertEqual(migrated.execute('PRAGMA user_version').fetchone()[0],4)
                self.assertEqual(migrated.execute('SELECT count(*) FROM inventory_stock').fetchone()[0],0)
                self.assertEqual(migrated.execute('SELECT corrector,corrected_at,received_at FROM incidents').fetchone()[:],(None,None,stamp))
                self.assertEqual(migrated.execute('SELECT count(*) FROM audit_events').fetchone()[0],3)
                self.assertEqual(migrated.execute('SELECT response FROM commands').fetchone()[0],canonical(old_payload))
                migrated.close()
                # Test legacy replay and current state through an actual v4 HTTP server.
                fixture=make_server(dest,0); thread=threading.Thread(target=fixture.serve_forever,daemon=True); thread.start()
                origin=self.origin
                try:
                    self.origin=f'http://127.0.0.1:{fixture.server_port}/api/v1'
                    status,response=self.verify(id_,version=2,key=key)
                    self.assertEqual((status,response),(200,old_payload))
                    row=self.call('/incidents')[1]['items'][0]
                    self.assertIsNone(row['corrector']); self.assertIsNone(row['correctedAt'])
                    self.assertEqual(row['status'],'closed')
                    self.assertEqual(self.assign(id_,version=3)[0],409)
                finally:
                    self.origin=origin; fixture.shutdown(); fixture.server_close(); thread.join()

if __name__=='__main__': unittest.main()
