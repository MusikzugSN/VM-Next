import { DOCUMENT } from '@angular/common';
import { Injector } from '@angular/core';
import { of, throwError } from 'rxjs';

import { ApiClient } from '../api/api-client';
import { SessionStore } from './session.store';

describe('SessionStore.logout (A-6)', () => {
  it.each([
    ['follows the address of the identity server', () => of({ redirect: 'https://idp.test/logout' }), 'https://idp.test/logout'],
    ['goes to the login page when the request fails', () => throwError(() => new Error('offline')), '/login?loggedOut=1'],
  ])('%s', async (_, post, target) => {
    const assign = vi.fn();
    const injector = Injector.create({
      providers: [
        { provide: SessionStore },
        { provide: ApiClient, useValue: { post } },
        { provide: DOCUMENT, useValue: { location: { assign } } },
      ],
    });
    await injector.get(SessionStore).logout();
    expect(assign).toHaveBeenCalledExactlyOnceWith(target);
  });
});
