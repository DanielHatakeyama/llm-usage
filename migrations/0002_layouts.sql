-- Every version of the dashboard's layout. The newest row is live. Undo goes back to the parent; 0 is the built-in start.
CREATE TABLE layouts (id INTEGER PRIMARY KEY, parent INTEGER NOT NULL, at INTEGER NOT NULL, note TEXT NOT NULL, body TEXT NOT NULL);
