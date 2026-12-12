CREATE TABLE `criminal_record_notes` (
	`id` varchar(36) NOT NULL,
	`member_id` varchar(36) NOT NULL,
	`inspected_on` date NOT NULL,
	`inspected_by` varchar(200) NOT NULL,
	`issued_on` date NOT NULL,
	`resubmit_on` date NOT NULL,
	`recorded_by` varchar(36),
	`recorded_by_name` varchar(255),
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `criminal_record_notes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `honor_proposals` (
	`id` varchar(36) NOT NULL,
	`member_id` varchar(36) NOT NULL,
	`rule_key` varchar(40) NOT NULL,
	`year` int NOT NULL,
	`decision` varchar(16) NOT NULL,
	`reason` varchar(500),
	`decided_by` varchar(36),
	`decided_by_name` varchar(255) NOT NULL,
	`decided_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `honor_proposals_id` PRIMARY KEY(`id`),
	CONSTRAINT `honor_proposals_member_rule_year_idx` UNIQUE(`member_id`,`rule_key`,`year`),
	CONSTRAINT `honor_proposals_decision_check` CHECK(`honor_proposals`.`decision` in ('approve', 'later', 'agm'))
);
--> statement-breakpoint
CREATE TABLE `honor_rule_versions` (
	`id` varchar(36) NOT NULL,
	`valid_from` date NOT NULL,
	`note` varchar(200),
	`content` json NOT NULL,
	`created_by` varchar(36),
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	`updated_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `honor_rule_versions_id` PRIMARY KEY(`id`),
	CONSTRAINT `honor_rule_versions_valid_from_unique` UNIQUE(`valid_from`)
);
--> statement-breakpoint
CREATE TABLE `member_honors` (
	`id` varchar(36) NOT NULL,
	`member_id` varchar(36) NOT NULL,
	`rule_key` varchar(40),
	`name` varchar(200) NOT NULL,
	`awarded_by` varchar(16) NOT NULL,
	`awarded_on` date NOT NULL,
	`occasion` varchar(200),
	`created_by` varchar(36),
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `member_honors_id` PRIMARY KEY(`id`),
	CONSTRAINT `member_honors_member_rule_idx` UNIQUE(`member_id`,`rule_key`),
	CONSTRAINT `member_honors_awarded_by_check` CHECK(`member_honors`.`awarded_by` in ('federation', 'club'))
);
--> statement-breakpoint
CREATE TABLE `member_offices` (
	`id` varchar(36) NOT NULL,
	`member_id` varchar(36) NOT NULL,
	`name` varchar(100) NOT NULL,
	`valid_from` date NOT NULL,
	`valid_to` date,
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `member_offices_id` PRIMARY KEY(`id`),
	CONSTRAINT `member_offices_range_check` CHECK(`member_offices`.`valid_to` is null or `member_offices`.`valid_to` >= `member_offices`.`valid_from`)
);
--> statement-breakpoint
CREATE TABLE `member_qualifications` (
	`id` varchar(36) NOT NULL,
	`member_id` varchar(36) NOT NULL,
	`type_id` varchar(36) NOT NULL,
	`acquired_on` date NOT NULL,
	`valid_until` date,
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `member_qualifications_id` PRIMARY KEY(`id`),
	CONSTRAINT `member_qualifications_range_check` CHECK(`member_qualifications`.`valid_until` is null or `member_qualifications`.`valid_until` >= `member_qualifications`.`acquired_on`)
);
--> statement-breakpoint
CREATE TABLE `qualification_types` (
	`id` varchar(36) NOT NULL,
	`name` varchar(100) NOT NULL,
	`category` varchar(100) NOT NULL,
	`expires` boolean NOT NULL,
	`validity_months` int,
	`reminder_months` int,
	`archived_at` timestamp(6),
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	`updated_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `qualification_types_id` PRIMARY KEY(`id`),
	CONSTRAINT `qualification_types_name_idx` UNIQUE((lower(`name`))),
	CONSTRAINT `qualification_types_validity_check` CHECK(`qualification_types`.`expires` = false or `qualification_types`.`validity_months` is not null)
);
--> statement-breakpoint
ALTER TABLE `criminal_record_notes` ADD CONSTRAINT `criminal_record_notes_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `criminal_record_notes` ADD CONSTRAINT `criminal_record_notes_recorded_by_users_id_fk` FOREIGN KEY (`recorded_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `honor_proposals` ADD CONSTRAINT `honor_proposals_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `honor_proposals` ADD CONSTRAINT `honor_proposals_decided_by_users_id_fk` FOREIGN KEY (`decided_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `honor_rule_versions` ADD CONSTRAINT `honor_rule_versions_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `member_honors` ADD CONSTRAINT `member_honors_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `member_honors` ADD CONSTRAINT `member_honors_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `member_offices` ADD CONSTRAINT `member_offices_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `member_qualifications` ADD CONSTRAINT `member_qualifications_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `member_qualifications` ADD CONSTRAINT `member_qualifications_type_id_qualification_types_id_fk` FOREIGN KEY (`type_id`) REFERENCES `qualification_types`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `criminal_record_notes_member_idx` ON `criminal_record_notes` (`member_id`,`inspected_on`);--> statement-breakpoint
CREATE INDEX `criminal_record_notes_resubmit_idx` ON `criminal_record_notes` (`resubmit_on`);--> statement-breakpoint
CREATE INDEX `honor_proposals_year_idx` ON `honor_proposals` (`year`);--> statement-breakpoint
CREATE INDEX `member_honors_member_idx` ON `member_honors` (`member_id`,`awarded_on`);--> statement-breakpoint
CREATE INDEX `member_honors_awarded_idx` ON `member_honors` (`awarded_on`);--> statement-breakpoint
CREATE INDEX `member_offices_member_idx` ON `member_offices` (`member_id`,`valid_from`);--> statement-breakpoint
CREATE INDEX `member_offices_name_idx` ON `member_offices` (`name`);--> statement-breakpoint
CREATE INDEX `member_qualifications_member_idx` ON `member_qualifications` (`member_id`,`type_id`);--> statement-breakpoint
CREATE INDEX `member_qualifications_valid_idx` ON `member_qualifications` (`valid_until`);