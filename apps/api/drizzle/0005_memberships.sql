CREATE TABLE `club_membership_members` (
	`id` varchar(36) NOT NULL,
	`membership_id` varchar(36) NOT NULL,
	`member_id` varchar(36) NOT NULL,
	`valid_from` date NOT NULL,
	`valid_to` date,
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `club_membership_members_id` PRIMARY KEY(`id`),
	CONSTRAINT `club_membership_members_open_idx` UNIQUE(`member_id`,((case when `valid_to` is null then 1 end))),
	CONSTRAINT `club_membership_members_range_check` CHECK(`club_membership_members`.`valid_to` is null or `club_membership_members`.`valid_to` >= `club_membership_members`.`valid_from`)
);
--> statement-breakpoint
CREATE TABLE `club_membership_models` (
	`id` varchar(36) NOT NULL,
	`membership_id` varchar(36) NOT NULL,
	`model_key` varchar(40) NOT NULL,
	`valid_from` date NOT NULL,
	`valid_to` date,
	`created_by` varchar(36),
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `club_membership_models_id` PRIMARY KEY(`id`),
	CONSTRAINT `club_membership_models_start_idx` UNIQUE(`membership_id`,`valid_from`),
	CONSTRAINT `club_membership_models_range_check` CHECK(`club_membership_models`.`valid_to` is null or `club_membership_models`.`valid_to` >= `club_membership_models`.`valid_from`)
);
--> statement-breakpoint
CREATE TABLE `club_memberships` (
	`id` varchar(36) NOT NULL,
	`payer_member_id` varchar(36),
	`payer_relation_id` varchar(36),
	`limit_override_reason` varchar(500),
	`limit_override_at` timestamp(6),
	`limit_override_by` varchar(36),
	`created_by` varchar(36),
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	`updated_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `club_memberships_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `members` ADD `training_proof_on` date;--> statement-breakpoint
ALTER TABLE `members` ADD `training_proof_until` date;--> statement-breakpoint
ALTER TABLE `member_settings` ADD `year_end_check_from` varchar(5) DEFAULT '10-01' NOT NULL;--> statement-breakpoint
ALTER TABLE `club_membership_members` ADD CONSTRAINT `club_membership_members_membership_id_club_memberships_id_fk` FOREIGN KEY (`membership_id`) REFERENCES `club_memberships`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `club_membership_members` ADD CONSTRAINT `club_membership_members_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `club_membership_models` ADD CONSTRAINT `club_membership_models_membership_id_club_memberships_id_fk` FOREIGN KEY (`membership_id`) REFERENCES `club_memberships`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `club_membership_models` ADD CONSTRAINT `club_membership_models_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `club_memberships` ADD CONSTRAINT `club_memberships_payer_member_id_members_id_fk` FOREIGN KEY (`payer_member_id`) REFERENCES `members`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `club_memberships` ADD CONSTRAINT `club_memberships_payer_relation_id_member_relations_id_fk` FOREIGN KEY (`payer_relation_id`) REFERENCES `member_relations`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `club_memberships` ADD CONSTRAINT `club_memberships_limit_override_by_users_id_fk` FOREIGN KEY (`limit_override_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `club_memberships` ADD CONSTRAINT `club_memberships_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `club_membership_members_membership_idx` ON `club_membership_members` (`membership_id`,`valid_to`);--> statement-breakpoint
CREATE INDEX `club_membership_members_member_idx` ON `club_membership_members` (`member_id`,`valid_from`);--> statement-breakpoint
CREATE INDEX `club_membership_models_key_idx` ON `club_membership_models` (`model_key`,`valid_to`);