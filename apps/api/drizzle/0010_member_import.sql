CREATE TABLE `import_rows` (
	`id` varchar(36) NOT NULL,
	`run_id` varchar(36) NOT NULL,
	`row_number` int NOT NULL,
	`raw` json NOT NULL,
	`edits` json,
	`skipped` int NOT NULL DEFAULT 0,
	`included` int NOT NULL DEFAULT 0,
	`member_id` varchar(36),
	`previous` json,
	CONSTRAINT `import_rows_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `import_runs` (
	`id` varchar(36) NOT NULL,
	`mode` varchar(16) NOT NULL,
	`state` varchar(16) NOT NULL DEFAULT 'uploaded',
	`file_name` varchar(255) NOT NULL,
	`columns` json NOT NULL,
	`mapping` json,
	`families` json,
	`created_by` varchar(36),
	`created_by_name` varchar(255),
	`committed_at` timestamp(6),
	`rollback_until` timestamp(6),
	`rolled_back_at` timestamp(6),
	`created` int NOT NULL DEFAULT 0,
	`updated` int NOT NULL DEFAULT 0,
	`created_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `import_runs_id` PRIMARY KEY(`id`),
	CONSTRAINT `import_runs_mode_check` CHECK(`import_runs`.`mode` in ('create', 'update')),
	CONSTRAINT `import_runs_state_check` CHECK(`import_runs`.`state` in ('uploaded', 'validated', 'committing', 'committed', 'rolled-back'))
);
--> statement-breakpoint
ALTER TABLE `form_batches` DROP CONSTRAINT `form_batches_kind_check`;--> statement-breakpoint
ALTER TABLE `member_settings` ADD `import_rollback_days` int DEFAULT 7 NOT NULL;--> statement-breakpoint
ALTER TABLE `member_settings` ADD `import_mapping` json;--> statement-breakpoint
ALTER TABLE `import_rows` ADD CONSTRAINT `import_rows_run_id_import_runs_id_fk` FOREIGN KEY (`run_id`) REFERENCES `import_runs`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `import_rows` ADD CONSTRAINT `import_rows_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `import_runs` ADD CONSTRAINT `import_runs_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `import_rows_run_idx` ON `import_rows` (`run_id`,`row_number`);--> statement-breakpoint
CREATE INDEX `import_runs_created_idx` ON `import_runs` (`created_at`);--> statement-breakpoint
ALTER TABLE `form_batches` ADD CONSTRAINT `form_batches_kind_check` CHECK (`form_batches`.`kind` in ('open-consents', 'ensemble', 'members', 'reissue', 'import'));