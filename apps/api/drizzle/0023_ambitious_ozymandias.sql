ALTER TABLE `form_batches` ADD `import_run_id` varchar(36);--> statement-breakpoint
ALTER TABLE `import_runs` ADD `guardians` json;--> statement-breakpoint
ALTER TABLE `import_runs` ADD `defaults` json;--> statement-breakpoint
ALTER TABLE `form_batches` ADD CONSTRAINT `form_batches_import_run_id_import_runs_id_fk` FOREIGN KEY (`import_run_id`) REFERENCES `import_runs`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `form_batches_import_run_idx` ON `form_batches` (`import_run_id`);