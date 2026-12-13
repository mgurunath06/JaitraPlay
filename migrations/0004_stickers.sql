CREATE TABLE stickers (
    id INTEGER PRIMARY KEY,
    activity_id TEXT NOT NULL,
    earned_day TEXT NOT NULL DEFAULT (date('now', 'localtime'))
);
