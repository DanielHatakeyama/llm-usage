-- One row per answer from Claude. The id is Claude's own, so sending the same log twice changes nothing.
CREATE TABLE calls (
  id TEXT PRIMARY KEY, at INTEGER NOT NULL, machine TEXT NOT NULL, session TEXT NOT NULL, project TEXT NOT NULL, model TEXT NOT NULL,
  agent TEXT NOT NULL, effort TEXT NOT NULL, fast INTEGER NOT NULL, us INTEGER NOT NULL, long INTEGER NOT NULL,
  input INTEGER NOT NULL, output INTEGER NOT NULL, thinking INTEGER NOT NULL, write5m INTEGER NOT NULL, write1h INTEGER NOT NULL, read INTEGER NOT NULL,
  searches INTEGER NOT NULL, tools TEXT, estimated INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX calls_at ON calls(at);
CREATE TABLE limits (at INTEGER NOT NULL, kind TEXT NOT NULL, machine TEXT NOT NULL, PRIMARY KEY (at, kind)) WITHOUT ROWID;
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
