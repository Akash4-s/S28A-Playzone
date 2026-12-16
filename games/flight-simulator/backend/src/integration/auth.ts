import { UnauthorizedException } from '@nestjs/common';

/** Resolves the player id of a request. Swap the implementation to connect to the S28A PlayZone platform later. */
export interface AuthAdapter { resolveUserId(headers: Record<string, string | string[] | undefined>): Promise<string> }
export const AUTH_ADAPTER = 'AUTH_ADAPTER';

class DevHeaderAuth implements AuthAdapter {
  async resolveUserId(h: Record<string, string | string[] | undefined>): Promise<string> {
    const v = h['x-user-id'];
    const id = (Array.isArray(v) ? v[0] : v)?.trim() || process.env.FLIGHT_DEV_USER_ID || 'pilot-dev';
    if (!/^[\w.@-]{1,64}$/.test(id)) throw new UnauthorizedException('Invalid user id.');
    return id;
  }
}

/** Future: validate the platform's session/JWT by calling PLATFORM_VERIFY_URL and return its user id. */
class PlatformAuth implements AuthAdapter {
  async resolveUserId(h: Record<string, string | string[] | undefined>): Promise<string> {
    const url = process.env.PLATFORM_VERIFY_URL;
    if (!url) throw new UnauthorizedException('Platform auth is selected but PLATFORM_VERIFY_URL is not configured.');
    const auth = Array.isArray(h.authorization) ? h.authorization[0] : h.authorization;
    if (!auth) throw new UnauthorizedException('Missing Authorization header.');
    const res = await fetch(url, { headers: { authorization: auth } });
    if (!res.ok) throw new UnauthorizedException('Platform rejected the session.');
    const body = (await res.json()) as { userId?: string };
    if (!body.userId) throw new UnauthorizedException('Platform did not return a user id.');
    return body.userId;
  }
}

export const createAuthAdapter = (): AuthAdapter => (process.env.FLIGHT_AUTH_MODE === 'platform' ? new PlatformAuth() : new DevHeaderAuth());
