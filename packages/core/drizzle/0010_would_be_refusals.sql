CREATE TABLE `would_be_refusals` (
	`id` integer PRIMARY KEY NOT NULL,
	`reason` text NOT NULL,
	`cut` integer NOT NULL,
	`tool` text,
	`session` text,
	`harness` text NOT NULL,
	`run_id` text,
	`phase` text,
	`event_seq` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `would_be_refusals_created` ON `would_be_refusals` (`created_at`,`id`);