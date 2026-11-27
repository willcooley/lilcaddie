CREATE TABLE `approvals` (
	`id` integer PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`phase` text NOT NULL,
	`target` text,
	`note` text,
	`by` text NOT NULL,
	`event_seq` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `artifacts` (
	`id` integer PRIMARY KEY NOT NULL,
	`run_id` text,
	`name` text NOT NULL,
	`path` text NOT NULL,
	`sha256` text NOT NULL,
	`template_sha256` text NOT NULL,
	`data_sha256` text NOT NULL,
	`event_seq` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `artifacts_run` ON `artifacts` (`run_id`,`name`,`id`);--> statement-breakpoint
CREATE TABLE `cursors` (
	`id` text PRIMARY KEY NOT NULL,
	`epoch` integer DEFAULT 1 NOT NULL,
	`status` text NOT NULL,
	`loop` text,
	`run_id` text,
	`phase` text,
	`route` text,
	`goal` text,
	`hops` integer DEFAULT 0 NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`reason` text,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `decisions` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text,
	`phase` text,
	`source` text NOT NULL,
	`question` text NOT NULL,
	`chosen` text NOT NULL,
	`options` text NOT NULL,
	`rationale` text NOT NULL,
	`reversibility` text NOT NULL,
	`confidence` real NOT NULL,
	`status` text NOT NULL,
	`rule` text NOT NULL,
	`note` text,
	`resolved_by` text,
	`resolved_at` text,
	`event_seq` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `decisions_run` ON `decisions` (`run_id`,`status`);--> statement-breakpoint
CREATE TABLE `events` (
	`seq` integer PRIMARY KEY NOT NULL,
	`run_id` text,
	`kind` text NOT NULL,
	`actor` text NOT NULL,
	`payload` text NOT NULL,
	`created_at` text NOT NULL,
	`prev_hash` text NOT NULL,
	`hash` text NOT NULL,
	`idem_key` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `events_hash_unique` ON `events` (`hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `events_idem_key_unique` ON `events` (`idem_key`);--> statement-breakpoint
CREATE INDEX `events_run` ON `events` (`run_id`,`seq`);--> statement-breakpoint
CREATE INDEX `events_kind` ON `events` (`kind`,`seq`);--> statement-breakpoint
CREATE TABLE `evidence` (
	`id` integer PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`phase` text NOT NULL,
	`kind` text NOT NULL,
	`summary` text NOT NULL,
	`data` text,
	`event_seq` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `evidence_run` ON `evidence` (`run_id`,`kind`);--> statement-breakpoint
CREATE TABLE `gate_results` (
	`id` integer PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`phase` text NOT NULL,
	`attempt` integer NOT NULL,
	`gate` text NOT NULL,
	`pass` integer NOT NULL,
	`message` text NOT NULL,
	`evidence` text NOT NULL,
	`event_seq` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `gate_results_run` ON `gate_results` (`run_id`,`phase`,`event_seq`);--> statement-breakpoint
CREATE TABLE `memories` (
	`id` text PRIMARY KEY NOT NULL,
	`scope` text NOT NULL,
	`kind` text NOT NULL,
	`key` text,
	`content` text NOT NULL,
	`tags` text NOT NULL,
	`source_run` text,
	`superseded_by` text,
	`event_seq` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `memories_scope` ON `memories` (`scope`,`key`);--> statement-breakpoint
CREATE TABLE `outputs` (
	`id` integer PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`loop` text NOT NULL,
	`phase` text NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	`event_seq` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `outputs_run` ON `outputs` (`run_id`,`key`,`id`);--> statement-breakpoint
CREATE TABLE `runs` (
	`id` text PRIMARY KEY NOT NULL,
	`loop` text NOT NULL,
	`loop_version` text NOT NULL,
	`loop_hash` text NOT NULL,
	`goal` text,
	`status` text NOT NULL,
	`phase_index` integer DEFAULT 0 NOT NULL,
	`phase` text NOT NULL,
	`attempt` integer DEFAULT 0 NOT NULL,
	`iteration` integer DEFAULT 0 NOT NULL,
	`harness` text,
	`cursor_id` text NOT NULL,
	`cursor_epoch` integer NOT NULL,
	`lease_owner` text,
	`lease_expires` text,
	`reason` text,
	`started_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`ended_at` text
);
--> statement-breakpoint
CREATE INDEX `runs_status` ON `runs` (`status`,`started_at`);--> statement-breakpoint
CREATE INDEX `runs_cursor` ON `runs` (`cursor_id`,`cursor_epoch`,`started_at`);