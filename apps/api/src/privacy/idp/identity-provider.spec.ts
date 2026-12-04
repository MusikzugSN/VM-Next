import { AuthentikAdmin } from './authentik-admin';
import { IdpRequestError, type FetchLike } from './identity-provider';
import { KeycloakAdmin } from './keycloak-admin';

function recordingFetch(answers: Array<() => Response>) {
  const calls: Array<{ url: string; method: string; auth: string | null; body: unknown }> = [];
  const fetcher: FetchLike = async (url, init) => {
    const headers = new Headers(init?.headers);
    calls.push({ url, method: init?.method ?? 'GET', auth: headers.get('authorization'), body: init?.body ? JSON.parse(String(init.body)) : null });
    const next = answers.shift();
    if (!next) throw new Error(`unexpected call ${url}`);
    return next();
  };
  return { calls, fetcher };
}

const user = { username: 'anna.daten', firstName: 'Anna', lastName: 'Daten', email: 'anna@example.org' };

describe('identity server admins (V-28)', () => {
  it('derives the admin bases from the issuer', () => {
    expect(KeycloakAdmin.adminBaseFor('https://sso.example.org/realms/verein/')).toBe('https://sso.example.org/admin/realms/verein');
    expect(AuthentikAdmin.apiBaseFor('https://auth.example.org/application/o/vm-web/')).toBe('https://auth.example.org/api/v3');
  });

  it('creates a Keycloak user with the caller token and sends the invite mail', async () => {
    const { calls, fetcher } = recordingFetch([
      () => new Response(null, { status: 201, headers: { location: 'https://sso.example.org/admin/realms/verein/users/abc-123' } }),
      () => new Response(null, { status: 204 }),
    ]);
    const created = await new KeycloakAdmin('https://sso.example.org/admin/realms/verein', fetcher).createUser('tok', user, 'email');
    expect(created).toEqual({ subject: 'abc-123', inviteLink: null, inviteSent: true });
    expect(calls.map((c) => [c.method, c.url, c.auth])).toEqual([
      ['POST', 'https://sso.example.org/admin/realms/verein/users', 'Bearer tok'],
      ['PUT', 'https://sso.example.org/admin/realms/verein/users/abc-123/execute-actions-email?lifespan=259200', 'Bearer tok'],
    ]);
    expect(calls[1].body).toEqual(['UPDATE_PASSWORD', 'VERIFY_EMAIL']);
  });

  it('skips the Keycloak invite mail without an address', async () => {
    const { calls, fetcher } = recordingFetch([() => new Response(null, { status: 201, headers: { location: '/users/x' } })]);
    await new KeycloakAdmin('https://sso.example.org/admin/realms/verein', fetcher).createUser('tok', { ...user, email: null }, 'email');
    expect(calls).toHaveLength(1);
  });

  it('looks the Keycloak user up by name when the answer has no location', async () => {
    const { calls, fetcher } = recordingFetch([
      () => new Response(null, { status: 201 }),
      () => Response.json([{ id: 'abc-123', username: 'anna.daten' }]),
      () => new Response(null, { status: 204 }),
    ]);
    const created = await new KeycloakAdmin('https://sso.example.org/admin/realms/verein', fetcher).createUser('tok', user, 'email');
    expect(created.subject).toBe('abc-123');
    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ['POST', 'https://sso.example.org/admin/realms/verein/users'],
      ['GET', 'https://sso.example.org/admin/realms/verein/users?exact=true&username=anna.daten'],
      ['PUT', 'https://sso.example.org/admin/realms/verein/users/abc-123/execute-actions-email?lifespan=259200'],
    ]);
  });

  it('fails when Keycloak gives neither a location nor a user to find', async () => {
    const { calls, fetcher } = recordingFetch([() => new Response(null, { status: 201 }), () => Response.json([])]);
    const error = await new KeycloakAdmin('https://sso.example.org/admin/realms/verein', fetcher).createUser('tok', user, 'email').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(IdpRequestError);
    expect((error as IdpRequestError).status).toBe(502);
    expect(calls).toHaveLength(2);
  });

  it('keeps the created Keycloak user when the invite mail fails', async () => {
    const { fetcher } = recordingFetch([() => new Response(null, { status: 201, headers: { location: '/users/abc-123' } }), () => new Response('{}', { status: 500 })]);
    const created = await new KeycloakAdmin('https://sso.example.org/admin/realms/verein', fetcher).createUser('tok', user, 'email');
    expect(created).toEqual({ subject: 'abc-123', inviteLink: null, inviteSent: false });
  });

  it('creates an Authentik user and returns its recovery link', async () => {
    const { calls, fetcher } = recordingFetch([
      () => Response.json({ pk: 42 }, { status: 201 }),
      () => Response.json({ link: 'https://auth.example.org/recovery/xyz' }),
    ]);
    const created = await new AuthentikAdmin('https://auth.example.org/api/v3', fetcher).createUser('tok', user);
    expect(created).toEqual({ subject: null, inviteLink: 'https://auth.example.org/recovery/xyz', inviteSent: true });
    expect(calls[0].body).toMatchObject({ username: 'anna.daten', name: 'Anna Daten', email: 'anna@example.org' });
    expect(calls[1].url).toBe('https://auth.example.org/api/v3/core/users/42/recovery/');
  });

  it('reports a refused request with its status', async () => {
    const { fetcher } = recordingFetch([() => new Response('{}', { status: 403 })]);
    const error = await new KeycloakAdmin('https://sso.example.org/admin/realms/verein', fetcher).createUser('tok', user, 'email').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(IdpRequestError);
    expect((error as IdpRequestError).status).toBe(403);
  });
});
