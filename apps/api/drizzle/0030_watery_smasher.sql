CREATE TABLE `accounting_donation_certificates` (
	`id` varchar(36) NOT NULL,
	`claim_id` varchar(36) NOT NULL,
	`entry_id` varchar(36) NOT NULL,
	`receipt_id` varchar(36) NOT NULL,
	`issued_on` date NOT NULL,
	`voided_at` timestamp(6),
	CONSTRAINT `accounting_donation_certificates_id` PRIMARY KEY(`id`),
	CONSTRAINT `accounting_donation_certificates_receipt_idx` UNIQUE(`receipt_id`),
	CONSTRAINT `accounting_donation_certificates_valid_idx` UNIQUE((case when `voided_at` is null then `entry_id` end))
);
--> statement-breakpoint
ALTER TABLE `accounting_claim_items` DROP CONSTRAINT `accounting_claim_items_proof_check`;--> statement-breakpoint
ALTER TABLE `members` ADD `iban` varchar(34);--> statement-breakpoint
ALTER TABLE `accounting_claim_items` ADD `missing_reason` varchar(500);--> statement-breakpoint
ALTER TABLE `accounting_settings` ADD `claim_iban_days` int DEFAULT 90 NOT NULL;--> statement-breakpoint
ALTER TABLE `accounting_settings` ADD `claim_mails` boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `accounting_settings` ADD `donation_settings` json;--> statement-breakpoint
ALTER TABLE `accounting_donation_certificates` ADD CONSTRAINT `accounting_donation_certificates_claim_fk` FOREIGN KEY (`claim_id`) REFERENCES `accounting_claims`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_donation_certificates` ADD CONSTRAINT `accounting_donation_certificates_entry_fk` FOREIGN KEY (`entry_id`) REFERENCES `accounting_entries`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_donation_certificates` ADD CONSTRAINT `accounting_donation_certificates_receipt_fk` FOREIGN KEY (`receipt_id`) REFERENCES `accounting_receipts`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accounting_claim_items` ADD CONSTRAINT `accounting_claim_items_proof_check` CHECK ((`accounting_claim_items`.`receipt_id` is not null) + (`accounting_claim_items`.`km` is not null and `accounting_claim_items`.`rate_cents` is not null) + (`accounting_claim_items`.`missing_reason` is not null) = 1);