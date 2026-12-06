CREATE TABLE `run_sessions` (
	`id` integer PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`session` text NOT NULL,
	`harness` text NOT NULL,
	`event_seq` integer NOT NULL,
	`joined_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `run_sessions_run_session` ON `run_sessions` (`run_id`,`session`);