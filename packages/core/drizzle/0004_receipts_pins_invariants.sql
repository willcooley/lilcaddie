CREATE TABLE `break_glass` (
	`id` integer PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`reason` text NOT NULL,
	`by` text NOT NULL,
	`paths` text NOT NULL,
	`expires_at` text NOT NULL,
	`event_seq` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `break_glass_run` ON `break_glass` (`run_id`,`id`);--> statement-breakpoint
ALTER TABLE `evidence` ADD `source` text DEFAULT 'reported' NOT NULL;--> statement-breakpoint
ALTER TABLE `evidence` ADD `command` text;--> statement-breakpoint
ALTER TABLE `evidence` ADD `exit_code` integer;--> statement-breakpoint
ALTER TABLE `evidence` ADD `fingerprint` text;--> statement-breakpoint
ALTER TABLE `evidence` ADD `weak` text;--> statement-breakpoint
ALTER TABLE `gate_results` ADD `evaluated` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `gate_results` ADD `enforced` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `memories` ADD `files` text;--> statement-breakpoint
ALTER TABLE `runs` ADD `pins` text;