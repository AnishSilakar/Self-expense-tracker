-- Every JSON document the app stores (users.json, users/<id>/settings.json,
-- users/<id>/transactions/2026.json, users/<id>/loans/loan_001.json, …) is one
-- row, keyed by its path. `etag` is the SHA-256 of `body` and is used for
-- optimistic concurrency (UPDATE … WHERE etag = ?).
CREATE TABLE IF NOT EXISTS app_documents (
  doc_key    VARCHAR(512) NOT NULL,
  body       LONGTEXT     NOT NULL,
  etag       CHAR(64)     NOT NULL,
  updated_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (doc_key)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;
