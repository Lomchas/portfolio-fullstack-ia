"""Tenant-scoped local inventory. No network, no dependencies, synthetic-only."""
import hashlib
import json
import re
import sqlite3
from datetime import datetime,timezone
from urllib.parse import parse_qsl,unquote
from uuid import UUID,uuid4

PREFIX='/api/v1/inventory'
MAX_ROWS=200
PROPOSE_REASONS=('count-discrepancy','damage','entry-correction')
REJECT_REASONS=('stale-count','invalid-count','insufficient-evidence')

class Problem(Exception):
    def __init__(self,status,code,message,**fields):
        self.status=status
        self.error=dict(code=code,message=message,**fields)

def bad(msg): return Problem(422,'validation_error',msg)
def missing(): return Problem(404,'not_found','Resource not found')
def permit(actor,*roles):
    if actor['role'] not in roles: raise Problem(403,'forbidden','Role not allowed')
def canonical(data): return json.dumps(data,sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False)
def utc_now(): return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
def exact(data,keys):
    if not isinstance(data,dict) or set(data)!=set(keys): raise bad('Expected exact inventory fields')
def ascii_id(value,label,limit=128):
    if not isinstance(value,str) or not re.fullmatch(r'[A-Za-z0-9:_.-]{1,'+str(limit)+'}',value): raise bad('Invalid '+label)
    return value
def path_id(value):
    try: return ascii_id(unquote(value,errors='strict'),'id')
    except UnicodeError: raise bad('Invalid id')
def integer(value,label,low=0,high=1000000000):
    if type(value) is not int or not low<=value<=high: raise bad('Invalid '+label)
    return value
def key_uuid(key):
    try:
        if not isinstance(key,str) or str(UUID(key))!=key: raise ValueError()
    except (ValueError,TypeError,AttributeError): raise bad('Idempotency-Key must be a canonical UUID')
def member(conn,actor,site):
    if not conn.execute('SELECT 1 FROM memberships WHERE tenant_id=? AND actor_id=? AND site_id=?',(actor['tenant_id'],actor['id'],site)).fetchone(): raise missing()
def stock_row(conn,actor,site,sku):
    member(conn,actor,site)
    row=conn.execute('SELECT * FROM inventory_stock WHERE tenant_id=? AND site_id=? AND sku=?',(actor['tenant_id'],site,sku)).fetchone()
    if row is None: raise missing()
    return row
def proposal_row(conn,actor,id_):
    row=conn.execute("""SELECT p.* FROM inventory_proposals p JOIN memberships m ON m.tenant_id=p.tenant_id AND m.site_id=p.site_id
        WHERE p.tenant_id=? AND p.id=? AND m.actor_id=?""",(actor['tenant_id'],id_,actor['id'])).fetchone()
    if row is None: raise missing()
    return row
def stock_item(r): return dict(siteId=r['site_id'],sku=r['sku'],quantity=r['quantity'],revision=r['revision'])
def proposal_item(r):
    return dict(id=r['id'],siteId=r['site_id'],sku=r['sku'],expectedStock=r['expected_stock'],expectedRevision=r['expected_revision'],
        counted=r['counted'],delta=r['delta'],reason=r['reason'],status=r['status'],version=r['version'],proposedBy=r['proposed_by'],
        createdAt=r['created_at'],reviewedBy=r['reviewed_by'],reviewedAt=r['reviewed_at'],rejectionReason=r['rejection_reason'])
def movement_item(r):
    return dict(id=r['id'],proposalId=r['proposal_id'],siteId=r['site_id'],sku=r['sku'],before=r['before_quantity'],after=r['after_quantity'],
        delta=r['delta'],revisionBefore=r['revision_before'],revisionAfter=r['revision_after'],occurredAt=r['occurred_at'],actorId=r['actor_id'])
def install(conn,script):
    # executescript implicitly commits; execute complete statements one-by-one instead.
    statement=''
    for line in script.splitlines(True):
        statement+=line
        if sqlite3.complete_statement(statement):
            conn.execute(statement)
            statement=''
    if statement.strip(): raise RuntimeError('Incomplete inventory schema')
def seed(conn):
    for ti,tenant in enumerate(('demo-a','demo-b')):
        for si,site in enumerate(('dock-1','dock-2')):
            actor='operator' if si==0 else 'other-site'
            for n in range(1,4):
                sku=f'SKU-0{n}'; qty=10*n+ti*7+si*3; now=utc_now()
                conn.execute('INSERT INTO inventory_stock VALUES (?,?,?,?,1)',(tenant,site,sku,qty))
                conn.execute('INSERT INTO inventory_movements VALUES (?,?,NULL,?,?,0,?,?,0,1,?,?)',(tenant,str(uuid4()),site,sku,qty,qty,now,actor))
def history(conn,actor,proposal,kind,correlation,details):
    conn.execute('INSERT INTO inventory_audit VALUES (?,?,?,?,?,?,?,?,?)',(actor['tenant_id'],str(uuid4()),proposal['id'],actor['id'],kind,proposal['version'],utc_now(),correlation,canonical(details)))
def check_stock(stock,data):
    if stock['quantity']!=data['expectedStock'] or stock['revision']!=data['expectedRevision']:
        raise Problem(409,'stock_conflict','Stock changed; refresh and recount',currentStock=stock['quantity'],currentStockRevision=stock['revision'])

def command(conn,actor,path,data,key,correlation):
    key_uuid(key); t,a=actor['tenant_id'],actor['id']; p=None
    if path==PREFIX+'/proposals':
        permit(actor,'operator')
        exact(data,['id','siteId','sku','expectedStock','expectedRevision','counted','reason'])
        id_=ascii_id(data['id'],'id'); site=ascii_id(data['siteId'],'siteId',64); sku=ascii_id(data['sku'],'sku',64)
        stock=stock_row(conn,actor,site,sku)
        integer(data['expectedStock'],'expectedStock'); integer(data['expectedRevision'],'expectedRevision',1,2147483647)
        integer(data['counted'],'counted')
        if data['counted']==data['expectedStock'] or data['reason'] not in PROPOSE_REASONS: raise bad('Adjustment must change stock with valid reason')
        action='propose'
    else:
        m=re.fullmatch(PREFIX+r'/proposals/([^/]+)/(approve|reject)',path)
        if not m: raise missing()
        permit(actor,'supervisor')
        id_=path_id(m[1]); action=m[2]; path=PREFIX+'/proposals/'+id_+'/'+action; p=proposal_row(conn,actor,id_)
        if p['proposed_by']==a: raise Problem(403,'separation_of_duties','Proposer cannot review own adjustment')
        exact(data,['version'] if action=='approve' else ['version','reason'])
        integer(data['version'],'version',1,2)
        if action=='reject' and data['reason'] not in REJECT_REASONS: raise bad('Invalid rejection reason')
    ph=hashlib.sha256(canonical(data).encode()).hexdigest()
    old=conn.execute('SELECT * FROM commands WHERE tenant_id=? AND actor_id=? AND key=?',(t,a,key)).fetchone()
    if old:
        if old['endpoint']!=path or old['payload_hash']!=ph: raise Problem(409,'idempotency_conflict','Key already used for a different command')
        return old['http_status'],json.loads(old['response'])
    if action=='propose':
        if conn.execute('SELECT 1 FROM inventory_proposals WHERE tenant_id=? AND id=?',(t,id_)).fetchone():
            proposal_row(conn,actor,id_) # avoid exposing IDs outside site
            raise Problem(409,'duplicate_proposal','Proposal already exists')
        check_stock(stock,data)
        now=utc_now()
        conn.execute("""INSERT INTO inventory_proposals VALUES (?,?,?,?,?,?,?,?,?,?,?,'pending',1,NULL,NULL,NULL)""",
            (t,id_,site,sku,data['expectedStock'],data['expectedRevision'],data['counted'],data['counted']-data['expectedStock'],data['reason'],a,now))
        p=proposal_row(conn,actor,id_)
        response={'proposal':proposal_item(p)}; status=201
        kind='inventory.adjustment.proposed.v1'; details={'siteId':site,'sku':sku,'expectedStock':p['expected_stock'],'expectedRevision':p['expected_revision'],'counted':p['counted'],'delta':p['delta'],'reason':p['reason']}
    else:
        if p['version']!=data['version']: raise Problem(409,'version_conflict','Refresh before retry',currentVersion=p['version'])
        if p['status']!='pending': raise Problem(409,'proposal_closed','Proposal already reviewed',currentVersion=p['version'])
        now=utc_now(); rejection=data.get('reason') if action=='reject' else None
        if action=='approve':
            stock=stock_row(conn,actor,p['site_id'],p['sku'])
            check_stock(stock,{'expectedStock':p['expected_stock'],'expectedRevision':p['expected_revision']})
        changed=conn.execute("""UPDATE inventory_proposals SET status=?,version=version+1,reviewed_by=?,reviewed_at=?,rejection_reason=?
            WHERE tenant_id=? AND id=? AND version=? AND status='pending'""",('approved' if action=='approve' else 'rejected',a,now,rejection,t,id_,data['version']))
        if changed.rowcount!=1: raise Problem(409,'version_conflict','Refresh before retry')
        p=proposal_row(conn,actor,id_); status=200; response={'proposal':proposal_item(p)}
        if action=='approve':
            changed=conn.execute("""UPDATE inventory_stock SET quantity=?,revision=revision+1
                WHERE tenant_id=? AND site_id=? AND sku=? AND revision=? AND quantity=?""",
                (p['counted'],t,p['site_id'],p['sku'],p['expected_revision'],p['expected_stock']))
            if changed.rowcount!=1: raise Problem(409,'stock_conflict','Stock changed; refresh and recount')
            move_id=str(uuid4())
            conn.execute('INSERT INTO inventory_movements VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',(t,move_id,id_,p['site_id'],p['sku'],p['expected_stock'],p['counted'],p['delta'],p['expected_revision'],p['expected_revision']+1,now,a))
            movement=conn.execute('SELECT * FROM inventory_movements WHERE tenant_id=? AND id=?',(t,move_id)).fetchone()
            response.update(stock=stock_item(stock_row(conn,actor,p['site_id'],p['sku'])),movement=movement_item(movement))
            kind='inventory.adjustment.approved.v1'; details={'movementId':move_id,'before':p['expected_stock'],'after':p['counted'],'delta':p['delta'],'revisionAfter':p['expected_revision']+1}
        else:
            kind='inventory.adjustment.rejected.v1'; details={'reason':rejection}
    history(conn,actor,p,kind,correlation,details)
    conn.execute('INSERT INTO commands VALUES (?,?,?,?,?,?,?)',(t,a,key,path,ph,status,canonical(response)))
    return status,response

def query_options(query,allowed):
    try: pairs=parse_qsl(query,keep_blank_values=True,strict_parsing=True,errors='strict',max_num_fields=3)
    except (ValueError,UnicodeError): raise Problem(400,'invalid_inventory_query','Invalid inventory query')
    result=dict(pairs)
    if len(result)!=len(pairs) or set(result)-set(allowed) or 'siteId' not in result: raise Problem(400,'invalid_inventory_query','siteId required; invalid query')
    try:
        ascii_id(result['siteId'],'siteId',64)
        if 'sku' in result: ascii_id(result['sku'],'sku',64)
    except Problem: raise Problem(400,'invalid_inventory_query','Invalid inventory query')
    if 'status' in result and result['status'] not in ('pending','approved','rejected','all'): raise Problem(400,'invalid_inventory_query','Invalid status')
    return result

def read(conn,actor,path):
    t=actor['tenant_id']; resource,_,query=path.partition('?')
    m=re.fullmatch(PREFIX+r'/proposals/([^/]+)/audit',resource)
    if m:
        if query: raise Problem(400,'invalid_inventory_query','Invalid inventory query')
        permit(actor,'supervisor','auditor'); id_=path_id(m[1]); proposal_row(conn,actor,id_)
        rows=conn.execute('SELECT * FROM inventory_audit WHERE tenant_id=? AND proposal_id=? ORDER BY version',(t,id_))
        return 200,{'items':[dict(eventId=r['event_id'],proposalId=r['proposal_id'],actorId=r['actor_id'],eventType=r['event_type'],version=r['version'],
            occurredAt=r['occurred_at'],correlationId=r['correlation_id'],details=json.loads(r['details'])) for r in rows]}
    if resource not in (PREFIX+'/stock',PREFIX+'/proposals',PREFIX+'/summary',PREFIX+'/movements'): raise missing()
    if resource==PREFIX+'/movements': permit(actor,'supervisor','auditor')
    opts=query_options(query,('siteId','status') if resource.endswith('/proposals') else ('siteId',) if resource.endswith('/summary') else ('siteId','sku'))
    site=opts['siteId']; member(conn,actor,site)
    if resource==PREFIX+'/summary':
        row=conn.execute('SELECT count(*) n,coalesce(sum(quantity),0) units FROM inventory_stock WHERE tenant_id=? AND site_id=?',(t,site)).fetchone()
        counts={s:0 for s in ('pending','approved','rejected')}
        for r in conn.execute('SELECT status,count(*) n FROM inventory_proposals WHERE tenant_id=? AND site_id=? GROUP BY status',(t,site)):counts[r['status']]=r['n']
        movement_count=conn.execute('SELECT count(*) FROM inventory_movements WHERE tenant_id=? AND site_id=?',(t,site)).fetchone()[0]
        return 200,dict(siteId=site,skuCount=row['n'],unitsTotal=row['units'],proposals=counts,movementCount=movement_count)
    sql,mapper,order={
       PREFIX+'/stock':('inventory_stock',stock_item,'sku'),
       PREFIX+'/proposals':('inventory_proposals',proposal_item,'created_at DESC,id'),
       PREFIX+'/movements':('inventory_movements',movement_item,'occurred_at DESC,id')
    }[resource]
    where=' WHERE tenant_id=? AND site_id=?'; params=[t,site]
    if 'sku' in opts: where+=' AND sku=?';params.append(opts['sku'])
    if opts.get('status','all')!='all':where+=' AND status=?';params.append(opts['status'])
    rows=conn.execute('SELECT * FROM '+sql+where+' ORDER BY '+order+' LIMIT ?',(*params,MAX_ROWS+1)).fetchall()
    return 200,{'items':[mapper(r) for r in rows[:MAX_ROWS]],'truncated':len(rows)>MAX_ROWS}
