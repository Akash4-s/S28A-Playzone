import { Logger } from '@nestjs/common';

/** Called once per completed flight with the points/XP the server calculated. Standalone = no-op; platform = HTTP forward. */
export interface RewardsGateway { award(e: { eventId: string; userId: string; label: string; points: number; xp: number }): Promise<void> }
export const REWARDS_GATEWAY = 'REWARDS_GATEWAY';

class NoopRewards implements RewardsGateway { async award(): Promise<void> { /* standalone: rewards live in the flight progress only */ } }

class HttpRewards implements RewardsGateway {
  private readonly log = new Logger('PlatformRewards');
  constructor(private readonly baseUrl: string, private readonly key: string) {}
  async award(e: { eventId: string; userId: string; label: string; points: number; xp: number }): Promise<void> {
    try {
      const res = await fetch(`${this.baseUrl.replace(/\/$/, '')}/api/v1/career/external-rewards`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-integration-key': this.key }, body: JSON.stringify({ ...e, source: 'flight-simulator' }) });
      if (!res.ok) this.log.warn(`Platform rejected reward ${e.eventId}: HTTP ${res.status}`);
    } catch (err) { this.log.warn(`Platform unreachable, reward ${e.eventId} not synced: ${(err as Error).message}`); }
  }
}

export const createRewardsGateway = (): RewardsGateway => (process.env.PLATFORM_API_URL && process.env.PLAYZONE_INTEGRATION_KEY ? new HttpRewards(process.env.PLATFORM_API_URL, process.env.PLAYZONE_INTEGRATION_KEY) : new NoopRewards());
