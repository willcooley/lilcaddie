CREATE TABLE `code_refs` (
	`id` integer PRIMARY KEY NOT NULL,
	`file` text NOT NULL,
	`from_symbol` text,
	`relation` text NOT NULL,
	`target` text NOT NULL,
	`target_file` text,
	`line` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `code_refs_file` ON `code_refs` (`file`,`line`);--> statement-breakpoint
CREATE INDEX `code_refs_target` ON `code_refs` (`target`);--> statement-breakpoint
CREATE INDEX `code_refs_target_file` ON `code_refs` (`target_file`);--> statement-breakpoint
CREATE TABLE `code_symbols` (
	`id` integer PRIMARY KEY NOT NULL,
	`file` text NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`container` text,
	`start_line` integer NOT NULL,
	`end_line` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `code_symbols_file` ON `code_symbols` (`file`,`start_line`);--> statement-breakpoint
CREATE INDEX `code_symbols_name` ON `code_symbols` (`name`);--> statement-breakpoint
CREATE TABLE `indexed_files` (
	`path` text PRIMARY KEY NOT NULL,
	`sha256` text NOT NULL,
	`size` integer NOT NULL,
	`mtime_ms` real NOT NULL,
	`language` text NOT NULL,
	`extractor` integer NOT NULL,
	`parsed` integer NOT NULL,
	`event_seq` integer NOT NULL,
	`indexed_at` text NOT NULL
);
