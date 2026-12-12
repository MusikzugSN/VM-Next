CREATE TABLE `change_requests` (
	`id` varchar(36) NOT NULL,
	`member_id` varchar(36) NOT NULL,
	`changes` json NOT NULL,
	`previous` json NOT NULL,
	`valid_from` date NOT NULL,
	`message` varchar(1000),
	`state` varchar(16) NOT NULL DEFAULT 'open',
	`reason` varchar(500),
	`created_by` varchar(36),
	`decided_by` varchar(36),
	`decided_by_name` varchar(255),
	`decided_at` timestamp(6),
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `change_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `change_requests_state_check` CHECK(`change_requests`.`state` in ('open', 'scheduled', 'applied', 'rejected', 'withdrawn'))
);
--> statement-breakpoint
ALTER TABLE `members` ADD `idp_subject` varchar(255);--> statement-breakpoint
ALTER TABLE `members` ADD `idp_username` varchar(100);--> statement-breakpoint
ALTER TABLE `members` ADD `idp_invited_at` timestamp(6);--> statement-breakpoint
ALTER TABLE `members` ADD `account_linked_at` timestamp(6);--> statement-breakpoint
ALTER TABLE `member_settings` ADD `archive_years` int DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE `member_settings` ADD `audit_months` int DEFAULT 24 NOT NULL;--> statement-breakpoint
ALTER TABLE `member_settings` ADD `keep_offices` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `members` ADD CONSTRAINT `members_idp_subject_unique` UNIQUE(`idp_subject`);--> statement-breakpoint
ALTER TABLE `change_requests` ADD CONSTRAINT `change_requests_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `change_requests` ADD CONSTRAINT `change_requests_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `change_requests` ADD CONSTRAINT `change_requests_decided_by_users_id_fk` FOREIGN KEY (`decided_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `change_requests_member_idx` ON `change_requests` (`member_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `change_requests_state_idx` ON `change_requests` (`state`,`valid_from`);