PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS tenants(id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS sites(tenant_id TEXT NOT NULL REFERENCES tenants(id),id TEXT NOT NULL,PRIMARY KEY(tenant_id,id));
CREATE TABLE IF NOT EXISTS actors(tenant_id TEXT NOT NULL REFERENCES tenants(id),id TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('operator','supervisor','auditor')),token_hash TEXT NOT NULL UNIQUE,PRIMARY KEY(tenant_id,id));
CREATE TABLE IF NOT EXISTS memberships(tenant_id TEXT NOT NULL,actor_id TEXT NOT NULL,site_id TEXT NOT NULL,PRIMARY KEY(tenant_id,actor_id,site_id),FOREIGN KEY(tenant_id,actor_id) REFERENCES actors(tenant_id,id),FOREIGN KEY(tenant_id,site_id) REFERENCES sites(tenant_id,id));
CREATE TABLE IF NOT EXISTS incidents(
 tenant_id TEXT NOT NULL,id TEXT NOT NULL,site_id TEXT NOT NULL,
 category TEXT NOT NULL CHECK(category IN ('quality','safety','logistics','other')),
 priority TEXT NOT NULL CHECK(priority IN ('low','medium','high','critical')),
 detected_at TEXT NOT NULL,received_at TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('open','assigned','corrected','closed')),
 assignee TEXT,corrector TEXT,corrected_at TEXT,
 version INTEGER NOT NULL CHECK(version>=1),verified_at TEXT,
 PRIMARY KEY(tenant_id,id),
 FOREIGN KEY(tenant_id,site_id) REFERENCES sites(tenant_id,id),
 FOREIGN KEY(tenant_id,assignee,site_id) REFERENCES memberships(tenant_id,actor_id,site_id),
 FOREIGN KEY(tenant_id,corrector,site_id) REFERENCES memberships(tenant_id,actor_id,site_id),
 CHECK ((corrector IS NULL AND corrected_at IS NULL AND status IN ('open','assigned','closed'))
 OR (corrector IS NOT NULL AND corrected_at IS NOT NULL AND assignee IS NOT NULL AND assignee=corrector AND status IN ('corrected','closed')))
);
CREATE INDEX IF NOT EXISTS incidents_site ON incidents(tenant_id,site_id,status,id);
CREATE TABLE IF NOT EXISTS commands(tenant_id TEXT NOT NULL,actor_id TEXT NOT NULL,key TEXT NOT NULL,endpoint TEXT NOT NULL,payload_hash TEXT NOT NULL,http_status INTEGER NOT NULL,response TEXT NOT NULL,PRIMARY KEY(tenant_id,actor_id,key),FOREIGN KEY(tenant_id,actor_id) REFERENCES actors(tenant_id,id));
CREATE TABLE IF NOT EXISTS audit_events(tenant_id TEXT NOT NULL,event_id TEXT NOT NULL,incident_id TEXT NOT NULL,actor_id TEXT NOT NULL,event_type TEXT NOT NULL,version INTEGER NOT NULL,occurred_at TEXT NOT NULL,correlation_id TEXT NOT NULL,details TEXT NOT NULL,PRIMARY KEY(tenant_id,event_id),UNIQUE(tenant_id,incident_id,version),FOREIGN KEY(tenant_id,incident_id) REFERENCES incidents(tenant_id,id),FOREIGN KEY(tenant_id,actor_id) REFERENCES actors(tenant_id,id));
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_events BEGIN SELECT RAISE(ABORT,'audit append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_events BEGIN SELECT RAISE(ABORT,'audit append-only'); END;
CREATE TRIGGER IF NOT EXISTS received_at_immutable BEFORE UPDATE OF received_at ON incidents
WHEN NEW.received_at IS NOT OLD.received_at BEGIN SELECT RAISE(ABORT,'received_at immutable'); END;
CREATE TRIGGER IF NOT EXISTS correction_immutable BEFORE UPDATE ON incidents
WHEN OLD.corrector IS NOT NULL AND (NEW.corrector IS NOT OLD.corrector OR NEW.corrected_at IS NOT OLD.corrected_at OR NEW.assignee IS NOT OLD.assignee OR NEW.status NOT IN ('corrected','closed'))
BEGIN SELECT RAISE(ABORT,'correction immutable'); END;
PRAGMA user_version=3;
