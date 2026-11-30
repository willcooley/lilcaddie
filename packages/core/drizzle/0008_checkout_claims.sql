CREATE TABLE `checkout_claims` (
	`id` text PRIMARY KEY NOT NULL,
	`session` text NOT NULL,
	`harness` text NOT NULL,
	`claimed_at` text NOT NULL,
	`renewed_at` text NOT NULL,
	`event_seq` integer NOT NULL
);
