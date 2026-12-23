-- The company's job tool sends each finished job here by itself, signed with a secret both sides hold.
-- The secret is sealed before it is stored. It is a credential, so it never enters an archive (excludeTables).
CREATE TABLE doorplate_job_tool (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  secret TEXT NOT NULL,
  connected_by TEXT NOT NULL,
  connected_at TEXT NOT NULL
) STRICT;

-- One row for each event, so none counts twice. It names nobody: the sender's own ids may be an address or
-- a number, so event_id, customer and job are salted one-way digests, and so is digest, of the whole body.
CREATE TABLE doorplate_job_events (
  event_id TEXT PRIMARY KEY NOT NULL,
  digest TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('job.finished','customer.changed')),
  -- Connects a later change with the jobs of the customer, and an earlier no with their later jobs.
  customer TEXT NOT NULL,
  job TEXT,
  -- NULL when no job was on record as the event arrived.
  job_id TEXT REFERENCES doorplate_jobs (id),
  no_contact INTEGER NOT NULL CHECK (no_contact IN (0, 1)),
  undone INTEGER NOT NULL CHECK (undone IN (0, 1)),
  -- It happened before the tool was connected, so the tool may have asked the customer itself.
  early INTEGER NOT NULL CHECK (early IN (0, 1)),
  occurred_at TEXT NOT NULL,
  received_at TEXT NOT NULL
) STRICT;
CREATE INDEX doorplate_job_events_customer ON doorplate_job_events (customer, job_id);
CREATE INDEX doorplate_job_events_undone ON doorplate_job_events (job) WHERE undone = 1;
