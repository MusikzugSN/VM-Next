CREATE TABLE `consent_forms` (
	`id` varchar(36) NOT NULL,
	`code_hash` char(64) NOT NULL,
	`batch_id` varchar(36),
	`member_id` varchar(36) NOT NULL,
	`text_versions` json NOT NULL,
	`issued_on` date NOT NULL,
	`valid_until` date NOT NULL,
	`used_at` timestamp(6),
	`used_via` varchar(16),
	`invalidated_at` timestamp(6),
	`failed_attempts` int NOT NULL DEFAULT 0,
	`token_hash` char(64),
	`token_until` timestamp(6),
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `consent_forms_id` PRIMARY KEY(`id`),
	CONSTRAINT `consent_forms_code_hash_unique` UNIQUE(`code_hash`),
	CONSTRAINT `consent_forms_used_via_check` CHECK(`consent_forms`.`used_via` is null or `consent_forms`.`used_via` in ('paper', 'online'))
);
--> statement-breakpoint
CREATE TABLE `form_batches` (
	`id` varchar(36) NOT NULL,
	`kind` varchar(16) NOT NULL,
	`ensemble_id` varchar(36),
	`ensemble_name` varchar(200),
	`created_by` varchar(36),
	`created_by_name` varchar(255),
	`count` int NOT NULL,
	`pdf_key` varchar(255),
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `form_batches_id` PRIMARY KEY(`id`),
	CONSTRAINT `form_batches_kind_check` CHECK(`form_batches`.`kind` in ('open-consents', 'ensemble', 'members', 'reissue'))
);
--> statement-breakpoint
ALTER TABLE `member_consents` ADD `form_id` varchar(36);--> statement-breakpoint
ALTER TABLE `consent_forms` ADD CONSTRAINT `consent_forms_batch_id_form_batches_id_fk` FOREIGN KEY (`batch_id`) REFERENCES `form_batches`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `consent_forms` ADD CONSTRAINT `consent_forms_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `form_batches` ADD CONSTRAINT `form_batches_ensemble_id_ensembles_id_fk` FOREIGN KEY (`ensemble_id`) REFERENCES `ensembles`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `form_batches` ADD CONSTRAINT `form_batches_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `consent_forms_member_idx` ON `consent_forms` (`member_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `consent_forms_batch_idx` ON `consent_forms` (`batch_id`);--> statement-breakpoint
CREATE INDEX `consent_forms_used_idx` ON `consent_forms` (`used_at`);--> statement-breakpoint
CREATE INDEX `form_batches_created_idx` ON `form_batches` (`created_at`);--> statement-breakpoint
ALTER TABLE `member_consents` ADD CONSTRAINT `member_consents_form_id_consent_forms_id_fk` FOREIGN KEY (`form_id`) REFERENCES `consent_forms`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `member_consents_form_idx` ON `member_consents` (`form_id`);