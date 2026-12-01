-- Custom migration: the parts of the store Drizzle's schema DSL cannot express.
--
-- Statements are separated by the statement-breakpoint marker, NOT by ";".
-- A trigger body contains semicolons, so each trigger must be one chunk.

-- The ledger is append-only. These triggers make that a property of the
-- database rather than a convention: any UPDATE or DELETE on `events` aborts,
-- no matter which process or tool issues it.
CREATE TRIGGER `events_no_update` BEFORE UPDATE ON `events`
BEGIN
  SELECT RAISE(ABORT, 'lilcaddie ledger is append-only: events cannot be updated');
END;
--> statement-breakpoint
CREATE TRIGGER `events_no_delete` BEFORE DELETE ON `events`
BEGIN
  SELECT RAISE(ABORT, 'lilcaddie ledger is append-only: events cannot be deleted');
END;
--> statement-breakpoint
-- Full-text index over memories, ranked with BM25 at query time.
-- `memory_id` is stored but not indexed; it joins back to `memories.id`.
CREATE VIRTUAL TABLE `memories_fts` USING fts5(
  `memory_id` UNINDEXED,
  `key`,
  `content`,
  `tags`,
  tokenize = 'porter unicode61'
);
