CREATE TABLE `accounting_accounts` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`type` varchar(10) NOT NULL,
	`iban` varchar(34),
	`number_prefix` varchar(10) NOT NULL,
	`ensemble_id` varchar(36) NOT NULL,
	`opening_cents` bigint NOT NULL,
	`opening_on` date NOT NULL,
	`warn_negative` boolean NOT NULL,
	`archived_at` timestamp(6),
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `accounting_accounts_id` PRIMARY KEY(`id`),
	CONSTRAINT `accounting_accounts_name_idx` UNIQUE(`ensemble_id`,(lower(`name`))),
	CONSTRAINT `accounting_accounts_prefix_idx` UNIQUE(`number_prefix`)
);
--> statement-breakpoint
CREATE TABLE `accounting_areas` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`archived` boolean NOT NULL DEFAULT false,
	CONSTRAINT `accounting_areas_id` PRIMARY KEY(`id`),
	CONSTRAINT `accounting_areas_name_idx` UNIQUE((lower(`name`)))
);
--> statement-breakpoint
CREATE TABLE `accounting_audit_balances` (
	`year` int NOT NULL,
	`account_id` varchar(36) NOT NULL,
	`counted_cents` bigint,
	`receipt_id` varchar(36),
	`checked_by_name` varchar(255) NOT NULL,
	CONSTRAINT `accounting_audit_balances_year_account_id_pk` PRIMARY KEY(`year`,`account_id`)
);
--> statement-breakpoint
CREATE TABLE `accounting_audits` (
	`year` int NOT NULL,
	`finished_by_name` varchar(255) NOT NULL,
	`finished_at` timestamp(6) NOT NULL,
	CONSTRAINT `accounting_audits_year` PRIMARY KEY(`year`)
);
--> statement-breakpoint
CREATE TABLE `accounting_categories` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`direction` varchar(10) NOT NULL,
	`sphere` varchar(10) NOT NULL,
	`archived` boolean NOT NULL DEFAULT false,
	CONSTRAINT `accounting_categories_id` PRIMARY KEY(`id`),
	CONSTRAINT `accounting_categories_name_idx` UNIQUE(`direction`,(lower(`name`)))
);
--> statement-breakpoint
CREATE TABLE `accounting_entries` (
	`id` varchar(36) NOT NULL,
	`kind` varchar(10) NOT NULL,
	`status` varchar(10) NOT NULL DEFAULT 'draft',
	`number` varchar(40),
	`number_seq` int,
	`account_id` varchar(36) NOT NULL,
	`counter_account_id` varchar(36),
	`booked_on` date NOT NULL,
	`amount_cents` bigint NOT NULL,
	`text` varchar(200) NOT NULL,
	`contact` varchar(150),
	`reverses_id` varchar(36),
	`created_by` varchar(36),
	`created_by_name` varchar(255) NOT NULL,
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	`posted_by_name` varchar(255),
	`posted_at` timestamp(6),
	`chain_index` int,
	`chain_hash` varchar(64),
	CONSTRAINT `accounting_entries_id` PRIMARY KEY(`id`),
	CONSTRAINT `accounting_entries_number_idx` UNIQUE(`number`),
	CONSTRAINT `accounting_entries_reverses_idx` UNIQUE(`reverses_id`),
	CONSTRAINT `accounting_entries_chain_idx` UNIQUE(`chain_index`),
	CONSTRAINT `accounting_entries_posted_check` CHECK((`accounting_entries`.`status` = 'posted') = (`accounting_entries`.`number` is not null and `accounting_entries`.`number_seq` is not null and `accounting_entries`.`posted_at` is not null and `accounting_entries`.`chain_index` is not null and `accounting_entries`.`chain_hash` is not null)),
	CONSTRAINT `accounting_entries_reversal_check` CHECK((`accounting_entries`.`kind` = 'reversal') = (`accounting_entries`.`reverses_id` is not null))
);
--> statement-breakpoint
CREATE TABLE `accounting_entry_receipts` (
	`entry_id` varchar(36) NOT NULL,
	`receipt_id` varchar(36) NOT NULL,
	`sealed` boolean NOT NULL DEFAULT false,
	CONSTRAINT `accounting_entry_receipts_entry_id_receipt_id_pk` PRIMARY KEY(`entry_id`,`receipt_id`)
);
--> statement-breakpoint
CREATE TABLE `accounting_log` (
	`id` varchar(36) NOT NULL,
	`entry_id` varchar(36) NOT NULL,
	`action` varchar(20) NOT NULL,
	`user_id` varchar(36),
	`user_name` varchar(255) NOT NULL,
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `accounting_log_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `accounting_month_closings` (
	`year` int NOT NULL,
	`month` tinyint NOT NULL,
	`closed_by_name` varchar(255) NOT NULL,
	`closed_at` timestamp(6) NOT NULL,
	CONSTRAINT `accounting_month_closings_year_month_pk` PRIMARY KEY(`year`,`month`)
);
--> statement-breakpoint
CREATE TABLE `accounting_projects` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`ensemble_id` varchar(36),
	`finished` boolean NOT NULL DEFAULT false,
	CONSTRAINT `accounting_projects_id` PRIMARY KEY(`id`),
	CONSTRAINT `accounting_projects_name_idx` UNIQUE((lower(`name`)))
);
--> statement-breakpoint
CREATE TABLE `accounting_question_messages` (
	`id` varchar(36) NOT NULL,
	`question_id` varchar(36) NOT NULL,
	`user_id` varchar(36),
	`user_name` varchar(255) NOT NULL,
	`text` text NOT NULL,
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `accounting_question_messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `accounting_questions` (
	`id` varchar(36) NOT NULL,
	`year` int NOT NULL,
	`entry_id` varchar(36) NOT NULL,
	`resolved_at` timestamp(6),
	CONSTRAINT `accounting_questions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `accounting_receipts` (
	`id` varchar(36) NOT NULL,
	`kind` varchar(10) NOT NULL,
	`file_name` varchar(255) NOT NULL,
	`file_key` varchar(255) NOT NULL,
	`mime` varchar(60) NOT NULL,
	`size_bytes` int NOT NULL,
	`sha256` varchar(64) NOT NULL,
	`format` varchar(15),
	`ensemble_id` varchar(36) NOT NULL,
	`uploaded_by` varchar(36),
	`uploaded_by_name` varchar(255) NOT NULL,
	`issuer` varchar(150),
	`issued_on` date,
	`amount_cents` bigint,
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `accounting_receipts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `accounting_settings` (
	`id` tinyint NOT NULL DEFAULT 1,
	`small_business` boolean NOT NULL DEFAULT true,
	`business_limit_cents` bigint NOT NULL DEFAULT 5000000,
	`business_warn_cents` bigint NOT NULL DEFAULT 4500000,
	`chain_length` int NOT NULL DEFAULT 0,
	`chain_hash` varchar(64) NOT NULL DEFAULT '',
	CONSTRAINT `accounting_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `accounting_settings_single_row_check` CHECK(`accounting_settings`.`id` = 1)
);
--> statement-breakpoint
CREATE TABLE `accounting_splits` (
	`id` varchar(36) NOT NULL,
	`entry_id` varchar(36) NOT NULL,
	`position` int NOT NULL,
	`amount_cents` bigint NOT NULL,
	`category_id` varchar(36),
	`sphere` varchar(10),
	`vat_rate` tinyint NOT NULL DEFAULT 0,
	`area_id` varchar(36),
	`project_id` varchar(36),
	CONSTRAINT `accounting_splits_id` PRIMARY KEY(`id`),
	CONSTRAINT `accounting_splits_position_idx` UNIQUE(`entry_id`,`position`)
);
--> statement-breakpoint
CREATE TABLE `accounting_year_closings` (
	`year` int NOT NULL,
	`closed_by_name` varchar(255) NOT NULL,
	`closed_at` timestamp(6) NOT NULL,
	CONSTRAINT `accounting_year_closings_year` PRIMARY KEY(`year`)
);
--> statement-breakpoint
ALTER TABLE `role_permissions` DROP CONSTRAINT `role_permissions_known_check`;--> statement-breakpoint
ALTER TABLE `accounting_accounts` ADD CONSTRAINT `accounting_accounts_ensemble_id_ensembles_id_fk` FOREIGN KEY (`ensemble_id`) REFERENCES `ensembles`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_audit_balances` ADD CONSTRAINT `accounting_audit_balances_account_fk` FOREIGN KEY (`account_id`) REFERENCES `accounting_accounts`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_audit_balances` ADD CONSTRAINT `accounting_audit_balances_receipt_fk` FOREIGN KEY (`receipt_id`) REFERENCES `accounting_receipts`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_entries` ADD CONSTRAINT `accounting_entries_account_id_accounting_accounts_id_fk` FOREIGN KEY (`account_id`) REFERENCES `accounting_accounts`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_entries` ADD CONSTRAINT `accounting_entries_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_entries` ADD CONSTRAINT `accounting_entries_counter_fk` FOREIGN KEY (`counter_account_id`) REFERENCES `accounting_accounts`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_entries` ADD CONSTRAINT `accounting_entries_reverses_fk` FOREIGN KEY (`reverses_id`) REFERENCES `accounting_entries`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_entry_receipts` ADD CONSTRAINT `accounting_entry_receipts_entry_fk` FOREIGN KEY (`entry_id`) REFERENCES `accounting_entries`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_entry_receipts` ADD CONSTRAINT `accounting_entry_receipts_receipt_fk` FOREIGN KEY (`receipt_id`) REFERENCES `accounting_receipts`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_log` ADD CONSTRAINT `accounting_log_entry_id_accounting_entries_id_fk` FOREIGN KEY (`entry_id`) REFERENCES `accounting_entries`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_log` ADD CONSTRAINT `accounting_log_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_projects` ADD CONSTRAINT `accounting_projects_ensemble_id_ensembles_id_fk` FOREIGN KEY (`ensemble_id`) REFERENCES `ensembles`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_question_messages` ADD CONSTRAINT `accounting_question_messages_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_question_messages` ADD CONSTRAINT `accounting_question_messages_question_fk` FOREIGN KEY (`question_id`) REFERENCES `accounting_questions`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_questions` ADD CONSTRAINT `accounting_questions_entry_id_accounting_entries_id_fk` FOREIGN KEY (`entry_id`) REFERENCES `accounting_entries`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_receipts` ADD CONSTRAINT `accounting_receipts_ensemble_id_ensembles_id_fk` FOREIGN KEY (`ensemble_id`) REFERENCES `ensembles`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_receipts` ADD CONSTRAINT `accounting_receipts_uploaded_by_users_id_fk` FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_splits` ADD CONSTRAINT `accounting_splits_entry_id_accounting_entries_id_fk` FOREIGN KEY (`entry_id`) REFERENCES `accounting_entries`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_splits` ADD CONSTRAINT `accounting_splits_category_id_accounting_categories_id_fk` FOREIGN KEY (`category_id`) REFERENCES `accounting_categories`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_splits` ADD CONSTRAINT `accounting_splits_area_id_accounting_areas_id_fk` FOREIGN KEY (`area_id`) REFERENCES `accounting_areas`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_splits` ADD CONSTRAINT `accounting_splits_project_id_accounting_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `accounting_projects`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `accounting_entries_account_date_idx` ON `accounting_entries` (`account_id`,`booked_on`);--> statement-breakpoint
CREATE INDEX `accounting_entries_date_idx` ON `accounting_entries` (`booked_on`,`id`);--> statement-breakpoint
CREATE INDEX `accounting_log_entry_idx` ON `accounting_log` (`entry_id`,`id`);--> statement-breakpoint
CREATE INDEX `accounting_questions_year_idx` ON `accounting_questions` (`year`);--> statement-breakpoint
CREATE INDEX `accounting_receipts_created_idx` ON `accounting_receipts` (`created_at`,`id`);--> statement-breakpoint
ALTER TABLE `role_permissions` ADD CONSTRAINT `role_permissions_known_check` CHECK (`role_permissions`.`permission` in ('score.view', 'score.create', 'score.edit', 'score.delete', 'voice.view', 'voice.create', 'voice.edit', 'voice.delete', 'tag.view', 'tag.create', 'tag.edit', 'tag.delete', 'folder.view', 'folder.create', 'folder.edit', 'folder.delete', 'event.view', 'event.create', 'event.edit', 'event.delete', 'user.view', 'user.create', 'user.edit', 'user.delete', 'role.view', 'role.create', 'role.edit', 'role.delete', 'ensemble.view', 'ensemble.create', 'ensemble.edit', 'ensemble.delete', 'sheet.upload', 'sheet.approve', 'member.view', 'config.view', 'config.edit', 'member.read', 'member.create', 'member.write', 'member.delete', 'member.criminal-record-read', 'member.criminal-record', 'member.applications', 'member.reports', 'member.settings-read', 'member.settings', 'ensemble.print-setup', 'accounting.view', 'accounting.book', 'accounting.receipts', 'accounting.close', 'accounting.audit', 'accounting.settings'));