import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

import { AuditLog } from './audit-log';

@Component({
  selector: 'vm-audit-page',
  imports: [TranslocoPipe, AuditLog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './audit-page.html',
})
export class AuditPage {}
