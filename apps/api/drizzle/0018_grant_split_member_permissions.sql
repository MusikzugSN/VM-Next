INSERT IGNORE INTO `role_permissions` (`role_id`, `permission`) SELECT `role_id`, 'member.create' FROM `role_permissions` WHERE `permission` IN ('member.write', 'member.delete');--> statement-breakpoint
INSERT IGNORE INTO `role_permissions` (`role_id`, `permission`) SELECT `role_id`, 'member.criminal-record-read' FROM `role_permissions` WHERE `permission` = 'member.criminal-record';--> statement-breakpoint
INSERT IGNORE INTO `role_permissions` (`role_id`, `permission`) SELECT `role_id`, 'member.settings-read' FROM `role_permissions` WHERE `permission` = 'member.settings';
