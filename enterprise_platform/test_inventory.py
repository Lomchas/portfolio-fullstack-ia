"""V4 inventory invariants through actual HTTP and SQLite."""
import sqlite3
import subprocess
import sys
import unittest
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote
from uuid import uuid4
import test_pilot
from server import open_db,make_server,init

class InventoryTest(unittest.TestCase):
    setUp=test_pilot.PilotTest.setUp
    start=test_pilot.PilotTest.start
    stop=test_pilot.PilotTest.stop
    tearDown=test_pilot.PilotTest.tearDown
    call=test_pilot.PilotTest.call
    finding=test_pilot.PilotTest.finding
    report=test_pilot.PilotTest.report
    assign=test_pilot.PilotTest.assign
    correct=test_pilot.PilotTest.correct
    verify=test_pilot.PilotTest.verify
    def stock(self,sku='SKU-01',actor='demo-a/operator',site='dock-1'):
        status,body=self.call('/inventory/stock?siteId='+site+'&sku='+sku,actor)
        self.assertEqual(status,200,body); return body['items'][0]
    def data(self,sku='SKU-01',counted=12,expected=10,revision=1,site='dock-1'):
        return dict(id='closure:'+str(uuid4())+':0',siteId=site,sku=sku,expectedStock=expected,expectedRevision=revision,counted=counted,reason='count-discrepancy')
    def create(self,d=None,actor='demo-a/operator',key=None):
        return self.call('/inventory/proposals',actor,d or self.data(),key)
    def review(self,id_,action='approve',actor='demo-a/supervisor',version=1,key=None):
        payload={'version':version}
        if action=='reject':payload['reason']='stale-count'
        return self.call('/inventory/proposals/'+quote(id_,safe='')+'/'+action,actor,payload,key)
    def audit(self,id_,actor='demo-a/auditor'):
        return self.call('/inventory/proposals/'+quote(id_,safe='')+'/audit',actor)
    def summary(self,actor='demo-a/operator',site='dock-1'):
        return self.call('/inventory/summary?siteId='+site,actor)[1]
    def test_propose_approve_atomic_idempotent_and_scope(self):
        d=self.data(); k=str(uuid4())
        self.assertEqual(self.summary(),dict(siteId='dock-1',skuCount=3,unitsTotal=60,proposals=dict(pending=0,approved=0,rejected=0),movementCount=3))
        with ThreadPoolExecutor(max_workers=8) as pool:
            results=list(pool.map(lambda _:self.create(d,key=k),range(100)))
        self.assertTrue(all(x==results[0] and x[0]==201 for x in results))
        self.assertEqual(self.stock()['quantity'],10)
        self.assertEqual(self.summary()['proposals']['pending'],1)
        self.assertEqual(self.create(d)[0],409)
        self.assertEqual(self.create(dict(d,counted=13),key=k)[0],409)
        self.assertEqual(self.review(d['id'],actor='demo-a/operator')[0],403)
        self.assertEqual(self.review(d['id'],actor='demo-b/supervisor')[0],404)
        self.assertEqual(self.review(d['id'],actor='demo-a/other-site')[0],404)
        ak=str(uuid4())
        with ThreadPoolExecutor(max_workers=8) as pool:
            approvals=list(pool.map(lambda _:self.review(d['id'],key=ak),range(100)))
        self.assertTrue(all(x==approvals[0] and x[0]==200 for x in approvals))
        item=approvals[0][1]
        self.assertEqual(item['stock']['quantity'],12);self.assertEqual(item['stock']['revision'],2)
        self.assertEqual(item['movement']['delta'],2);self.assertEqual(item['proposal']['status'],'approved')
        self.assertEqual(self.summary()['unitsTotal'],62);self.assertEqual(self.summary()['movementCount'],4)
        self.assertEqual(self.stock(actor='demo-b/operator')['quantity'],17)
        self.assertEqual(self.stock(actor='demo-a/other-site',site='dock-2')['quantity'],13)
        events=self.audit(d['id'])[1]['items']
        self.assertEqual([e['eventType'] for e in events],['inventory.adjustment.proposed.v1','inventory.adjustment.approved.v1'])
        self.assertEqual([e['actorId'] for e in events],['operator','supervisor'])
        self.assertEqual(len(events),2)
        self.assertEqual(self.audit(d['id'],'demo-b/auditor')[0],404)
        self.assertEqual(self.audit(d['id'],'demo-a/operator')[0],403)
        self.assertEqual(self.review(d['id'])[0],409)
    def test_stale_proposal_races_and_rejection(self):
        a,b=self.data(counted=12),self.data(counted=14)
        self.assertEqual(self.create(a)[0],201);self.assertEqual(self.create(b)[0],201)
        with ThreadPoolExecutor(max_workers=2) as pool:
            results=list(pool.map(lambda d:self.review(d['id']),[a,b]))
        self.assertEqual(sorted(v[0] for v in results),[200,409])
        loser=b if results[0][0]==200 else a
        self.assertEqual(self.review(loser['id'],'reject')[0],200)
        self.assertEqual(self.stock()['revision'],2)
        self.assertEqual(self.summary()['movementCount'],4)
        self.assertEqual(self.summary()['proposals'],dict(pending=0,approved=1,rejected=1))
        c=self.data(sku='SKU-02',counted=17,expected=20)
        self.assertEqual(self.create(c)[0],201)
        with ThreadPoolExecutor(max_workers=2) as pool:
            results=list(pool.map(lambda act:self.review(c['id'],act),['approve','reject']))
        self.assertEqual(sorted(v[0] for v in results),[200,409])
        self.assertEqual(len(self.audit(c['id'])[1]['items']),2)
    def test_invalid_and_permission_and_separation(self):
        d=self.data()
        for change in [dict(counted=10),dict(counted=-1),dict(counted=1.5),dict(counted=True),dict(counted=1000000001),
                       dict(expectedRevision=0),dict(reason='arbitrary'),dict(tenantId='demo-b')]:
            self.assertEqual(self.create(dict(d,**change))[0],422)
        self.assertEqual(self.create(dict(d,expectedStock=11))[0],409)
        self.assertEqual(self.create(dict(d,siteId='dock-2'))[0],404)
        self.assertEqual(self.create(d,actor='demo-a/auditor')[0],403)
        self.assertEqual(self.create(d,actor='demo-a/supervisor')[0],403)
        self.assertEqual(self.call('/inventory/stock?siteId=dock-2')[0],404)
        self.assertEqual(self.call('/inventory/summary?siteId=dock-2')[0],404)
        self.assertEqual(self.call('/inventory/proposals?siteId=dock-1&tenantId=demo-b')[0],400)
        self.assertEqual(self.call('/inventory/stock?siteId=dock-1&siteId=dock-2')[0],400)
        self.assertEqual(self.call('/inventory/movements?siteId=dock-1')[0],403)
        self.assertEqual(self.create(d)[0],201)
        conn=open_db(self.db);conn.execute("UPDATE actors SET role='supervisor' WHERE tenant_id='demo-a' AND id='operator'");conn.close()
        self.assertEqual(self.review(d['id'],actor='demo-a/operator')[0],403)
        self.assertEqual(self.stock()['quantity'],10)
    def test_rollback_and_append_only(self):
        d=self.data();self.assertEqual(self.create(d)[0],201)
        conn=open_db(self.db);conn.execute("CREATE TRIGGER fail_inventory_event BEFORE INSERT ON inventory_audit WHEN NEW.version=2 BEGIN SELECT RAISE(ABORT,'injected'); END");conn.close()
        key=str(uuid4())
        self.assertEqual(self.review(d['id'],key=key)[0],503)
        self.assertEqual(self.stock()['quantity'],10);self.assertEqual(self.summary()['movementCount'],3)
        self.assertEqual(self.summary()['proposals']['pending'],1)
        conn=open_db(self.db);conn.execute('DROP TRIGGER fail_inventory_event');conn.close()
        self.assertEqual(self.review(d['id'],key=key)[0],200)
        conn=open_db(self.db)
        for sql in ["DELETE FROM inventory_audit","UPDATE inventory_movements SET delta=0","UPDATE inventory_proposals SET counted=99","DELETE FROM inventory_proposals"]:
            with self.assertRaises(sqlite3.IntegrityError):conn.execute(sql)
        conn.close()
    def test_summary_counts_beyond_list_limit(self):
        conn=open_db(self.db)
        now='2026-12-31T12:00:00.000Z'
        conn.execute('BEGIN IMMEDIATE')
        for i in range(201):
            sku='SYN-'+str(i)
            conn.execute("INSERT INTO inventory_stock VALUES ('demo-a','dock-1',?,1,1)",(sku,))
            conn.execute("INSERT INTO inventory_movements VALUES ('demo-a',?,NULL,'dock-1',?,0,1,1,0,1,?,'operator')",(str(uuid4()),sku,now))
        conn.commit();conn.close()
        status,body=self.call('/inventory/stock?siteId=dock-1')
        self.assertEqual(status,200);self.assertEqual(len(body['items']),200);self.assertTrue(body['truncated'])
        summary=self.summary()
        self.assertEqual(summary['skuCount'],204);self.assertEqual(summary['unitsTotal'],261);self.assertEqual(summary['movementCount'],204)
        self.assertEqual(self.summary(actor='demo-b/operator')['skuCount'],3)

    def test_v3_copy_preserves_corrected_history_and_empty_inventory(self):
        row=self.report(); id_=row['id'];self.assign(id_);self.correct(id_);self.verify(id_)
        src=str(Path(self.temp.name)/'legacy-v3.sqlite');dst=str(Path(self.temp.name)/'migrated-v4.sqlite')
        legacy=open_db(src);legacy.executescript((Path(__file__).parent/'schema.sql').read_text())
        current=open_db(self.db)
        for table in ('tenants','sites','actors','memberships','incidents','commands','audit_events'):
            rows=current.execute('SELECT * FROM '+table).fetchall()
            if rows:legacy.executemany('INSERT INTO '+table+' VALUES ('+','.join('?' for _ in rows[0])+')',[tuple(r) for r in rows])
        current.close();legacy.close()
        before=Path(src).read_bytes()
        with self.assertRaises(RuntimeError):init(src)
        tool=str(Path(__file__).with_name('server.py'))
        result=subprocess.run([sys.executable,tool,'migrate','--db',src,'--output',dst],capture_output=True,text=True,timeout=15)
        self.assertEqual(result.returncode,0,result.stderr);self.assertEqual(Path(src).read_bytes(),before)
        conn=open_db(dst)
        self.assertEqual(conn.execute('PRAGMA user_version').fetchone()[0],4)
        self.assertEqual(conn.execute('SELECT count(*) FROM inventory_stock').fetchone()[0],0)
        self.assertEqual(conn.execute('SELECT corrector,status FROM incidents').fetchone()[:],('operator','closed'))
        self.assertEqual(conn.execute('SELECT count(*) FROM audit_events').fetchone()[0],4)
        conn.close()
    def test_backup_restore_inventory_and_incidents(self):
        d=self.data();self.create(d);self.review(d['id'])
        snapshot=str(Path(self.temp.name)/'backup.sqlite');restored=str(Path(self.temp.name)/'restore.sqlite')
        tool=str(Path(__file__).with_name('server.py'))
        for action,src,dst in [('backup',self.db,snapshot),('restore',snapshot,restored)]:
            result=subprocess.run([sys.executable,tool,action,'--db',src,'--output',dst],capture_output=True,text=True,timeout=15)
            self.assertEqual(result.returncode,0,result.stderr)
        self.stop();self.db=restored;self.start()
        self.assertEqual(self.stock()['quantity'],12)
        self.assertEqual(self.summary()['movementCount'],4)
        self.assertEqual(len(self.audit(d['id'])[1]['items']),2)

if __name__=='__main__':unittest.main()
