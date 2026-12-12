import { Inject, Injectable } from '@nestjs/common';
import type { IdpInvite, IdpKind } from '@vm-web/shared';
import { AppConfig } from '../../config/app-config.service';
import { AuthentikAdmin } from './authentik-admin';
import type { FetchLike, IdentityProviderAdmin } from './identity-provider';
import { KeycloakAdmin } from './keycloak-admin';

export const IDP_FETCH = Symbol('IdpFetch');

export interface IdpInfo {
  kind: IdpKind;
  managed: boolean;
  invites: IdpInvite[];
  adminUrl: string | null;
  host: string;
}

@Injectable()
export class IdentityProviderService {
  private readonly admin: IdentityProviderAdmin | null;

  constructor(
    @Inject(AppConfig) private readonly config: AppConfig,
    @Inject(IDP_FETCH) fetcher: FetchLike,
  ) {
    const kind = this.config.get('IDP_KIND');
    const issuer = this.config.get('OIDC_ISSUER_URL');
    const override = this.config.get('IDP_ADMIN_URL');
    this.admin =
      kind === 'keycloak'
        ? new KeycloakAdmin(override ?? KeycloakAdmin.adminBaseFor(issuer), fetcher)
        : kind === 'authentik'
          ? new AuthentikAdmin(override ?? AuthentikAdmin.apiBaseFor(issuer), fetcher)
          : null;
  }

  info(): IdpInfo {
    return {
      kind: this.config.get('IDP_KIND'),
      managed: this.admin !== null,
      invites: [...(this.admin?.invites ?? [])],
      adminUrl: this.admin ? null : (this.config.get('IDP_ADMIN_URL') ?? null),
      host: new URL(this.config.get('OIDC_ISSUER_URL')).host,
    };
  }

  managedAdmin(): IdentityProviderAdmin | null {
    return this.admin;
  }
}
