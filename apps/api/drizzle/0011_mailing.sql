CREATE TABLE `mail_send_recipients` (
	`id` varchar(36) NOT NULL,
	`send_id` varchar(36) NOT NULL,
	`email` varchar(255) NOT NULL,
	`member_ids` json NOT NULL,
	`vars` json NOT NULL,
	`token_hash` char(64),
	`pending_token` varchar(64),
	`state` varchar(16) NOT NULL DEFAULT 'pending',
	`attempts` int NOT NULL DEFAULT 0,
	`claimed_at` timestamp(6),
	`sent_at` timestamp(6),
	`unsubscribed_at` timestamp(6),
	CONSTRAINT `mail_send_recipients_id` PRIMARY KEY(`id`),
	CONSTRAINT `mail_send_recipients_token_idx` UNIQUE(`token_hash`),
	CONSTRAINT `mail_send_recipients_state_check` CHECK(`mail_send_recipients`.`state` in ('pending', 'sending', 'sent', 'failed'))
);
--> statement-breakpoint
CREATE TABLE `mail_sends` (
	`id` varchar(36) NOT NULL,
	`user_id` varchar(36),
	`user_name` varchar(255) NOT NULL,
	`list_name` varchar(100),
	`subject` varchar(200) NOT NULL,
	`body` text NOT NULL,
	`necessary` boolean NOT NULL,
	`recipients` int NOT NULL,
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `mail_sends_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `mail_templates` (
	`id` varchar(36) NOT NULL,
	`name` varchar(100) NOT NULL,
	`subject` varchar(200) NOT NULL,
	`body` text NOT NULL,
	`necessary` boolean NOT NULL DEFAULT false,
	`updated_by` varchar(36),
	`updated_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `mail_templates_id` PRIMARY KEY(`id`),
	CONSTRAINT `mail_templates_name_idx` UNIQUE(`name`)
);
--> statement-breakpoint
CREATE TABLE `recipient_lists` (
	`id` varchar(36) NOT NULL,
	`name` varchar(100) NOT NULL,
	`filter` json NOT NULL,
	`updated_by` varchar(36),
	`updated_by_name` varchar(255),
	`updated_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `recipient_lists_id` PRIMARY KEY(`id`),
	CONSTRAINT `recipient_lists_name_idx` UNIQUE(`name`)
);
--> statement-breakpoint
ALTER TABLE `mail_send_recipients` ADD CONSTRAINT `mail_send_recipients_send_id_mail_sends_id_fk` FOREIGN KEY (`send_id`) REFERENCES `mail_sends`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `mail_sends` ADD CONSTRAINT `mail_sends_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `mail_templates` ADD CONSTRAINT `mail_templates_updated_by_users_id_fk` FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recipient_lists` ADD CONSTRAINT `recipient_lists_updated_by_users_id_fk` FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `mail_send_recipients_send_idx` ON `mail_send_recipients` (`send_id`,`state`);--> statement-breakpoint
CREATE INDEX `mail_send_recipients_state_idx` ON `mail_send_recipients` (`state`);--> statement-breakpoint
CREATE INDEX `mail_sends_created_idx` ON `mail_sends` (`created_at`);