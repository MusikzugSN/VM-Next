CREATE TABLE `member_ensembles` (
	`id` varchar(36) NOT NULL,
	`member_id` varchar(36) NOT NULL,
	`ensemble_id` varchar(36) NOT NULL,
	`valid_from` date NOT NULL,
	`valid_to` date,
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `member_ensembles_id` PRIMARY KEY(`id`),
	CONSTRAINT `member_ensembles_range_check` CHECK(`member_ensembles`.`valid_to` is null or `member_ensembles`.`valid_to` >= `member_ensembles`.`valid_from`)
);
--> statement-breakpoint
CREATE TABLE `members` (
	`id` varchar(36) NOT NULL,
	`member_number` varchar(32) NOT NULL,
	`first_name` varchar(100) NOT NULL,
	`last_name` varchar(100) NOT NULL,
	`birth_date` date,
	`gender` varchar(16),
	`email` varchar(255),
	`phone` varchar(64),
	`street` varchar(255),
	`postal_code` varchar(16),
	`city` varchar(100),
	`entry_date` date,
	`origin` varchar(64) NOT NULL DEFAULT 'manual',
	`account_user_id` varchar(36),
	`archived_at` timestamp(6),
	`reduced_at` timestamp(6),
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	`updated_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `members_id` PRIMARY KEY(`id`),
	CONSTRAINT `members_member_number_unique` UNIQUE(`member_number`),
	CONSTRAINT `members_account_user_id_unique` UNIQUE(`account_user_id`),
	CONSTRAINT `members_gender_check` CHECK(`members`.`gender` is null or `members`.`gender` in ('female', 'male', 'diverse')),
	CONSTRAINT `members_origin_check` CHECK(`members`.`origin` in ('manual', 'application') or `members`.`origin` like 'import:%')
);
--> statement-breakpoint
CREATE TABLE `statute_versions` (
	`id` varchar(36) NOT NULL,
	`valid_from` date NOT NULL,
	`note` varchar(200),
	`content` json NOT NULL,
	`created_by` varchar(36),
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	`updated_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `statute_versions_id` PRIMARY KEY(`id`),
	CONSTRAINT `statute_versions_valid_from_unique` UNIQUE(`valid_from`)
);
--> statement-breakpoint
CREATE TABLE `consent_text_versions` (
	`id` varchar(36) NOT NULL,
	`consent_type_id` varchar(36) NOT NULL,
	`valid_from` date NOT NULL,
	`text` text NOT NULL,
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `consent_text_versions_id` PRIMARY KEY(`id`),
	CONSTRAINT `consent_text_versions_type_date_idx` UNIQUE(`consent_type_id`,`valid_from`)
);
--> statement-breakpoint
CREATE TABLE `consent_types` (
	`id` varchar(36) NOT NULL,
	`name` varchar(100) NOT NULL,
	`effects` json NOT NULL,
	`position` int NOT NULL,
	`archived_at` timestamp(6),
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	`updated_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `consent_types_id` PRIMARY KEY(`id`),
	CONSTRAINT `consent_types_name_idx` UNIQUE((lower(`name`)))
);
--> statement-breakpoint
CREATE TABLE `member_consents` (
	`id` varchar(36) NOT NULL,
	`member_id` varchar(36) NOT NULL,
	`consent_type_id` varchar(36) NOT NULL,
	`text_version_id` varchar(36) NOT NULL,
	`decision` varchar(16) NOT NULL,
	`form` varchar(16) NOT NULL,
	`decided_on` date NOT NULL,
	`granted_by_name` varchar(200),
	`recorded_by` varchar(36),
	`recorded_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `member_consents_id` PRIMARY KEY(`id`),
	CONSTRAINT `member_consents_decision_check` CHECK(`member_consents`.`decision` in ('granted', 'revoked')),
	CONSTRAINT `member_consents_form_check` CHECK(`member_consents`.`form` in ('online', 'paper', 'form-code', 'import'))
);
--> statement-breakpoint
CREATE TABLE `audit_entries` (
	`id` varchar(36) NOT NULL,
	`kind` varchar(16) NOT NULL,
	`user_id` varchar(36),
	`user_name` varchar(255) NOT NULL,
	`member_id` varchar(36),
	`block` varchar(64) NOT NULL,
	`field` varchar(128),
	`old_value` text,
	`new_value` text,
	`at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `audit_entries_id` PRIMARY KEY(`id`),
	CONSTRAINT `audit_entries_kind_check` CHECK(`audit_entries`.`kind` in ('read', 'change', 'export', 'mail'))
);
--> statement-breakpoint
ALTER TABLE `role_permissions` DROP CONSTRAINT `role_permissions_known_check`;--> statement-breakpoint
ALTER TABLE `member_ensembles` ADD CONSTRAINT `member_ensembles_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `member_ensembles` ADD CONSTRAINT `member_ensembles_ensemble_id_ensembles_id_fk` FOREIGN KEY (`ensemble_id`) REFERENCES `ensembles`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `members` ADD CONSTRAINT `members_account_user_id_users_id_fk` FOREIGN KEY (`account_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `statute_versions` ADD CONSTRAINT `statute_versions_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `consent_text_versions` ADD CONSTRAINT `consent_text_versions_consent_type_id_consent_types_id_fk` FOREIGN KEY (`consent_type_id`) REFERENCES `consent_types`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `member_consents` ADD CONSTRAINT `member_consents_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `member_consents` ADD CONSTRAINT `member_consents_consent_type_id_consent_types_id_fk` FOREIGN KEY (`consent_type_id`) REFERENCES `consent_types`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `member_consents` ADD CONSTRAINT `member_consents_text_version_id_consent_text_versions_id_fk` FOREIGN KEY (`text_version_id`) REFERENCES `consent_text_versions`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `member_consents` ADD CONSTRAINT `member_consents_recorded_by_users_id_fk` FOREIGN KEY (`recorded_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `audit_entries` ADD CONSTRAINT `audit_entries_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `member_ensembles_member_idx` ON `member_ensembles` (`member_id`,`valid_to`);--> statement-breakpoint
CREATE INDEX `member_ensembles_ensemble_idx` ON `member_ensembles` (`ensemble_id`,`valid_to`);--> statement-breakpoint
CREATE INDEX `members_name_idx` ON `members` ((lower(`last_name`)),(lower(`first_name`)));--> statement-breakpoint
CREATE INDEX `member_consents_member_type_idx` ON `member_consents` (`member_id`,`consent_type_id`,`recorded_at`);--> statement-breakpoint
CREATE INDEX `audit_entries_member_idx` ON `audit_entries` (`member_id`,`at`);--> statement-breakpoint
CREATE INDEX `audit_entries_at_idx` ON `audit_entries` (`at`);--> statement-breakpoint
ALTER TABLE `role_permissions` ADD CONSTRAINT `role_permissions_known_check` CHECK (`role_permissions`.`permission` in ('score.view', 'score.create', 'score.edit', 'score.delete', 'voice.view', 'voice.create', 'voice.edit', 'voice.delete', 'tag.view', 'tag.create', 'tag.edit', 'tag.delete', 'folder.view', 'folder.create', 'folder.edit', 'folder.delete', 'event.view', 'event.create', 'event.edit', 'event.delete', 'user.view', 'user.create', 'user.edit', 'user.delete', 'role.view', 'role.create', 'role.edit', 'role.delete', 'ensemble.view', 'ensemble.create', 'ensemble.edit', 'ensemble.delete', 'sheet.upload', 'sheet.approve', 'member.view', 'config.view', 'config.edit', 'member.read', 'member.write', 'member.delete', 'member.criminal-record', 'member.applications', 'member.reports', 'member.mail', 'member.settings'));