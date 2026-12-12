INSERT IGNORE INTO `role_permissions` (`role_id`, `permission`) SELECT `role_id`, 'member.reports' FROM `role_permissions` WHERE `permission` = 'member.mail';--> statement-breakpoint
DELETE FROM `role_permissions` WHERE `permission` = 'member.mail';
