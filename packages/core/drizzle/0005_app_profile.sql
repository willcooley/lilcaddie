CREATE TABLE `app_profile` (
	`id` integer PRIMARY KEY NOT NULL,
	`stamp` text NOT NULL,
	`profile` text NOT NULL,
	`shape` text NOT NULL,
	`shape_changed_at` text NOT NULL,
	`event_seq` integer NOT NULL,
	`built_at` text NOT NULL
);
