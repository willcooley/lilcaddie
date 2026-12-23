CREATE TABLE `clubhouse_link` (
	`id` integer PRIMARY KEY NOT NULL,
	`server` text NOT NULL,
	`checkout` text NOT NULL,
	`event_seq` integer NOT NULL,
	`linked_at` text NOT NULL,
	CONSTRAINT "clubhouse_link_one_row" CHECK("clubhouse_link"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE `record_deliveries` (
	`id` integer PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`level` text NOT NULL,
	`state` text DEFAULT 'waiting' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`bytes` integer,
	`answer` text,
	`claimed_by` text,
	`claim_expires` text,
	`event_seq` integer NOT NULL,
	`queued_at` text NOT NULL,
	`attempted_at` text
);
--> statement-breakpoint
CREATE INDEX `record_deliveries_next` ON `record_deliveries` (`state`,`attempts`,`queued_at`,`id`);--> statement-breakpoint
CREATE INDEX `record_deliveries_run` ON `record_deliveries` (`run_id`);