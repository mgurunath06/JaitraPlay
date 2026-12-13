CREATE TABLE learning (
    id INTEGER PRIMARY KEY,
    child TEXT NOT NULL,
    game TEXT NOT NULL,
    token TEXT NOT NULL,
    signature TEXT NOT NULL,
    shown INTEGER NOT NULL DEFAULT (unixepoch()),
    correct INTEGER,
    position INTEGER,
    revisit INTEGER NOT NULL,
    repeated INTEGER NOT NULL,
    archived INTEGER NOT NULL DEFAULT 0,
    UNIQUE(child, token)
);
CREATE INDEX learning_window ON learning(child, archived, game, id DESC);
