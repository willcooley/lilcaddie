CREATE TABLE `activity` (
	`id` integer PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`name` text NOT NULL,
	`run_id` text,
	`ok` integer NOT NULL,
	`error_code` text,
	`error_message` text,
	`duration_ms` integer NOT NULL,
	`args` text NOT NULL,
	`actor` text NOT NULL,
	`event_seq` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `activity_ok` ON `activity` (`ok`,`id`);--> statement-breakpoint
CREATE INDEX `activity_name` ON `activity` (`name`,`id`);--> statement-breakpoint
CREATE INDEX `activity_run` ON `activity` (`run_id`,`id`);