-- today's progress board (Korea date): how far each player got today, and that stage's clear time
CREATE TABLE daily_progress (
  day INTEGER NOT NULL,          -- yyyymmdd, Korea time
  user_id TEXT NOT NULL,
  stage INTEGER NOT NULL,        -- highest stage cleared today
  t REAL NOT NULL,               -- best clear time of that stage today, seconds
  at INTEGER NOT NULL,           -- when that record was made (ties go to whoever got there first)
  listed INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day, user_id)
);
CREATE INDEX daily_progress_board ON daily_progress(day, listed, stage DESC, t ASC, at ASC);
