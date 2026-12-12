CREATE TABLE `rules` (
	`id` varchar(36) NOT NULL,
	`kind` varchar(40) NOT NULL,
	`rule_key` varchar(40) NOT NULL,
	`valid_from` date NOT NULL,
	`valid_to` date,
	`data` json NOT NULL,
	`created_by` varchar(36),
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	`updated_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `rules_id` PRIMARY KEY(`id`),
	CONSTRAINT `rules_kind_key_from` UNIQUE(`kind`,`rule_key`,`valid_from`)
);
--> statement-breakpoint
ALTER TABLE `rules` ADD CONSTRAINT `rules_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `rules_kind` ON `rules` (`kind`);