CREATE TABLE tuning (
    recorded INTEGER NOT NULL DEFAULT (unixepoch()),
    payload TEXT NOT NULL
);
CREATE INDEX tuning_recorded ON tuning(recorded);
