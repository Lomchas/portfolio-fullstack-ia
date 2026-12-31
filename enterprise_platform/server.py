"""Local synthetic pilot. No third-party dependencies; never expose to the Internet."""
import argparse
import inventory
import base64
import hmac
import hashlib
import json
import logging
import os
import re
import secrets
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from uuid import UUID, uuid4
from urllib.parse import parse_qsl

BASE = Path(__file__).resolve().parent
API = '/api/v1'
MAX_BODY = 8192
MAX_LIST = 200
LOG = logging.getLogger("enterprise.pilot")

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
    """Create v4 only; older databases must be migrated explicitly to a separate copy."""
    with closing(open_db(path)) as conn:
        version=conn.execute('PRAGMA user_version').fetchone()[0]
        tables={r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if not tables and version==0:
            # Explicit transaction ensures a failed fresh initialization leaves no partial schema.
            conn.executescript('BEGIN IMMEDIATE;\n'+(BASE/'schema.sql').read_text()+'\n'+(BASE/'inventory.sql').read_text()+'\nCOMMIT;')
        elif version!=4:
            raise RuntimeError(f'Database schema v{version}; use migrate --db SOURCE --output NEW before serving')
        required={'inventory_stock','inventory_proposals','inventory_movements','inventory_audit'}
        actual={r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if not required<=actual: raise RuntimeError('Incomplete v4 inventory schema')
        conn.execute('PRAGMA journal_mode=WAL')


def migrate_copy(source,destination):
    """Preserve the legacy source, upgrade a validated snapshot transactionally."""
    sqlite_snapshot(source,destination)
    try:
        with closing(open_db(destination)) as conn:
            version=conn.execute('PRAGMA user_version').fetchone()[0]
            if version==4:
                raise RuntimeError('Database already v4; use backup or restore instead')
            if version not in (0,1,2,3):
                raise RuntimeError('Unsupported legacy schema')
            columns={r[1] for r in conn.execute('PRAGMA table_info(incidents)')}
            # A legacy row's server receipt can only come from its original immutable report event.
            if version==2 and 'received_at' not in columns:
                raise RuntimeError('Invalid v2 schema')
            conn.execute('PRAGMA foreign_keys=OFF')
            conn.execute('BEGIN IMMEDIATE')
            try:
                if version<3:
                    schema=(BASE/'schema.sql').read_text()
                    # Reuse canonical table definition to prevent fresh/migrated schema drift.
                    create=schema.split('CREATE TABLE IF NOT EXISTS incidents(',1)[1].split('\n);',1)[0]
                    conn.execute('CREATE TABLE incidents_new('+create+'\n)')
                    received='i.received_at' if 'received_at' in columns else """(SELECT e.occurred_at FROM audit_events e WHERE e.tenant_id=i.tenant_id AND e.incident_id=i.id AND e.version=1 AND e.event_type='campo.hallazgo.reportado.v1')"""
                    conn.execute(f"""INSERT INTO incidents_new(tenant_id,id,site_id,category,priority,detected_at,received_at,status,assignee,corrector,corrected_at,version,verified_at)
                        SELECT i.tenant_id,i.id,i.site_id,i.category,i.priority,i.detected_at,{received},i.status,i.assignee,NULL,NULL,i.version,i.verified_at FROM incidents i""")
                    # Audit rows and replay payloads are intentionally untouched.
                    conn.execute('DROP TABLE incidents')
                    conn.execute('ALTER TABLE incidents_new RENAME TO incidents')
                    conn.execute('CREATE INDEX incidents_site ON incidents(tenant_id,site_id,status,id)')
                    for trigger in ('received_at_immutable','correction_immutable'):
                        statement=schema.split('CREATE TRIGGER IF NOT EXISTS '+trigger,1)[1].split('END;',1)[0]
                        conn.execute('CREATE TRIGGER '+trigger+statement+'END;')
                inventory.install(conn,(BASE/'inventory.sql').read_text()) # no stock invented from legacy data
                if conn.execute('PRAGMA foreign_key_check').fetchone() is not None:
                    raise RuntimeError('Migrated copy failed foreign key check')
                if conn.execute('PRAGMA integrity_check').fetchone()[0]!='ok':
                    raise RuntimeError('Migrated copy failed integrity check')
                conn.execute('PRAGMA user_version=4')
                conn.commit()
            except Exception:
                conn.rollback()
                raise
            finally:
                conn.execute('PRAGMA foreign_keys=ON')
    except Exception:
        # Only a newly created destination is removed; source is never modified.
        Path(destination).unlink(missing_ok=True)
        raise


def sqlite_snapshot(source,destination):
    """Copy a consistent SQLite snapshot, including committed WAL data, without overwriting."""
    source=Path(source).resolve(strict=True)
    if not source.is_file():
        raise ValueError('Source must be a SQLite file')
    destination=Path(destination).absolute()
    original=sqlite3.connect(source.as_uri()+'?mode=ro',uri=True)
    dest=None
    created=False
    try:
        fd=os.open(destination,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
        created=True
        os.close(fd)
        dest=sqlite3.connect(destination)
        original.backup(dest)
        if dest.execute('PRAGMA integrity_check').fetchall()!=[('ok',)]:
            raise RuntimeError('Snapshot failed integrity check')
        if dest.execute('PRAGMA foreign_key_check').fetchone() is not None:
            raise RuntimeError('Snapshot failed foreign key check')
        version=dest.execute('PRAGMA user_version').fetchone()[0]
        tables={row[0] for row in dest.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if version not in (0,1,2,3,4) or not {'tenants','sites','actors','memberships','incidents','commands','audit_events'}<=tables:
            raise RuntimeError('Not a recognized pilot database')
        if version==4 and not {'inventory_stock','inventory_proposals','inventory_movements','inventory_audit'}<=tables:
            raise RuntimeError('Incomplete v4 inventory schema')
        dest.execute('PRAGMA journal_mode=DELETE')
        dest.close(); dest=None
    except Exception:
        if dest: dest.close()
        if created:
            destination.unlink(missing_ok=True)
        raise
    finally:
        original.close()


def seed(path):
    """Empty DB only: generated bearer capabilities are synthetic local identities."""
    init(path)
    result={}
    with closing(open_db(path)) as conn, conn:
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
        inventory.seed(conn)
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
    return dict(id=row['id'],siteId=row['site_id'],category=row['category'],priority=row['priority'],detectedAt=row['detected_at'],receivedAt=row['received_at'],status=row['status'],assignee=row['assignee'],corrector=row['corrector'],correctedAt=row['corrected_at'],version=row['version'],verifiedAt=row['verified_at'])


def incident(conn,actor,id_):
    row=conn.execute('SELECT i.* FROM incidents i JOIN memberships m ON m.tenant_id=i.tenant_id AND m.site_id=i.site_id WHERE i.tenant_id=? AND i.id=? AND m.actor_id=?',(actor['tenant_id'],id_,actor['id'])).fetchone()
    if row is None:
        raise Problem(404,'not_found','Resource not found')
    return row


def event(conn,actor,row,event_type,correlation,details):
    conn.execute('INSERT INTO audit_events VALUES (?,?,?,?,?,?,?,?,?)',(actor['tenant_id'],str(uuid4()),row['id'],actor['id'],event_type,row['version'],utc_now(),correlation,canonical(details)))


def command(conn,actor,path,data,key,correlation):
    if path.startswith(inventory.PREFIX+'/'):
        return inventory.command(conn,actor,path,data,key,correlation)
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
        m=re.fullmatch(API+r'/(incidents)/([^/]+)/(assign)',path) or re.fullmatch(API+r'/(findings)/([^/]+)/(correct|verify)',path)
        if not m:
            raise Problem(404,'not_found','Resource not found')
        action=m[3]
        permit(actor,*('operator','supervisor') if action=='correct' else ('supervisor',))
        id_=validate_uuid(m[2],'id')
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
        conn.execute('INSERT INTO incidents(tenant_id,id,site_id,category,priority,detected_at,status,assignee,version,verified_at,received_at) VALUES (?,?,?,?,?,?,?,NULL,1,NULL,?)',(t,id_,site,data['category'],data['priority'],data['detectedAt'],'open',utc_now()))
        row=incident(conn,actor,id_)
        kind='campo.hallazgo.reportado.v1'; details={'siteId':site,'category':data['category'],'priority':data['priority'],'detectedAt':data['detectedAt'],'receivedAt':row['received_at']}; status=201
    else:
        if row['version']!=data['version']:
            raise Problem(409,'version_conflict','Refresh before retry',currentVersion=row['version'])
        if row['status']=='closed':
            raise Problem(409,'closed_incident','Closed incident cannot change')
        if action=='assign':
            if row['status']=='corrected':
                raise Problem(409,'correction_declared','Cannot reassign after correction')
            changed=conn.execute("UPDATE incidents SET assignee=?,status='assigned',version=version+1 WHERE tenant_id=? AND id=? AND version=?",(assignee,t,id_,data['version']))
            kind='guardia.incidencia.asignada.v1'; details={'assignee':assignee}
        elif action=='correct':
            if row['status']!='assigned':
                raise Problem(409,'assignment_required','Assign before correction')
            if row['assignee']!=a:
                raise Problem(403,'assignee_required','Only the assignee can declare correction')
            corrected=utc_now()
            changed=conn.execute("UPDATE incidents SET corrector=?,corrected_at=?,status='corrected',version=version+1 WHERE tenant_id=? AND id=? AND version=?",(a,corrected,t,id_,data['version']))
            kind='campo.hallazgo.corregido.v1'; details={'result':'corrected','corrector':a,'correctedAt':corrected}
        else:
            if row['status']!='corrected':
                raise Problem(409,'correction_required','Declare correction before verifying')
            if row['corrector']==a:
                raise Problem(403,'separation_of_duties','Corrector cannot verify own correction')
            verified=utc_now()
            changed=conn.execute("UPDATE incidents SET verified_at=?,status='closed',version=version+1 WHERE tenant_id=? AND id=? AND version=?",(verified,t,id_,data['version']))
            kind='campo.hallazgo.verificado.v1'; details={'result':'corrected','verifiedAt':verified,'corrector':row['corrector']}
        if changed.rowcount!=1:
            raise Problem(409,'version_conflict','Refresh before retry',currentVersion=incident(conn,actor,id_)['version'])
        row=incident(conn,actor,id_); status=200
    event(conn,actor,row,kind,correlation,details)
    response={'incident':item(row)}
    conn.execute('INSERT INTO commands VALUES (?,?,?,?,?,?,?)',(t,a,key,path,ph,status,canonical(response)))
    return status,response


def queue_error(message='Invalid queue query or cursor'):
    return Problem(400,'invalid_queue_query',message)


def queue_options(conn,actor,path):
    _,_,query=path.partition('?')
    try:
        pairs=parse_qsl(query,keep_blank_values=True,strict_parsing=True,errors='strict',max_num_fields=6)
    except (ValueError,UnicodeError):
        raise queue_error()
    options=dict(pairs)
    if len(options)!=len(pairs) or set(options)-{'limit','cursor','siteId','status','priority','category'}:
        raise queue_error()
    raw_limit=options.get('limit',str(MAX_LIST))
    if not re.fullmatch(r'[0-9]{1,3}',raw_limit) or not 1<=int(raw_limit)<=MAX_LIST:
        raise queue_error('limit must be 1–200')
    filters={k:options[k] for k in ('siteId','priority','category') if k in options}
    filters['status']=options.get('status','all')
    if filters['status'] not in ('all','active','open','assigned','corrected','closed'):
        raise queue_error('Invalid status filter')
    if filters.get('priority','low') not in ('low','medium','high','critical'):
        raise queue_error('Invalid priority filter')
    if filters.get('category','other') not in ('quality','safety','logistics','other'):
        raise queue_error('Invalid category filter')
    if 'siteId' in filters:
        if not re.fullmatch(r'[a-z0-9-]{1,64}',filters['siteId']):
            raise queue_error('Invalid siteId filter')
        allowed_site(conn,actor,filters['siteId'])
    return int(raw_limit),filters,options.get('cursor')


def cursor_encode(secret,scope,row):
    payload=canonical([1,scope,row['active_rank'],row['priority_rank'],row['status_rank'],row['received_at'],row['id']]).encode()
    signature=hmac.digest(secret,payload,'sha256')
    def b64(data): return base64.urlsafe_b64encode(data).decode().rstrip('=')
    return b64(payload)+'.'+b64(signature)


def cursor_decode(secret,scope,token):
    if token is None: return None
    try:
        if len(token)>1024 or not re.fullmatch(r'[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+',token):
            raise ValueError()
        def unb64(value):
            decoded=base64.b64decode(value+'='*(-len(value)%4),altchars=b'-_',validate=True)
            if base64.urlsafe_b64encode(decoded).decode().rstrip('=')!=value: raise ValueError()
            return decoded
        raw,signature=map(unb64,token.split('.'))
        if not hmac.compare_digest(signature,hmac.digest(secret,raw,'sha256')):
            raise ValueError()
        decoded=json.loads(raw)
        if not isinstance(decoded,list) or len(decoded)!=7 or decoded[0]!=1 or decoded[1]!=scope:
            raise ValueError()
        a,p,s,received,id_=decoded[2:]
        if type(a) is not int or type(p) is not int or type(s) is not int or a not in (0,1) or not 0<=p<=3 or not 0<=s<=3:
            raise ValueError()
        if (a==1)!=(s==3) or not isinstance(received,str) or not received or len(received)>64:
            raise ValueError()
        validate_uuid(id_,'cursorId')
        return (a,p,s,received,id_)
    except (ValueError,TypeError,UnicodeError,Problem):
        raise queue_error('Invalid or expired cursor; restart pagination') from None


def queue_read(conn,actor,path,secret):
    limit,filters,token=queue_options(conn,actor,path)
    scope=sha(canonical([actor['tenant_id'],actor['id'],actor['role'],filters]))
    after=cursor_decode(secret,scope,token)
    # All queries share the same authorization scope; filters only narrow it.
    where=['i.tenant_id=?','m.actor_id=?']
    params=[actor['tenant_id'],actor['id']]
    if 'siteId' in filters:
        where.append('i.site_id=?'); params.append(filters['siteId'])
    if filters['status']=='active': where.append("i.status<>'closed'")
    elif filters['status']!='all':
        where.append('i.status=?'); params.append(filters['status'])
    for key in ('priority','category'):
        if key in filters:
            where.append('i.'+key+'=?'); params.append(filters[key])
    scoped="""SELECT i.* FROM incidents i JOIN memberships m ON m.tenant_id=i.tenant_id AND m.site_id=i.site_id WHERE """+' AND '.join(where)
    totals=conn.execute("""SELECT COUNT(*) total,
      COALESCE(SUM(status<>'closed'),0) active,
      COALESCE(SUM(status='open'),0) open,
      COALESCE(SUM(status='assigned'),0) assigned,
      COALESCE(SUM(status='corrected'),0) corrected,
      COALESCE(SUM(status='closed'),0) closed,
      COALESCE(SUM(priority='critical' AND status<>'closed'),0) criticalActive
      FROM ("""+scoped+')',params).fetchone()
    ranked="""WITH scoped AS ("""+scoped+"""), ranked AS (
      SELECT scoped.*,
       CASE WHEN status='closed' THEN 1 ELSE 0 END AS active_rank,
       CASE priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END AS priority_rank,
       CASE status WHEN 'open' THEN 0 WHEN 'assigned' THEN 1 WHEN 'corrected' THEN 2 ELSE 3 END AS status_rank
      FROM scoped) SELECT * FROM ranked"""
    page_params=list(params)
    if after is not None:
        a,p,s,received,id_=after
        ranked+=""" WHERE (active_rank,priority_rank,status_rank)>(?,?,?)
          OR ((active_rank,priority_rank,status_rank)=(?,?,?)
             AND (received_at<? OR (received_at=? AND id>?)))"""
        page_params.extend([a,p,s,a,p,s,received,received,id_])
    ranked+=' ORDER BY active_rank,priority_rank,status_rank,received_at DESC,id LIMIT ?'
    page_params.append(limit+1)
    rows=conn.execute(ranked,page_params).fetchall()
    page=rows[:limit]; more=len(rows)>limit
    return 200,{'items':[item(r) for r in page],'truncated':more,
                'nextCursor':cursor_encode(secret,scope,page[-1]) if more else None,
                'totals':dict(totals)}


def read(conn,actor,path,cursor_key):
    if path.startswith(inventory.PREFIX+'/'):
        return inventory.read(conn,actor,path)
    t,a=actor['tenant_id'],actor['id']
    if path==API+'/me':
        return 200,{'tenantId':t,'actorId':a,'role':actor['role']}
    if path==API+'/sites':
        rows=conn.execute('SELECT site_id FROM memberships WHERE tenant_id=? AND actor_id=? ORDER BY site_id',(t,a))
        return 200,{'items':[r[0] for r in rows]}
    if path==API+'/members':
        rows=conn.execute("SELECT DISTINCT members.actor_id FROM memberships mine JOIN memberships members ON members.tenant_id=mine.tenant_id AND members.site_id=mine.site_id JOIN actors users ON users.tenant_id=members.tenant_id AND users.id=members.actor_id WHERE mine.tenant_id=? AND mine.actor_id=? AND users.role IN ('operator','supervisor') ORDER BY members.actor_id",(t,a))
        return 200,{'items':[r[0] for r in rows]}
    if path==API+'/incidents' or path.startswith(API+'/incidents?'):
        return queue_read(conn,actor,path,cursor_key)
    m=re.fullmatch(API+r'/incidents/([^/]+)/audit',path)
    if m:
        permit(actor,'supervisor','auditor')
        id_=validate_uuid(m[1],'id'); incident(conn,actor,id_)
        rows=conn.execute('SELECT * FROM audit_events WHERE tenant_id=? AND incident_id=? ORDER BY version',(t,id_))
        return 200,{'items':[dict(schemaVersion=1,eventId=r['event_id'],tenantId=t,aggregateId=id_,aggregateVersion=r['version'],eventType=r['event_type'],occurredAt=r['occurred_at'],correlationId=r['correlation_id'],actorId=r['actor_id'],details=json.loads(r['details'])) for r in rows]}
    raise Problem(404,'not_found','Resource not found')


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup(); self.connection.settimeout(self.server.request_timeout)
    def log_message(self,*args):
        pass # no tokens, request bodies or identifiers in access logs
    def failure(self,correlation,status,code):
        # Fixed event fields only: never raw URLs, exception messages, headers, payloads or identity data.
        LOG.warning("pilot_http_failure correlation=%s status=%s code=%s",correlation,status,code)
    def send_error(self,code,message=None,explain=None):
        # Protocol/parser errors and unsupported methods must not echo attacker-controlled text.
        self.close_connection=True
        c=str(uuid4())
        self.failure(c,code,'http_protocol_error')
        self.reply(code,{'error':{'code':'http_protocol_error','message':'Invalid HTTP request'},'correlationId':c},c)
    def reply(self,status,body,correlation):
        raw=canonical(body).encode()
        try:
            self.send_response(status); self.send_header('Content-Type','application/json; charset=utf-8'); self.send_header('Content-Length',str(len(raw))); self.send_header('Cache-Control','no-store'); self.send_header('X-Content-Type-Options','nosniff'); self.send_header('X-Correlation-Id',correlation); self.end_headers(); self.wfile.write(raw)
        except OSError:
            # A command may already be committed. Client retries must use its original idempotency key.
            self.close_connection=True
            self.failure(correlation,status,'response_disconnected')
    def check_headers(self):
        for header in ('Authorization','Content-Type','Content-Length','Idempotency-Key','Transfer-Encoding'):
            if len(self.headers.get_all(header,[]))>1:
                raise Problem(400,'duplicate_header','Duplicate request header')
        if self.headers.get_all('Transfer-Encoding',[]):
            raise Problem(400,'invalid_length','Transfer-Encoding is not supported')
    def body(self):
        if self.headers.get_content_type()!='application/json':
            raise Problem(415,'unsupported_media_type','Use application/json')
        if not re.fullmatch(r'[0-9]+',self.headers.get('Content-Length','')):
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
            raw=self.rfile.read(n)
            if len(raw)!=n:
                raise Problem(400,'truncated_body','Request body shorter than Content-Length')
            return json.loads(raw,object_pairs_hook=unique,parse_constant=reject_constant)
        except TimeoutError:
            raise Problem(408,'request_timeout','Timed out reading request body')
        except OSError:
            raise Problem(400,'truncated_body','Could not read request body')
        except (ValueError,UnicodeError,RecursionError):
            raise Problem(400,'invalid_json','Invalid JSON')
    def static(self):
        assets={'/':('index.html','text/html; charset=utf-8'),
                '/styles.css':('styles.css','text/css; charset=utf-8'),
                '/app.mjs':('app.mjs','text/javascript; charset=utf-8'),
                '/client.mjs':('client.mjs','text/javascript; charset=utf-8'),
                '/inventory.mjs':('inventory.mjs','text/javascript; charset=utf-8'),
                '/inventory.css':('inventory.css','text/css; charset=utf-8')}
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
            self.check_headers()
            if self.command=='GET' and self.static(): return
            if self.path==API+'/health' and self.command=='GET':
                self.reply(200,{'status':'local-pilot'},c); return
            conn=open_db(self.server.db_path)
            actor=identity(conn,self.headers.get('Authorization'))
            if self.command=='GET':
                conn.execute('BEGIN') # consistent authorization-scoped totals and page snapshot
                actor=identity(conn,self.headers.get('Authorization'))
                status,result=read(conn,actor,self.path,self.server.cursor_key); conn.commit()
            else:
                data=self.body(); conn.execute('BEGIN IMMEDIATE')
                actor=identity(conn,self.headers.get('Authorization'))
                status,result=command(conn,actor,self.path,data,self.headers.get('Idempotency-Key'),c); conn.commit()
            self.reply(status,result,c)
        except (Problem,inventory.Problem) as e:
            self.rollback(conn,c)
            self.failure(c,e.status,e.error['code'])
            self.reply(e.status,{'error':e.error,'correlationId':c},c)
        except sqlite3.Error:
            self.rollback(conn,c)
            self.failure(c,503,'storage_error')
            self.reply(503,{'error':{'code':'storage_error','message':'Local storage unavailable'},'correlationId':c},c)
        except OSError:
            # Static response socket failure: do not try sending a second response.
            self.rollback(conn,c)
            self.close_connection=True
            self.failure(c,500,'connection_error')
        except Exception:
            self.rollback(conn,c)
            self.failure(c,500,'internal_error')
            self.reply(500,{'error':{'code':'internal_error','message':'Unexpected local service error'},'correlationId':c},c)
        finally:
            if conn: conn.close()
    def rollback(self,conn,correlation):
        if conn:
            try:
                conn.rollback()
            except sqlite3.Error:
                self.failure(correlation,503,'rollback_error')
    do_GET=dispatch
    do_POST=dispatch


class PilotHTTPServer(ThreadingHTTPServer):
    def handle_error(self,request,client_address):
        # Do not emit the standard traceback or client address on an uncaught transport error.
        LOG.warning("pilot_http_failure correlation=%s status=500 code=transport_error",str(uuid4()))


def make_server(path,port=8090,request_timeout=10):
    init(path)
    server=PilotHTTPServer(('127.0.0.1',port),Handler); server.db_path=path; server.request_timeout=request_timeout; server.cursor_key=secrets.token_bytes(32)
    return server


def main():
    p=argparse.ArgumentParser(); p.add_argument('action',choices=['seed','serve','backup','restore','migrate']); p.add_argument('--db',default=str(BASE/'pilot.sqlite')); p.add_argument('--port',type=int,default=8090); p.add_argument('--output'); args=p.parse_args()
    if args.action=='migrate':
        if not args.output: p.error('--output is required for migrate')
        migrate_copy(args.db,args.output)
        print('Verified v4 migrated copy written: '+args.output); return
    if args.action in ('backup','restore'):
        if not args.output: p.error('--output is required for backup/restore')
        sqlite_snapshot(args.db,args.output)
        print('Verified SQLite snapshot written: '+args.output); return
    if args.action=='seed':
        print(json.dumps(seed(args.db),indent=2)); return
    with make_server(args.db,args.port) as server:
        print(f'Local synthetic pilot: http://127.0.0.1:{server.server_port}',flush=True)
        server.serve_forever()

if __name__=='__main__': main()
