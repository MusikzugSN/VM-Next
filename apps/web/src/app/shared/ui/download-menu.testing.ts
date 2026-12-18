import type { ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { DownloadMenu, type DownloadOption } from './download-menu';

export function downloadOptions(fixture: ComponentFixture<unknown>): DownloadOption[] {
  return fixture.debugElement.queryAll(By.directive(DownloadMenu)).flatMap((menu) => [...(menu.componentInstance as DownloadMenu).options()]);
}
