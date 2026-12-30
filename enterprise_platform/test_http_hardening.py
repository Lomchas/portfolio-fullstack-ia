"""HTTP transport and concurrent command negative tests using real sockets."""
import json
import socket
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch
import server as service
from uuid import uuid4

import test_pilot
PilotFixture=test_pilot.PilotTest

# Reuse only fixture methods, not its test methods (unittest discovers classes by subclass).
import unittest
class HTTPHardeningTest(unittest.TestCase):
    setUp=PilotFixture.setUp
    start=PilotFixture.start
    stop=PilotFixture.stop
    tearDown=PilotFixture.tearDown
    call=PilotFixture.call
    finding=PilotFixture.finding
    report=PilotFixture.report
    assign=PilotFixture.assign

    def raw(self,extra_headers=(),body=b'',length=None,half_close=False):
        self.server.request_timeout=.2
        token=self.tokens['demo-a/operator']
        headers=['POST /api/v1/findings HTTP/1.1','Host: localhost',
                 'Content-Type: application/json','Authorization: Bearer '+token,
                 'Idempotency-Key: '+str(uuid4()),
                 'Content-Length: '+str(len(body) if length is None else length),*extra_headers]
        with socket.create_connection(('127.0.0.1',self.server.server_port),timeout=3) as sock:
            sock.sendall(('\r\n'.join(headers)+'\r\n\r\n').encode('latin-1')+body)
            if half_close: sock.shutdown(socket.SHUT_WR)
            chunks=[]
            while True:
                data=sock.recv(4096)
                if not data: break
                chunks.append(data)
        raw=b''.join(chunks)
        header,payload=raw.split(b'\r\n\r\n',1)
        return int(header.split(b' ',2)[1]),json.loads(payload)

    def test_partial_body_timeout_and_eof(self):
        with self.assertLogs('enterprise.pilot',level='WARNING') as logs:
            status,message=self.raw(body=b'{}',length=5)
            self.assertEqual(status,408); self.assertEqual(message['error']['code'],'request_timeout')
            status,message=self.raw(body=b'{}',length=5,half_close=True)
            self.assertEqual(status,400); self.assertEqual(message['error']['code'],'truncated_body')
        self.assertNotIn(self.tokens['demo-a/operator'],' '.join(logs.output))
        self.assertEqual(self.call('/incidents')[1]['items'],[])

    def test_duplicate_headers_and_transfer_encoding(self):
        for header in ['Content-Length: 2','Authorization: Bearer private-example',
                       'Idempotency-Key: '+str(uuid4()),'Content-Type: text/plain',
                       'Transfer-Encoding: chunked']:
            with self.subTest(header=header.split(':')[0]):
                status,message=self.raw(extra_headers=[header],body=b'{}',half_close=True)
                self.assertEqual(status,400)
                self.assertNotIn('private-example',json.dumps(message))
        status,message=self.raw(body=b'{}',length='²',half_close=True)
        self.assertEqual(status,400); self.assertEqual(message['error']['code'],'invalid_length')
        self.assertEqual(self.call('/incidents')[1]['items'],[])

    def test_unexpected_error_redacted_and_rolled_back(self):
        marker='sensitive-body-placeholder'
        real_command=service.command
        def fail_after_write(*args,**kwargs):
            real_command(*args,**kwargs)
            raise RuntimeError(marker)
        with self.assertLogs('enterprise.pilot',level='WARNING') as logs:
            with patch('server.command',side_effect=fail_after_write):
                status,message=self.call('/findings',data=self.finding())
        self.assertEqual(status,500); self.assertEqual(message['error']['code'],'internal_error')
        self.assertIn(message['correlationId'],' '.join(logs.output))
        self.assertNotIn(marker,' '.join(logs.output)+json.dumps(message))
        self.assertNotIn(self.tokens['demo-a/operator'],' '.join(logs.output))
        self.assertEqual(self.call('/incidents')[1]['items'],[])
        self.report()

    def test_same_version_concurrent_mutations_and_actor_keys(self):
        first=self.report(); id_=first['id']
        with ThreadPoolExecutor(max_workers=2) as pool:
            results=list(pool.map(lambda _:self.assign(id_,key=str(uuid4())), range(2)))
        self.assertEqual(sorted(s for s,_ in results),[200,409])
        events=self.call(f'/incidents/{id_}/audit','demo-a/auditor')[1]['items']
        self.assertEqual([e['aggregateVersion'] for e in events],[1,2])
        key=str(uuid4())
        a=self.report(key=key); b=self.report(actor='demo-a/supervisor',key=key)
        self.assertNotEqual(a['id'],b['id'])
        self.assertEqual(len(self.call('/incidents')[1]['items']),3)

del PilotFixture
if __name__=='__main__': unittest.main()
