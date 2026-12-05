CREATE TABLE `member_field_values` (
	`member_id` varchar(36) NOT NULL,
	`field_id` varchar(36) NOT NULL,
	`value` json NOT NULL,
	CONSTRAINT `member_field_values_member_id_field_id_pk` PRIMARY KEY(`member_id`,`field_id`)
);
--> statement-breakpoint
ALTER TABLE `field_definitions` DROP INDEX `field_definitions_name_idx`;--> statement-breakpoint
ALTER TABLE `field_definitions` ADD `entity` int NOT NULL;--> statement-breakpoint
ALTER TABLE `field_definitions` ADD `name_key` varchar(255) GENERATED ALWAYS AS (lower(`field_definitions`.`name`)) VIRTUAL;--> statement-breakpoint
ALTER TABLE `field_definitions` ADD `purpose` varchar(500);--> statement-breakpoint
ALTER TABLE `field_definitions` ADD CONSTRAINT `field_definitions_entity_name_idx` UNIQUE(`entity`,`name_key`);--> statement-breakpoint
ALTER TABLE `member_field_values` ADD CONSTRAINT `member_field_values_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `member_field_values` ADD CONSTRAINT `member_field_values_field_id_field_definitions_id_fk` FOREIGN KEY (`field_id`) REFERENCES `field_definitions`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `member_field_values_field_idx` ON `member_field_values` (`field_id`);