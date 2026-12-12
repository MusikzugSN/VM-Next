import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { BrandingStore } from '../../core/branding/branding.store';
import { LoginPage, loginErrorKey } from './login-page';

describe('loginErrorKey', () => {
  it('maps callback errors, API problem codes and unknown values', () => {
    expect(loginErrorKey(undefined)).toBeNull();
    expect(loginErrorKey('state-mismatch')).toBe('errors.login.state-mismatch');
    expect(loginErrorKey('network-error')).toBe('errors.network-error');
    expect(loginErrorKey('internal-error')).toBe('errors.internal-error');
    expect(loginErrorKey('<script>')).toBe('errors.unknown');
  });
});

describe('LoginPage with automatic redirect (A-2, A-6)', () => {
  const open = (inputs: Record<string, string>) => {
    TestBed.configureTestingModule({ providers: [{ provide: BrandingStore, useValue: { branding: signal({ autoRedirect: true }), clubName: signal('Musikzug') } }] });
    TestBed.overrideComponent(LoginPage, { set: { template: '', templateUrl: undefined, imports: [] } });
    const fixture = TestBed.createComponent(LoginPage);
    const assign = vi.fn();
    Object.defineProperty(fixture.componentInstance, 'document', { value: { location: { assign } } });
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    return assign;
  };

  it('goes straight to the identity server', () => {
    expect(open({})).toHaveBeenCalledExactlyOnceWith('/internal/v1/auth/login');
  });

  it.each<Record<string, string>>([{ loggedOut: '1' }, { error: 'login-failed' }])('stays on the page with %o', (inputs) => {
    expect(open(inputs)).not.toHaveBeenCalled();
  });
});
