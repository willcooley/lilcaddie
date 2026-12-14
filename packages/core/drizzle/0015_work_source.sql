ALTER TABLE `work_items` ADD `source` text DEFAULT 'local' NOT NULL;--> statement-breakpoint
ALTER TABLE `work_items` ADD `external` text;--> statement-breakpoint
ALTER TABLE `work_items` ADD `seen_hash` text;--> statement-breakpoint
CREATE UNIQUE INDEX `work_items_external` ON `work_items` (`external`);