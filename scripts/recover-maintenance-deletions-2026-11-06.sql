-- Recover deletion markers preserved in the owner's browser backup.
-- No maintenance payload is removed or overwritten.
CREATE TABLE IF NOT EXISTS store_documents (
  module TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  PRIMARY KEY (module, id)
);
INSERT OR IGNORE INTO store_documents (module,id,payload,created_at,updated_at)
VALUES ('maintenance-deleted-records','MT-35D8AB08',json_object('id','MT-35D8AB08','deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'source','owner-recovery-2026-11-06'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
INSERT OR IGNORE INTO store_documents (module,id,payload,created_at,updated_at)
VALUES ('maintenance-deleted-records','MT-970CD90C',json_object('id','MT-970CD90C','deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'source','owner-recovery-2026-11-06'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
INSERT OR IGNORE INTO store_documents (module,id,payload,created_at,updated_at)
VALUES ('maintenance-deleted-records','MT-15E513F0',json_object('id','MT-15E513F0','deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'source','owner-recovery-2026-11-06'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
INSERT OR IGNORE INTO store_documents (module,id,payload,created_at,updated_at)
VALUES ('maintenance-deleted-records','MT-8A5C8F70',json_object('id','MT-8A5C8F70','deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'source','owner-recovery-2026-11-06'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
INSERT OR IGNORE INTO store_documents (module,id,payload,created_at,updated_at)
VALUES ('maintenance-deleted-records','MT-D6307424',json_object('id','MT-D6307424','deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'source','owner-recovery-2026-11-06'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
INSERT OR IGNORE INTO store_documents (module,id,payload,created_at,updated_at)
VALUES ('maintenance-deleted-records','MT-4FB843DF',json_object('id','MT-4FB843DF','deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'source','owner-recovery-2026-11-06'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
INSERT OR IGNORE INTO store_documents (module,id,payload,created_at,updated_at)
VALUES ('maintenance-deleted-records','MT-97D41489',json_object('id','MT-97D41489','deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'source','owner-recovery-2026-11-06'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
INSERT OR IGNORE INTO store_documents (module,id,payload,created_at,updated_at)
VALUES ('maintenance-deleted-records','MT-FB20E3DB',json_object('id','MT-FB20E3DB','deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'source','owner-recovery-2026-11-06'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
INSERT OR IGNORE INTO store_documents (module,id,payload,created_at,updated_at)
VALUES ('maintenance-deleted-records','MT-9DB2230E',json_object('id','MT-9DB2230E','deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'source','owner-recovery-2026-11-06'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
INSERT OR IGNORE INTO store_documents (module,id,payload,created_at,updated_at)
VALUES ('maintenance-deleted-records','MT-DE268CBD',json_object('id','MT-DE268CBD','deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'source','owner-recovery-2026-11-06'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
INSERT OR IGNORE INTO store_documents (module,id,payload,created_at,updated_at)
VALUES ('maintenance-deleted-records','MT-482E1643',json_object('id','MT-482E1643','deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'source','owner-recovery-2026-11-06'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
INSERT OR IGNORE INTO store_documents (module,id,payload,created_at,updated_at)
VALUES ('maintenance-deleted-records','MT-B38DF442',json_object('id','MT-B38DF442','deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'source','owner-recovery-2026-11-06'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
INSERT OR IGNORE INTO store_documents (module,id,payload,created_at,updated_at)
VALUES ('maintenance-deleted-records','MT-4FD214ED',json_object('id','MT-4FD214ED','deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'source','owner-recovery-2026-11-06'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
INSERT OR IGNORE INTO store_documents (module,id,payload,created_at,updated_at)
VALUES ('maintenance-deleted-records','MT-CDB2B827',json_object('id','MT-CDB2B827','deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'source','owner-recovery-2026-11-06'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
INSERT OR IGNORE INTO store_documents (module,id,payload,created_at,updated_at)
VALUES ('maintenance-deleted-records','MT-FF8E2FFA',json_object('id','MT-FF8E2FFA','deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'source','owner-recovery-2026-11-06'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
INSERT OR IGNORE INTO store_documents (module,id,payload,created_at,updated_at)
VALUES ('maintenance-deleted-records','MT-9A49D986',json_object('id','MT-9A49D986','deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'source','owner-recovery-2026-11-06'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
INSERT OR IGNORE INTO store_documents (module,id,payload,created_at,updated_at)
VALUES ('maintenance-deleted-records','MT-11229807',json_object('id','MT-11229807','deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'source','owner-recovery-2026-11-06'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
INSERT OR IGNORE INTO store_documents (module,id,payload,created_at,updated_at)
VALUES ('maintenance-deleted-records','MT-E1F39A93',json_object('id','MT-E1F39A93','deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'source','owner-recovery-2026-11-06'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
