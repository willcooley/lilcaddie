CREATE TABLE `work_items` (
	`id` text PRIMARY KEY NOT NULL,
	`goal` text NOT NULL,
	`loop` text,
	`depends_on` text NOT NULL,
	`status` text NOT NULL,
	`added_by` text NOT NULL,
	`claimed_by` text,
	`claim_expires` text,
	`run_id` text,
	`note` text,
	`version` integer DEFAULT 0 NOT NULL,
	`event_seq` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `work_items_status` ON `work_items` (`status`,`created_at`);