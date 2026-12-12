import * as oidc from 'openid-client';
import type { AppConfig } from '../config/app-config.service';
import { OpenIdClient } from './oidc.client';

const AFTER = 'https://vm.test/login?loggedOut=1';

function client(discover: () => Promise<oidc.Configuration>): OpenIdClient {
  const instance = new OpenIdClient({ get: () => '' } as unknown as AppConfig);
  (instance as unknown as { discover: typeof discover }).discover = discover;
  return instance;
}

const configuration = (metadata: Partial<oidc.ServerMetadata>) => new oidc.Configuration({ issuer: 'https://idp.test', ...metadata }, 'vm-web');

describe('OpenIdClient.endSessionUrl (A-6)', () => {
  const supported = async () => configuration({ end_session_endpoint: 'https://idp.test/logout' });

  it('builds the logout address with hint, client and return address', async () => {
    const url = new URL((await client(supported).endSessionUrl('token', AFTER)) as string);
    expect(`${url.origin}${url.pathname}`).toBe('https://idp.test/logout');
    expect(Object.fromEntries(url.searchParams)).toEqual({ client_id: 'vm-web', id_token_hint: 'token', post_logout_redirect_uri: AFTER });
  });

  it('leaves out an unknown ID token', async () => {
    const url = new URL((await client(supported).endSessionUrl(null, AFTER)) as string);
    expect(url.searchParams.has('id_token_hint')).toBe(false);
  });

  it('answers null without logout endpoint or reachable identity server', async () => {
    expect(await client(async () => configuration({})).endSessionUrl('token', AFTER)).toBeNull();
    expect(await client(() => Promise.reject(new Error('offline'))).endSessionUrl('token', AFTER)).toBeNull();
  });
});
