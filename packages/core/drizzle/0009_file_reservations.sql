CREATE TABLE `file_reservations` (
	`id` integer PRIMARY KEY NOT NULL,
	`glob` text NOT NULL,
	`agent` text NOT NULL,
	`note` text,
	`reserved_at` text NOT NULL,
	`expires` text NOT NULL,
	`event_seq` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `file_reservations_agent` ON `file_reservations` (`agent`,`id`);