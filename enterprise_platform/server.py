"""Local synthetic pilot. No third-party dependencies; never expose to the Internet."""
import argparse
import hashlib
import json
import re
import secrets
import sqlite3
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from uuid import UUID, uuid4

BASE = Path(__file__).resolve().parent
API = '/api/v1'
MAX_BODY = 8192
MAX_LIST = 200

class Problem(Exception):
    def __init__(self,status,code,message,**fields):
        self.status=status
        self.error=dict(code=code,message=message,**fields)


def bad(message):
    return Problem(422,'validation_error',message)


def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')


def sha(value):
    return hashlib.sha256(value.encode()).hexdigest()


def canonical(data):
    return json.dumps(data,sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False)


def open_db(path):
    conn=sqlite3.connect(path,timeout=5,isolation_level=None)
    conn.row_factory=sqlite3.Row
    conn.execute('PRAGMA foreign_keys=ON')
    return conn


def init(path):
    with open_db(path) as conn:
        conn.executescript((BASE/'schema.sql').read_text())
        conn.execute('PRAGMA journal_mode=WAL')


def seed(path):
    """Empty DB only: generated bearer capabilities are synthetic local identities."""
    init(path)
    result={}
    with open_db(path) as conn:
        conn.execute('BEGIN IMMEDIATE')
        if conn.execute('SELECT 1 FROM tenants LIMIT 1').fetchone():
            raise RuntimeError('Database is not empty; use a new filename for a fresh seed.')
        for tenant in ('demo-a','demo-b'):
            conn.execute('INSERT INTO tenants VALUES (?)',(tenant,))
            for site in ('dock-1','dock-2'):
                conn.execute('INSERT INTO sites VALUES (?,?)',(tenant,site))
            for actor,role,sites in [('operator','operator',['dock-1']),('supervisor','supervisor',['dock-1']),('auditor','auditor',['dock-1']),('other-site','supervisor',['dock-2'])]:
                token=secrets.token_urlsafe(32)
                conn.execute('INSERT INTO actors VALUES (?,?,?,?)',(tenant,actor,role,sha(token)))
                for site in sites:
                    conn.execute('INSERT INTO memberships VALUES (?,?,?)',(tenant,actor,site))
                result[f'{tenant}/{actor}']=token
        conn.commit()
    return result


def identity(conn,header):
    if not header or not re.fullmatch(r'Bearer [A-Za-z0-9_-]{43}',header):
        raise Problem(401,'unauthorized','Local bearer token required')
    row=conn.execute('SELECT tenant_id,id,role FROM actors WHERE token_hash=?',(sha(header[7:]),)).fetchone()
    if row is None:
        raise Problem(401,'unauthorized','Invalid local bearer token')
    return row


def permit(actor,*roles):
    if actor['role'] not in roles:
        raise Problem(403,'forbidden','Role not allowed')


def allowed_site(conn,actor,site):
    if not conn.execute('SELECT 1 FROM memberships WHERE tenant_id=? AND actor_id=? AND site_id=?',(actor['tenant_id'],actor['id'],site)).fetchone():
        raise Problem(404,'not_found','Resource not found')


def validate_uuid(value,name):
    try:
        if not isinstance(value,str) or str(UUID(value))!=value:
            raise ValueError()
    except (ValueError,TypeError,AttributeError):
        raise bad(f'{name} must be a canonical lowercase UUID')
    return value


def exact(data,fields):
    if not isinstance(data,dict) or set(data)!=set(fields):
        raise bad('Expected exactly: '+', '.join(fields))


def name(value,label):
    if not isinstance(value,str) or not re.fullmatch(r'[a-z0-9-]{1,64}',value):
        raise bad(f'Invalid {label}')
    return value


def timestamp(value):
    if not isinstance(value,str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z',value):
        raise bad('detectedAt must be UTC ISO 8601 with Z')
    try:
        return datetime.fromisoformat(value).isoformat(timespec='milliseconds').replace('+00:00','Z')
    except ValueError:
        raise bad('Invalid detectedAt')


def item(row):
    return dict(id=row['id'],siteId=row['site_id'],category=row['category'],priority=row['priority'],detectedAt=row['detected_at'],status=row['status'],assignee=row['assignee'],version=row['version'],verifiedAt=row['verified_at'])


def incident(conn,actor,id_):
    row=conn.execute('SELECT i.* FROM incidents i JOIN memberships m ON m.tenant_id=i.tenant_id AND m.site_id=i.site_id WHERE i.tenant_id=? AND i.id=? AND m.actor_id=?',(actor['tenant_id'],id_,actor['id'])).fetchone()
    if row is None:
        raise Problem(404,'not_found','Resource not found')
    return row


def event(conn,actor,row,event_type,correlation,details):
    conn.execute('INSERT INTO audit_events VALUES (?,?,?,?,?,?,?,?,?)',(actor['tenant_id'],str(uuid4()),row['id'],actor['id'],event_type,row['version'],utc_now(),correlation,canonical(details)))


def command(conn,actor,path,data,key,correlation):
    validate_uuid(key,'Idempotency-Key')
    a,t=actor['id'],actor['tenant_id']
    # Authenticate and authorize current scope before replaying an old response.
    if path==API+'/findings':
        permit(actor,'operator','supervisor')
        exact(data,['id','siteId','category','priority','detectedAt'])
        id_=validate_uuid(data['id'],'id')
        site=name(data['siteId'],'siteId')
        allowed_site(conn,actor,site)
        if data['category'] not in ('quality','safety','logistics','other') or data['priority'] not in ('low','medium','high','critical'):
            raise bad('Invalid category or priority')
        data=dict(data,detectedAt=timestamp(data['detectedAt']))
        action='report'
    else:
        m=re.fullmatch(API+r'/(incidents)/([^/]+)/(assign)',path) or re.fullmatch(API+r'/(findings)/([^/]+)/(verify)',path)
        if not m:
            raise Problem(404,'not_found','Resource not found')
        permit(actor,'supervisor')
        id_=validate_uuid(m[2],'id')
        action=m[3]
        row=incident(conn,actor,id_)
        exact(data,['version','assignee' if action=='assign' else 'result'])
        if type(data['version']) is not int or not 1<=data['version']<=2147483647:
            raise bad('version must be a positive integer')
        if action=='assign':
            assignee=name(data['assignee'],'assignee')
            if not conn.execute("SELECT 1 FROM memberships m JOIN actors a ON a.tenant_id=m.tenant_id AND a.id=m.actor_id WHERE m.tenant_id=? AND m.actor_id=? AND m.site_id=? AND a.role IN ('operator','supervisor')",(t,assignee,row['site_id'])).fetchone():
                raise bad('Assignee must be an operator or supervisor of this site')
        elif data['result']!='corrected':
            raise bad('Only corrected result is supported')
    ph=sha(canonical(data))
    old=conn.execute('SELECT * FROM commands WHERE tenant_id=? AND actor_id=? AND key=?',(t,a,key)).fetchone()
    if old:
        if old['endpoint']!=path or old['payload_hash']!=ph:
            raise Problem(409,'idempotency_conflict','Key already used for a different command')
        return old['http_status'],json.loads(old['response'])
    if action=='report':
        if conn.execute('SELECT 1 FROM incidents WHERE tenant_id=? AND id=?',(t,id_)).fetchone():
            incident(conn,actor,id_) # hide an existing ID outside the actor's sites
            raise Problem(409,'duplicate_finding','Finding already exists')
        conn.execute('INSERT INTO incidents VALUES (?,?,?,?,?,?,?,NULL,1,NULL)',(t,id_,site,data['category'],data['priority'],data['detectedAt'],'open'))
        row=incident(conn,actor,id_)
        kind='campo.hallazgo.reportado.v1'; details={'siteId':site,'category':data['category'],'priority':data['priority'],'detectedAt':data['detectedAt']}; status=201
    else:
        if row['version']!=data['version']:
            raise Problem(409,'version_conflict','Refresh before retry',currentVersion=row['version'])
        if row['status']=='closed':
            raise Problem(409,'closed_incident','Closed incident cannot change')
        if action=='assign':
            conn.execute("UPDATE incidents SET assignee=?,status='assigned',version=version+1 WHERE tenant_id=? AND id=?",(assignee,t,id_))
            kind='guardia.incidencia.asignada.v1'; details={'assignee':assignee}
        else:
            if row['status']!='assigned':
                raise Problem(409,'assignment_required','Assign before verifying')
            if row['assignee']==a:
                raise Problem(403,'separation_of_duties','Assignee cannot verify own correction')
            verified=utc_now()
            conn.execute("UPDATE incidents SET verified_at=?,status='closed',version=version+1 WHERE tenant_id=? AND id=?",(verified,t,id_))
            kind='campo.hallazgo.verificado.v1'; details={'result':'corrected','verifiedAt':verified}
        row=incident(conn,actor,id_); status=200
    event(conn,actor,row,kind,correlation,details)
    response={'incident':item(row)}
    conn.execute('INSERT INTO commands VALUES (?,?,?,?,?,?,?)',(t,a,key,path,ph,status,canonical(response)))
    return status,response


def read(conn,actor,path):
    t,a=actor['tenant_id'],actor['id']
    if path==API+'/me':
        return 200,{'tenantId':t,'actorId':a,'role':actor['role']}
    if path==API+'/sites':
        rows=conn.execute('SELECT site_id FROM memberships WHERE tenant_id=? AND actor_id=? ORDER BY site_id',(t,a))
        return 200,{'items':[r[0] for r in rows]}
    if path==API+'/members':
        rows=conn.execute("SELECT DISTINCT members.actor_id FROM memberships mine JOIN memberships members ON members.tenant_id=mine.tenant_id AND members.site_id=mine.site_id JOIN actors users ON users.tenant_id=members.tenant_id AND users.id=members.actor_id WHERE mine.tenant_id=? AND mine.actor_id=? AND users.role IN ('operator','supervisor') ORDER BY members.actor_id",(t,a))
        return 200,{'items':[r[0] for r in rows]}
    if path==API+'/incidents':
        rows=conn.execute('SELECT i.* FROM incidents i JOIN memberships m ON m.tenant_id=i.tenant_id AND m.site_id=i.site_id WHERE i.tenant_id=? AND m.actor_id=? ORDER BY detected_at DESC,i.id LIMIT ?',(t,a,MAX_LIST+1)).fetchall()
        return 200,{'items':[item(r) for r in rows[:MAX_LIST]],'truncated':len(rows)>MAX_LIST}
    m=re.fullmatch(API+r'/incidents/([^/]+)/audit',path)
    if m:
        permit(actor,'supervisor','auditor')
        id_=validate_uuid(m[1],'id'); incident(conn,actor,id_)
        rows=conn.execute('SELECT * FROM audit_events WHERE tenant_id=? AND incident_id=? ORDER BY version',(t,id_))
        return 200,{'items':[dict(schemaVersion=1,eventId=r['event_id'],tenantId=t,aggregateId=id_,aggregateVersion=r['version'],eventType=r['event_type'],occurredAt=r['occurred_at'],correlationId=r['correlation_id'],actorId=r['actor_id'],details=json.loads(r['details'])) for r in rows]}
    raise Problem(404,'not_found','Resource not found')


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup(); self.connection.settimeout(10)
    def log_message(self,*args):
        pass # no tokens, request bodies or identifiers in access logs
    def reply(self,status,body,correlation):
        raw=canonical(body).encode()
        self.send_response(status); self.send_header('Content-Type','application/json; charset=utf-8'); self.send_header('Content-Length',str(len(raw))); self.send_header('Cache-Control','no-store'); self.send_header('X-Content-Type-Options','nosniff'); self.send_header('X-Correlation-Id',correlation); self.end_headers(); self.wfile.write(raw)
    def body(self):
        if self.headers.get_content_type()!='application/json':
            raise Problem(415,'unsupported_media_type','Use application/json')
        if self.headers.get('Transfer-Encoding') or not self.headers.get('Content-Length','').isdigit():
            raise Problem(400,'invalid_length','Valid Content-Length required')
        length=self.headers['Content-Length']
        if len(length)>5: raise Problem(413,'payload_too_large','Body must be 1–8192 bytes')
        n=int(length)
        if not 1<=n<=MAX_BODY:
            raise Problem(413,'payload_too_large','Body must be 1–8192 bytes')
        def unique(pairs):
            d={}
            for k,v in pairs:
                if k in d: raise ValueError('Duplicate key')
                d[k]=v
            return d
        def reject_constant(_): raise ValueError('Non-finite number')
        try:
            return json.loads(self.rfile.read(n),object_pairs_hook=unique,parse_constant=reject_constant)
        except (ValueError,UnicodeError,RecursionError):
            raise Problem(400,'invalid_json','Invalid JSON')
    def static(self):
        assets={'/':('index.html','text/html; charset=utf-8'),
                '/styles.css':('styles.css','text/css; charset=utf-8'),
                '/app.mjs':('app.mjs','text/javascript; charset=utf-8'),
                '/client.mjs':('client.mjs','text/javascript; charset=utf-8')}
        target=assets.get(self.path)
        if target is None and self.path.startswith('/web/'):
            target=assets.get(self.path[4:] if self.path!='/web/index.html' else '/')
        if target is None: return False
        file=BASE/'web'/target[0]
        if not file.is_file():
            self.reply(404,{'error':{'code':'not_found','message':'Web UI not installed'}},str(uuid4())); return True
        raw=file.read_bytes()
        self.send_response(200); self.send_header('Content-Type',target[1]); self.send_header('Content-Length',str(len(raw))); self.send_header('Cache-Control','no-store'); self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Content-Security-Policy',"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
        self.end_headers(); self.wfile.write(raw); return True
    def dispatch(self):
        c=str(uuid4()); conn=None
        try:
            if self.command=='GET' and self.static(): return
            if self.path==API+'/health' and self.command=='GET':
                self.reply(200,{'status':'local-pilot'},c); return
            conn=open_db(self.server.db_path)
            actor=identity(conn,self.headers.get('Authorization'))
            if self.command=='GET':
                status,result=read(conn,actor,self.path)
            else:
                data=self.body(); conn.execute('BEGIN IMMEDIATE')
                actor=identity(conn,self.headers.get('Authorization'))
                status,result=command(conn,actor,self.path,data,self.headers.get('Idempotency-Key'),c); conn.commit()
            self.reply(status,result,c)
        except Problem as e:
            if conn: conn.rollback()
            self.reply(e.status,{'error':e.error,'correlationId':c},c)
        except sqlite3.Error:
            if conn: conn.rollback()
            self.reply(503,{'error':{'code':'storage_error','message':'Local storage unavailable'},'correlationId':c},c)
        finally:
            if conn: conn.close()
    do_GET=dispatch
    do_POST=dispatch


def make_server(path,port=8090):
    init(path)
    server=ThreadingHTTPServer(('127.0.0.1',port),Handler); server.db_path=path
    return server


def main():
    p=argparse.ArgumentParser(); p.add_argument('action',choices=['seed','serve']); p.add_argument('--db',default=str(BASE/'pilot.sqlite')); p.add_argument('--port',type=int,default=8090); args=p.parse_args()
    if args.action=='seed':
        print(json.dumps(seed(args.db),indent=2)); return
    with make_server(args.db,args.port) as server:
        print(f'Local synthetic pilot: http://127.0.0.1:{server.server_port}',flush=True)
        server.serve_forever()

if __name__=='__main__': main()
