-- Additive inventory domain. Executed inside caller-controlled transaction.
CREATE TABLE inventory_stock(
 tenant_id TEXT NOT NULL,site_id TEXT NOT NULL,sku TEXT NOT NULL,
 quantity INTEGER NOT NULL CHECK(typeof(quantity)='integer' AND quantity BETWEEN 0 AND 1000000000),
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision>=1),
 PRIMARY KEY(tenant_id,site_id,sku),
 FOREIGN KEY(tenant_id,site_id) REFERENCES sites(tenant_id,id)
);
CREATE TABLE inventory_proposals(
 tenant_id TEXT NOT NULL,id TEXT NOT NULL,site_id TEXT NOT NULL,sku TEXT NOT NULL,
 expected_stock INTEGER NOT NULL CHECK(typeof(expected_stock)='integer' AND expected_stock BETWEEN 0 AND 1000000000),
 expected_revision INTEGER NOT NULL CHECK(typeof(expected_revision)='integer' AND expected_revision>=1),
 counted INTEGER NOT NULL CHECK(typeof(counted)='integer' AND counted BETWEEN 0 AND 1000000000),
 delta INTEGER NOT NULL CHECK(delta=counted-expected_stock AND delta<>0),
 reason TEXT NOT NULL CHECK(reason IN ('count-discrepancy','damage','entry-correction')),
 proposed_by TEXT NOT NULL,created_at TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')),
 version INTEGER NOT NULL CHECK(version IN (1,2)),
 reviewed_by TEXT,reviewed_at TEXT,rejection_reason TEXT CHECK(rejection_reason IN ('stale-count','invalid-count','insufficient-evidence')),
 PRIMARY KEY(tenant_id,id),
 FOREIGN KEY(tenant_id,site_id,sku) REFERENCES inventory_stock(tenant_id,site_id,sku),
 FOREIGN KEY(tenant_id,proposed_by,site_id) REFERENCES memberships(tenant_id,actor_id,site_id),
 FOREIGN KEY(tenant_id,reviewed_by,site_id) REFERENCES memberships(tenant_id,actor_id,site_id),
 CHECK((status='pending' AND version=1 AND reviewed_by IS NULL AND reviewed_at IS NULL AND rejection_reason IS NULL)
 OR (status IN ('approved','rejected') AND version=2 AND reviewed_by IS NOT NULL AND reviewed_by<>proposed_by AND reviewed_at IS NOT NULL
 AND ((status='approved' AND rejection_reason IS NULL) OR (status='rejected' AND rejection_reason IS NOT NULL))))
);
CREATE INDEX inventory_proposals_site ON inventory_proposals(tenant_id,site_id,status,created_at,id);
CREATE TABLE inventory_movements(
 tenant_id TEXT NOT NULL,id TEXT NOT NULL,proposal_id TEXT,site_id TEXT NOT NULL,sku TEXT NOT NULL,
 before_quantity INTEGER NOT NULL CHECK(before_quantity BETWEEN 0 AND 1000000000),
 after_quantity INTEGER NOT NULL CHECK(after_quantity BETWEEN 0 AND 1000000000),
 delta INTEGER NOT NULL CHECK(delta=after_quantity-before_quantity),
 revision_before INTEGER NOT NULL CHECK(revision_before>=0),
 revision_after INTEGER NOT NULL CHECK(revision_after=revision_before+1),
 occurred_at TEXT NOT NULL,actor_id TEXT NOT NULL,
 PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,proposal_id),UNIQUE(tenant_id,site_id,sku,revision_after),
 FOREIGN KEY(tenant_id,proposal_id) REFERENCES inventory_proposals(tenant_id,id),
 FOREIGN KEY(tenant_id,site_id,sku) REFERENCES inventory_stock(tenant_id,site_id,sku),
 FOREIGN KEY(tenant_id,actor_id,site_id) REFERENCES memberships(tenant_id,actor_id,site_id),
 CHECK((proposal_id IS NULL AND revision_before=0 AND before_quantity=0) OR (proposal_id IS NOT NULL AND revision_before>=1 AND delta<>0))
);
CREATE INDEX inventory_movements_site ON inventory_movements(tenant_id,site_id,sku,occurred_at,id);
CREATE TABLE inventory_audit(
 tenant_id TEXT NOT NULL,event_id TEXT NOT NULL,proposal_id TEXT NOT NULL,actor_id TEXT NOT NULL,
 event_type TEXT NOT NULL,version INTEGER NOT NULL,occurred_at TEXT NOT NULL,correlation_id TEXT NOT NULL,details TEXT NOT NULL,
 PRIMARY KEY(tenant_id,event_id),UNIQUE(tenant_id,proposal_id,version),
 FOREIGN KEY(tenant_id,proposal_id) REFERENCES inventory_proposals(tenant_id,id),
 FOREIGN KEY(tenant_id,actor_id) REFERENCES actors(tenant_id,id)
);
CREATE TRIGGER inventory_audit_no_update BEFORE UPDATE ON inventory_audit BEGIN SELECT RAISE(ABORT,'inventory audit append-only'); END;
CREATE TRIGGER inventory_audit_no_delete BEFORE DELETE ON inventory_audit BEGIN SELECT RAISE(ABORT,'inventory audit append-only'); END;
CREATE TRIGGER inventory_movement_no_update BEFORE UPDATE ON inventory_movements BEGIN SELECT RAISE(ABORT,'inventory movements append-only'); END;
CREATE TRIGGER inventory_movement_no_delete BEFORE DELETE ON inventory_movements BEGIN SELECT RAISE(ABORT,'inventory movements append-only'); END;
CREATE TRIGGER inventory_proposal_no_delete BEFORE DELETE ON inventory_proposals BEGIN SELECT RAISE(ABORT,'inventory proposal retained'); END;
CREATE TRIGGER inventory_proposal_immutable BEFORE UPDATE ON inventory_proposals
WHEN OLD.status<>'pending' OR NEW.tenant_id IS NOT OLD.tenant_id OR NEW.id IS NOT OLD.id OR NEW.site_id IS NOT OLD.site_id OR NEW.sku IS NOT OLD.sku OR NEW.expected_stock IS NOT OLD.expected_stock OR NEW.expected_revision IS NOT OLD.expected_revision OR NEW.counted IS NOT OLD.counted OR NEW.delta IS NOT OLD.delta OR NEW.reason IS NOT OLD.reason OR NEW.proposed_by IS NOT OLD.proposed_by OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT,'inventory proposal immutable'); END;
PRAGMA user_version=4;
