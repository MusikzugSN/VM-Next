CREATE TABLE `applications` (
	`id` varchar(36) NOT NULL,
	`state` varchar(16) NOT NULL DEFAULT 'unconfirmed',
	`first_name` varchar(100) NOT NULL,
	`last_name` varchar(100) NOT NULL,
	`email` varchar(255) NOT NULL,
	`data` json NOT NULL,
	`consent_versions` json NOT NULL,
	`statute_valid_from` date,
	`token_hash` char(64),
	`confirmed_at` timestamp(6),
	`decided_at` timestamp(6),
	`decided_by` varchar(36),
	`decided_by_name` varchar(255),
	`reason` varchar(500),
	`member_id` varchar(36),
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `applications_id` PRIMARY KEY(`id`),
	CONSTRAINT `applications_state_check` CHECK(`applications`.`state` in ('unconfirmed', 'confirmed', 'accepting', 'accepted', 'rejected'))
);
--> statement-breakpoint
ALTER TABLE `member_settings` ADD `join_settings` json;--> statement-breakpoint
ALTER TABLE `applications` ADD CONSTRAINT `applications_decided_by_users_id_fk` FOREIGN KEY (`decided_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `applications` ADD CONSTRAINT `applications_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `applications_state_idx` ON `applications` (`state`,`created_at`);--> statement-breakpoint
CREATE INDEX `applications_token_idx` ON `applications` (`token_hash`);