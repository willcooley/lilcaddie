CREATE TABLE `waivers` (
	`id` text PRIMARY KEY NOT NULL,
	`gate` text NOT NULL,
	`scope` text NOT NULL,
	`rule` text,
	`file` text,
	`line_text` text,
	`path` text,
	`reason` text NOT NULL,
	`by` text NOT NULL,
	`agent` integer NOT NULL,
	`run_id` text,
	`state` text NOT NULL,
	`settled_by` text,
	`settled_at` text,
	`event_seq` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `waivers_state` ON `waivers` (`state`,`run_id`);