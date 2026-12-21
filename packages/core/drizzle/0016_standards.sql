CREATE TABLE `standard_documents` (
	`hash` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`body` text NOT NULL,
	`event_seq` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `standard_signoffs` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`subject` text NOT NULL,
	`hash` text,
	`run_id` text,
	`reason` text NOT NULL,
	`by` text NOT NULL,
	`state` text NOT NULL,
	`revoked_by` text,
	`revoked_at` text,
	`event_seq` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `standard_signoffs_kind` ON `standard_signoffs` (`kind`,`state`);