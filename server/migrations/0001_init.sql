-- 점핑볼 ranking schema (Cloudflare D1 / SQLite)
CREATE TABLE users (
  id          TEXT PRIMARY KEY,              -- our pseudonymous id
  hash_hmac   TEXT NOT NULL UNIQUE,          -- HMAC(HASH_SECRET, Toss game user hash); the raw hash is never stored
  nick        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending', -- ok | pending (Toss check not done yet) | banned
  total       INTEGER NOT NULL DEFAULT 0,    -- sum of listed best scores on numbered stages (for the Toss leaderboard)
  created_at  INTEGER NOT NULL,
  verified_at INTEGER,
  last_seen   INTEGER
);

CREATE TABLE stage_defs (
  key         TEXT PRIMARY KEY,              -- s31, d20261229
  kind        TEXT NOT NULL,                 -- hand | gen | daily
  n           INTEGER,                       -- stage number for s*, daily slot for d*
  gen_version TEXT NOT NULL,
  map_hash    TEXT NOT NULL,
  par         REAL NOT NULL,                 -- bot time in seconds, the scoring reference
  stars       INTEGER NOT NULL,
  max_score   INTEGER NOT NULL,
  dir         INTEGER NOT NULL,
  rows        TEXT NOT NULL,                 -- JSON array of map rows, used for replay
  created_at  INTEGER NOT NULL
);

CREATE TABLE runs (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL,
  stage_key   TEXT NOT NULL,
  map_hash    TEXT NOT NULL,
  started_at  INTEGER NOT NULL,              -- server clock, ms
  finished_at INTEGER,
  result      TEXT,                          -- clear | fail | quit
  t           REAL,
  got         INTEGER,
  deaths      INTEGER,
  score       INTEGER,
  status      TEXT NOT NULL DEFAULT 'open',  -- open | ok | pending | rejected | closed
  reason      TEXT,
  verified    INTEGER NOT NULL DEFAULT 0,    -- 1 = input replay matched
  inputs_key  TEXT,                          -- R2 key of the input log, when kept
  app_version TEXT,
  resp        TEXT                           -- the finish response, so a resend after a lost reply gets the same answer
);
CREATE INDEX runs_user_started ON runs(user_id, started_at);
CREATE INDEX runs_started ON runs(started_at);

CREATE TABLE best_scores (
  stage_key   TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  score       INTEGER NOT NULL,
  t           REAL NOT NULL,
  got         INTEGER NOT NULL,
  run_id      TEXT NOT NULL,
  achieved_at INTEGER NOT NULL,
  listed      INTEGER NOT NULL DEFAULT 1,    -- 0 while the user or the run is pending, or the user is banned
  verified    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (stage_key, user_id)
);
-- one index serves top N, "around me" and the in-bucket part of my rank
CREATE INDEX best_board ON best_scores(stage_key, listed, score DESC, t ASC, achieved_at ASC);
CREATE INDEX best_user ON best_scores(user_id);

-- how many listed players sit in each 10-point bucket of a stage; my rank = people in higher buckets + people above me in mine + 1
CREATE TABLE score_hist (
  stage_key TEXT NOT NULL,
  bucket    INTEGER NOT NULL,
  n         INTEGER NOT NULL,
  PRIMARY KEY (stage_key, bucket)
);

-- users who asked to be deleted, until their BigQuery rows are gone too
CREATE TABLE deletions (
  user_id      TEXT PRIMARY KEY,
  requested_at INTEGER NOT NULL,
  bq_done_at   INTEGER
);
