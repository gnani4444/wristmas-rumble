CREATE TABLE IF NOT EXISTS mail (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  channel TEXT NOT NULL,
  side INTEGER NOT NULL,
  created INTEGER NOT NULL,
  body TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mail_read ON mail(channel,side,seq);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mail_expiry ON mail(created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS artist (
  job TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  created INTEGER NOT NULL,
  args TEXT NOT NULL,
  result TEXT,
  portrait TEXT,
  claimed INTEGER DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS artist_created ON artist(created);
