CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY NOT NULL,
  week TEXT NOT NULL,
  alias TEXT NOT NULL,
  score INTEGER NOT NULL,
  level INTEGER NOT NULL,
  delivered INTEGER NOT NULL,
  missed INTEGER NOT NULL,
  duration INTEGER NOT NULL,
  profile TEXT NOT NULL,
  created TEXT NOT NULL,
  email TEXT
);
CREATE INDEX IF NOT EXISTS weekly_rank ON runs (week,level DESC,score DESC,delivered DESC,missed ASC,duration ASC,created,id);
