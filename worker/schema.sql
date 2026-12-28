CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  quick_code TEXT UNIQUE NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS user_history (
  user_id TEXT NOT NULL,
  slug TEXT NOT NULL,
  source TEXT NOT NULL,
  name TEXT NOT NULL,
  origin_name TEXT DEFAULT '',
  poster_url TEXT DEFAULT '',
  episode_slug TEXT DEFAULT '',
  episode_name TEXT DEFAULT '',
  server_index INTEGER DEFAULT 0,
  position_sec REAL DEFAULT 0,
  duration_sec REAL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, slug)
);

CREATE TABLE IF NOT EXISTS user_favorites (
  user_id TEXT NOT NULL,
  slug TEXT NOT NULL,
  source TEXT NOT NULL,
  name TEXT NOT NULL,
  origin_name TEXT DEFAULT '',
  poster_url TEXT DEFAULT '',
  thumb_url TEXT DEFAULT '',
  year INTEGER DEFAULT 0,
  quality TEXT DEFAULT '',
  episode_current TEXT DEFAULT '',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, slug)
);

CREATE TABLE IF NOT EXISTS app_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_history_user_time ON user_history(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_favorites_user_time ON user_favorites(user_id, created_at DESC);
