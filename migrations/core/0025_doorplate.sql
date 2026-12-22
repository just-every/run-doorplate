-- Doorplate: one installation looks after one company.
-- Instants are ISO 8601 text in UTC. A date without a time is YYYY-MM-DD.

-- Every version of every fact. The current value is the newest row of a field.
CREATE TABLE doorplate_facts (
  id INTEGER PRIMARY KEY,
  field TEXT NOT NULL CHECK (field IN
    ('name','category','address','service_area','phone','website','hours','services','links')),
  -- JSON. NULL means the company does not publish this fact.
  value TEXT CHECK (value IS NULL OR json_valid(value)),
  source TEXT NOT NULL,
  -- NULL means nobody who can speak for the company has confirmed it yet.
  confirmed_by TEXT,
  confirmed_at TEXT,
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  CHECK ((confirmed_by IS NULL) = (confirmed_at IS NULL))
) STRICT;
CREATE INDEX doorplate_facts_field ON doorplate_facts (field, id);

-- What a site's own rules said about asking for reviews, on the day someone read them.
CREATE TABLE doorplate_site_notes (
  id INTEGER PRIMARY KEY,
  site TEXT NOT NULL,
  asking TEXT NOT NULL CHECK (asking IN ('allowed','forbidden','no_rule_found','unclear')),
  note TEXT NOT NULL,
  quote TEXT NOT NULL,
  source_url TEXT NOT NULL,
  read_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL
) STRICT;
CREATE INDEX doorplate_site_notes_site ON doorplate_site_notes (site, id);

CREATE TABLE doorplate_listings (
  id TEXT PRIMARY KEY NOT NULL,
  site TEXT NOT NULL,
  site_name TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('found','not_found')),
  url TEXT,
  review_url TEXT,
  ownership TEXT NOT NULL CHECK (ownership IN ('unknown','claimed','unclaimed')),
  evidence TEXT NOT NULL,
  seen_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  CHECK ((state = 'found') = (url IS NOT NULL))
) STRICT;
CREATE UNIQUE INDEX doorplate_listings_url ON doorplate_listings (site, url) WHERE url IS NOT NULL;
CREATE UNIQUE INDEX doorplate_listings_missing ON doorplate_listings (site) WHERE url IS NULL;

-- A public page as someone read it, with the copy that proves each value.
CREATE TABLE doorplate_readings (
  id TEXT PRIMARY KEY NOT NULL,
  listing_id TEXT NOT NULL REFERENCES doorplate_listings (id),
  kind TEXT NOT NULL CHECK (kind IN ('listing','reviews')),
  origin TEXT NOT NULL CHECK (origin IN ('page','file','connection')),
  url TEXT NOT NULL,
  read_at TEXT NOT NULL,
  read_by TEXT NOT NULL,
  copy TEXT NOT NULL,
  -- JSON: a value as read, or null where the reader looked and found nothing.
  -- A field that nobody looked at has no key.
  says TEXT NOT NULL CHECK (json_valid(says)),
  rating REAL,
  review_count INTEGER CHECK (review_count IS NULL OR review_count >= 0),
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL
) STRICT;
CREATE INDEX doorplate_readings_listing ON doorplate_readings (listing_id, read_at);

-- Somebody submitted a correction on the site. Only a later reading shows it as fixed.
CREATE TABLE doorplate_corrections (
  id TEXT PRIMARY KEY NOT NULL,
  listing_id TEXT NOT NULL REFERENCES doorplate_listings (id),
  field TEXT NOT NULL,
  entered TEXT NOT NULL,
  submitted_at TEXT NOT NULL,
  submitted_by TEXT NOT NULL,
  evidence TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL
) STRICT;
CREATE INDEX doorplate_corrections_listing ON doorplate_corrections (listing_id, field, submitted_at);

CREATE TABLE doorplate_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  ref TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('finished_job','good_moment')),
  finished_on TEXT NOT NULL,
  what TEXT,
  name TEXT,
  email TEXT,
  phone TEXT,
  -- One-way marks of the address and number. They outlive the contact details.
  email_mark TEXT,
  phone_mark TEXT,
  skip_reason TEXT CHECK (skip_reason IS NULL OR skip_reason IN
    ('no_contact','no_site_allows_asking','job_cancelled','not_a_customer','too_long_ago','asked_for_another_job')),
  skipped_at TEXT,
  erased_at TEXT,
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL
) STRICT;
CREATE INDEX doorplate_jobs_finished ON doorplate_jobs (finished_on);
CREATE INDEX doorplate_jobs_email ON doorplate_jobs (email_mark);
CREATE INDEX doorplate_jobs_phone ON doorplate_jobs (phone_mark);

-- At most one request and one follow-up for each job.
CREATE TABLE doorplate_requests (
  id TEXT PRIMARY KEY NOT NULL,
  job_id TEXT NOT NULL REFERENCES doorplate_jobs (id),
  step INTEGER NOT NULL CHECK (step IN (1, 2)),
  listing_id TEXT NOT NULL REFERENCES doorplate_listings (id),
  review_url TEXT NOT NULL,
  personal_line TEXT,
  stop_token TEXT NOT NULL UNIQUE,
  prepared_by TEXT NOT NULL,
  prepared_at TEXT NOT NULL,
  outcome TEXT NOT NULL DEFAULT 'prepared' CHECK (outcome IN ('prepared','handed_over','sent','not_sent')),
  outcome_at TEXT,
  outcome_by TEXT,
  evidence TEXT,
  after_optout INTEGER NOT NULL DEFAULT 0 CHECK (after_optout IN (0, 1)),
  UNIQUE (job_id, step)
) STRICT;

-- People who must never be asked. There is no way to take a mark away.
CREATE TABLE doorplate_optouts (
  mark TEXT PRIMARY KEY NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('opted_out','erased')),
  evidence TEXT NOT NULL,
  said_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL
) STRICT;
CREATE TRIGGER doorplate_optout_final BEFORE DELETE ON doorplate_optouts
BEGIN SELECT RAISE(ABORT, 'An opt-out is final'); END;

-- Written on first use, so an archive restores its own salt and keeps every mark valid.
CREATE TABLE doorplate_salt (id INTEGER PRIMARY KEY CHECK (id = 1), salt TEXT NOT NULL) STRICT;

CREATE TABLE doorplate_reviews (
  id TEXT PRIMARY KEY NOT NULL,
  listing_id TEXT NOT NULL REFERENCES doorplate_listings (id),
  -- The site's own id where a file or connection gives one.
  site_ref TEXT,
  -- One-way mark of reviewer and opening words, so the same review is recognised.
  fingerprint TEXT NOT NULL,
  reviewer TEXT,
  rating REAL,
  text TEXT,
  posted_at TEXT,
  url TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  first_reading_id TEXT NOT NULL REFERENCES doorplate_readings (id),
  first_seen_at TEXT NOT NULL,
  job_id TEXT REFERENCES doorplate_jobs (id),
  closed_at TEXT,
  closed_by TEXT,
  closed_reason TEXT,
  -- The answer that is on the site, with its evidence.
  live_text TEXT,
  -- The version of the review that this answer belongs to. A later version is open again.
  live_version INTEGER,
  live_url TEXT,
  live_posted_at TEXT,
  live_seen_at TEXT,
  live_reading_id TEXT REFERENCES doorplate_readings (id),
  erased_at TEXT,
  UNIQUE (listing_id, fingerprint)
) STRICT;
CREATE UNIQUE INDEX doorplate_reviews_site_ref ON doorplate_reviews (listing_id, site_ref) WHERE site_ref IS NOT NULL;
CREATE INDEX doorplate_reviews_posted ON doorplate_reviews (posted_at);

CREATE TABLE doorplate_review_versions (
  review_id TEXT NOT NULL REFERENCES doorplate_reviews (id),
  version INTEGER NOT NULL,
  rating REAL,
  text TEXT,
  replaced_at TEXT NOT NULL,
  PRIMARY KEY (review_id, version)
) STRICT;

CREATE TABLE doorplate_replies (
  id TEXT PRIMARY KEY NOT NULL,
  review_id TEXT NOT NULL REFERENCES doorplate_reviews (id),
  version INTEGER NOT NULL,
  review_version INTEGER NOT NULL,
  text TEXT NOT NULL,
  drafted_by TEXT NOT NULL,
  drafted_at TEXT NOT NULL,
  approved_by TEXT,
  approved_at TEXT,
  UNIQUE (review_id, version)
) STRICT;

-- Counts someone took from a named source. The current count is the newest row.
CREATE TABLE doorplate_enquiries (
  id INTEGER PRIMARY KEY,
  site TEXT NOT NULL,
  month TEXT NOT NULL,
  number INTEGER NOT NULL CHECK (number >= 0),
  source TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL
) STRICT;
CREATE INDEX doorplate_enquiries_month ON doorplate_enquiries (site, month, id);
