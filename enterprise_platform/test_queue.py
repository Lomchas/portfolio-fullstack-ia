"""Synthetic >200-row pagination, ordering and authorization through real HTTP."""
import unittest
from uuid import UUID
from urllib.parse import urlencode
import test_pilot
from server import open_db

class QueueTest(unittest.TestCase):
    setUp=test_pilot.PilotTest.setUp
    start=test_pilot.PilotTest.start
    stop=test_pilot.PilotTest.stop
    tearDown=test_pilot.PilotTest.tearDown
    call=test_pilot.PilotTest.call

    def populate(self):
        rows=[]
        def add(tenant,site,n,status,priority,category,stamp):
            id_=str(UUID(int=n))
            assigned='operator' if site=='dock-1' else 'other-site'
            assignee=assigned if status!='open' else None
            corrector=assigned if status=='corrected' else None
            rows.append((tenant,id_,site,category,priority,stamp,stamp,status,assignee,corrector,stamp if corrector else None,1,stamp if status=='closed' else None))
        old='2026-01-01T00:00:00.000Z'
        new='2026-12-31T00:00:00.000Z'
        # >200 new, low-priority cases must not hide old critical active incidents.
        for n in range(1,231):
            add('demo-a','dock-1',n,'open','low','quality',new)
        for n in range(231,236):
            add('demo-a','dock-1',n,'corrected','critical','safety',old)
        for n in range(236,241):
            add('demo-a','dock-1',n,'assigned','high','logistics',new)
        for n in range(241,244):
            add('demo-a','dock-1',n,'closed','critical','safety',new)
        add('demo-a','dock-2',244,'open','critical','safety',old)
        add('demo-b','dock-1',231,'open','critical','safety',new) # same ID, another tenant
        conn=open_db(self.db)
        conn.executemany("""INSERT INTO incidents(tenant_id,id,site_id,category,priority,detected_at,received_at,status,assignee,corrector,corrected_at,version,verified_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",rows)
        conn.close()

    def queue(self,actor='demo-a/operator',**options):
        suffix='?'+urlencode(options) if options else ''
        return self.call('/incidents'+suffix,actor)

    def test_static_queue_complete_order_and_totals(self):
        self.populate()
        status,first=self.queue()
        self.assertEqual(status,200); self.assertEqual(len(first['items']),200); self.assertTrue(first['truncated'])
        self.assertEqual([x['priority'] for x in first['items'][:5]],['critical']*5)
        self.assertEqual(first['totals'],dict(total=243,active=240,open=230,assigned=5,corrected=5,closed=3,criticalActive=5))
        all_rows=[]; cursor=None
        while True:
            options=dict(limit=17)
            if cursor: options['cursor']=cursor
            status,body=self.queue(**options)
            self.assertEqual(status,200); self.assertEqual(body['totals'],first['totals'])
            all_rows.extend(body['items'])
            cursor=body['nextCursor']
            self.assertEqual(body['truncated'],bool(cursor))
            if cursor is None: break
        ids=[x['id'] for x in all_rows]
        expected=list(range(231,236))+list(range(236,241))+list(range(1,231))+list(range(241,244))
        self.assertEqual(ids,[str(UUID(int=n)) for n in expected])
        self.assertEqual(len(ids),len(set(ids)))

    def test_filters_totals_and_scope(self):
        self.populate()
        status,body=self.queue(limit=2,siteId='dock-1',priority='critical',status='active')
        self.assertEqual(status,200)
        self.assertEqual(body['totals'],dict(total=5,active=5,open=0,assigned=0,corrected=5,closed=0,criticalActive=5))
        cursor=body['nextCursor']; self.assertTrue(cursor)
        status,second=self.queue(limit=3,siteId='dock-1',priority='critical',status='active',cursor=cursor)
        self.assertEqual(status,200); self.assertFalse(second['truncated'])
        self.assertEqual(len({x['id'] for x in body['items']+second['items']}),5)
        self.assertEqual(self.queue(siteId='dock-2')[0],404)
        self.assertEqual(self.queue(actor='demo-a/other-site')[1]['totals']['total'],1)
        self.assertEqual(self.queue(actor='demo-b/operator')[1]['totals']['total'],1)
        self.assertEqual(self.queue(actor='demo-b/operator',cursor=cursor,siteId='dock-1',priority='critical',status='active')[0],400)
        self.assertEqual(self.queue(actor='demo-a/supervisor',cursor=cursor,siteId='dock-1',priority='critical',status='active')[0],400)
        self.assertEqual(self.queue(cursor=cursor,siteId='dock-1',priority='high',status='active')[0],400)
        self.assertEqual(self.queue(category='safety',status='closed')[1]['totals']['total'],3)
        empty=self.queue(category='other')[1]
        self.assertEqual(empty['items'],[]); self.assertEqual(empty['totals']['total'],0); self.assertIsNone(empty['nextCursor'])

    def test_invalid_cursor_and_query_and_restart(self):
        self.populate()
        cursor=self.queue(limit=1)[1]['nextCursor']
        self.assertTrue(cursor)
        # Tamper a canonical signature character.
        payload,sig=cursor.split('.')
        bad=payload+'.'+('A' if sig[0]!='A' else 'B')+sig[1:]
        for query in ('limit=0','limit=201','limit=1&limit=2','limit=abc','tenantId=demo-b',
                      'status=unknown','priority=unknown','siteId=','category=unknown',
                      'cursor=', 'cursor=garbage','cursor='+bad,'limit=%FF','limit'):
            with self.subTest(query=query):
                self.assertEqual(self.call('/incidents?'+query)[0],400)
        self.stop(); self.start()
        self.assertEqual(self.queue(cursor=cursor)[0],400)
        self.assertEqual(self.queue(limit=1)[0],200)

if __name__=='__main__': unittest.main()
