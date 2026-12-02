CREATE TABLE `member_field_definitions` (
	`id` varchar(36) NOT NULL,
	`name` varchar(100) NOT NULL,
	`type` enum('text','number','date','select','multiselect','link','boolean') NOT NULL,
	`required` boolean NOT NULL DEFAULT false,
	`purpose` varchar(500) NOT NULL,
	`position` int NOT NULL,
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `member_field_definitions_id` PRIMARY KEY(`id`),
	CONSTRAINT `member_field_definitions_name_idx` UNIQUE((lower(`name`)))
);
--> statement-breakpoint
CREATE TABLE `member_field_options` (
	`id` varchar(36) NOT NULL,
	`field_id` varchar(36) NOT NULL,
	`label` varchar(100) NOT NULL,
	`position` int NOT NULL,
	CONSTRAINT `member_field_options_id` PRIMARY KEY(`id`),
	CONSTRAINT `member_field_options_label_idx` UNIQUE(`field_id`,(lower(`label`)))
);
--> statement-breakpoint
CREATE TABLE `member_field_values` (
	`member_id` varchar(36) NOT NULL,
	`field_id` varchar(36) NOT NULL,
	`value` json NOT NULL,
	CONSTRAINT `member_field_values_member_id_field_id_pk` PRIMARY KEY(`member_id`,`field_id`)
);
--> statement-breakpoint
ALTER TABLE `member_field_options` ADD CONSTRAINT `member_field_options_field_id_member_field_definitions_id_fk` FOREIGN KEY (`field_id`) REFERENCES `member_field_definitions`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `member_field_values` ADD CONSTRAINT `member_field_values_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `member_field_values` ADD CONSTRAINT `member_field_values_field_id_member_field_definitions_id_fk` FOREIGN KEY (`field_id`) REFERENCES `member_field_definitions`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `member_field_values_field_idx` ON `member_field_values` (`field_id`);