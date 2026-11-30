CREATE TABLE `member_emergency_contacts` (
	`id` varchar(36) NOT NULL,
	`member_id` varchar(36) NOT NULL,
	`name` varchar(200) NOT NULL,
	`phone` varchar(64) NOT NULL,
	`relation` varchar(100),
	`position` int NOT NULL,
	CONSTRAINT `member_emergency_contacts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `member_relations` (
	`id` varchar(36) NOT NULL,
	`member_id` varchar(36) NOT NULL,
	`guardian_member_id` varchar(36),
	`first_name` varchar(100),
	`last_name` varchar(100),
	`phone` varchar(64),
	`email` varchar(255),
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `member_relations_id` PRIMARY KEY(`id`),
	CONSTRAINT `member_relations_person_check` CHECK(`member_relations`.`guardian_member_id` is not null or `member_relations`.`last_name` is not null)
);
--> statement-breakpoint
CREATE TABLE `member_settings` (
	`id` int NOT NULL,
	`member_number_prefix` varchar(16) NOT NULL DEFAULT '',
	`member_number_digits` int NOT NULL DEFAULT 4,
	`next_member_number` int NOT NULL DEFAULT 1,
	`updated_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `member_settings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `member_status_history` (
	`id` varchar(36) NOT NULL,
	`member_id` varchar(36) NOT NULL,
	`status_key` varchar(40) NOT NULL,
	`valid_from` date NOT NULL,
	`valid_to` date,
	`exit_reason_key` varchar(40),
	`notice_date` date,
	`deviation_reason` varchar(500),
	`created_by` varchar(36),
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `member_status_history_id` PRIMARY KEY(`id`),
	CONSTRAINT `member_status_history_range_check` CHECK(`member_status_history`.`valid_to` is null or `member_status_history`.`valid_to` >= `member_status_history`.`valid_from`)
);
--> statement-breakpoint
ALTER TABLE `member_emergency_contacts` ADD CONSTRAINT `member_emergency_contacts_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `member_relations` ADD CONSTRAINT `member_relations_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `member_relations` ADD CONSTRAINT `member_relations_guardian_member_id_members_id_fk` FOREIGN KEY (`guardian_member_id`) REFERENCES `members`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `member_status_history` ADD CONSTRAINT `member_status_history_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `member_status_history` ADD CONSTRAINT `member_status_history_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `member_emergency_contacts_member_idx` ON `member_emergency_contacts` (`member_id`,`position`);--> statement-breakpoint
CREATE INDEX `member_relations_member_idx` ON `member_relations` (`member_id`);--> statement-breakpoint
CREATE INDEX `member_relations_guardian_idx` ON `member_relations` (`guardian_member_id`);--> statement-breakpoint
CREATE INDEX `member_status_history_member_idx` ON `member_status_history` (`member_id`,`valid_from`);--> statement-breakpoint
CREATE INDEX `member_status_history_status_idx` ON `member_status_history` (`status_key`,`valid_from`);