CREATE TABLE `accounting_claim_items` (
	`id` varchar(36) NOT NULL,
	`claim_id` varchar(36) NOT NULL,
	`position` int NOT NULL,
	`text` varchar(150) NOT NULL,
	`spent_on` date NOT NULL,
	`amount_cents` bigint NOT NULL,
	`km` int,
	`rate_cents` int,
	`receipt_id` varchar(36),
	CONSTRAINT `accounting_claim_items_id` PRIMARY KEY(`id`),
	CONSTRAINT `accounting_claim_items_position_idx` UNIQUE(`claim_id`,`position`),
	CONSTRAINT `accounting_claim_items_receipt_idx` UNIQUE(`receipt_id`),
	CONSTRAINT `accounting_claim_items_proof_check` CHECK((`accounting_claim_items`.`receipt_id` is null) = (`accounting_claim_items`.`km` is not null and `accounting_claim_items`.`rate_cents` is not null))
);
--> statement-breakpoint
CREATE TABLE `accounting_claims` (
	`id` varchar(36) NOT NULL,
	`title` varchar(200) NOT NULL,
	`ensemble_id` varchar(36) NOT NULL,
	`project_id` varchar(36),
	`amount_cents` bigint NOT NULL,
	`iban` varchar(34),
	`waived` boolean NOT NULL,
	`status` varchar(10) NOT NULL DEFAULT 'submitted',
	`submitted_by` varchar(36),
	`submitted_by_name` varchar(255) NOT NULL,
	`submitted_at` timestamp(6) NOT NULL DEFAULT (now()),
	`decided_by_name` varchar(255),
	`decided_at` timestamp(6),
	`reject_reason` varchar(500),
	`entry_id` varchar(36),
	`statement_receipt_id` varchar(36),
	CONSTRAINT `accounting_claims_id` PRIMARY KEY(`id`),
	CONSTRAINT `accounting_claims_entry_idx` UNIQUE(`entry_id`),
	CONSTRAINT `accounting_claims_statement_idx` UNIQUE(`statement_receipt_id`),
	CONSTRAINT `accounting_claims_approved_check` CHECK((`accounting_claims`.`status` = 'approved') = (`accounting_claims`.`entry_id` is not null and `accounting_claims`.`statement_receipt_id` is not null)),
	CONSTRAINT `accounting_claims_rejected_check` CHECK((`accounting_claims`.`status` = 'rejected') = (`accounting_claims`.`reject_reason` is not null))
);
--> statement-breakpoint
ALTER TABLE `accounting_settings` ADD `mileage_rate_cents` int DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE `accounting_claim_items` ADD CONSTRAINT `accounting_claim_items_claim_id_accounting_claims_id_fk` FOREIGN KEY (`claim_id`) REFERENCES `accounting_claims`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_claim_items` ADD CONSTRAINT `accounting_claim_items_receipt_fk` FOREIGN KEY (`receipt_id`) REFERENCES `accounting_receipts`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_claims` ADD CONSTRAINT `accounting_claims_ensemble_id_ensembles_id_fk` FOREIGN KEY (`ensemble_id`) REFERENCES `ensembles`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_claims` ADD CONSTRAINT `accounting_claims_project_id_accounting_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `accounting_projects`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_claims` ADD CONSTRAINT `accounting_claims_submitted_by_users_id_fk` FOREIGN KEY (`submitted_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_claims` ADD CONSTRAINT `accounting_claims_entry_fk` FOREIGN KEY (`entry_id`) REFERENCES `accounting_entries`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_claims` ADD CONSTRAINT `accounting_claims_statement_fk` FOREIGN KEY (`statement_receipt_id`) REFERENCES `accounting_receipts`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `accounting_claims_status_idx` ON `accounting_claims` (`status`,`ensemble_id`);