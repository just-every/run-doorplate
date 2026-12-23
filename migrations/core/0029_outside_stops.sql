-- doorplate.outside.list looks for new opt-outs by time every few minutes. Only adds an index.
CREATE INDEX IF NOT EXISTS doorplate_optouts_recorded ON doorplate_optouts (recorded_at);
