import { Body, Controller, Get, Headers, HttpException, Param, Post } from '@nestjs/common';
import { CareerService } from './career.service';

@Controller('api/v1/career')
export class CareerController {
  constructor(private readonly careerService: CareerService) {}

  @Get('profile')
  getProfile(@Headers('x-user-id') userId?: string) {
    return this.careerService.getProfile(userId);
  }

  @Post('missions/:missionId/validate')
  validateMission(
    @Param('missionId') missionId: string,
    @Headers('x-user-id') headerUserId?: string,
    @Body() body?: { userId?: string },
  ) {
    const mission = this.careerService.assertMissionUnlocked(body?.userId || headerUserId, missionId);
    return { ok: true, mission };
  }

  @Post('rewards/redeem')
  redeemRewards(
    @Headers('x-user-id') headerUserId?: string,
    @Body() body?: { userId?: string; points?: number },
  ) {
    return this.careerService.redeemPointsForDiscount(body?.userId || headerUserId, Number(body?.points ?? 0));
  }

  @Post('subscription/validate')
  validateSubscription(@Headers('x-user-id') headerUserId?: string, @Body() body?: { userId?: string }) {
    return this.careerService.validateSimulatorAccess(body?.userId || headerUserId);
  }

  @Post('subscription/checkout')
  checkoutSubscription(
    @Headers('x-user-id') headerUserId?: string,
    @Body() body?: { userId?: string; paymentMethod?: string },
  ) {
    return this.careerService.checkoutPremiumSubscription(body?.userId || headerUserId, body?.paymentMethod);
  }

  @Post('subscription/mode')
  setSubscriptionMode(
    @Headers('x-user-id') headerUserId?: string,
    @Body() body?: { userId?: string; status?: 'FREE' | 'TRIAL_ACCESS' | 'PREMIUM_ACTIVE' },
  ) {
    return this.careerService.setSubscriptionTierForTesting(
      body?.userId || headerUserId,
      body?.status ?? 'TRIAL_ACCESS',
    );
  }

  private readonly seenExternalEvents = new Set<string>();

  /** Integration contract for independent games (e.g. Flight Simulator): credits points/XP to the shared player profile. Idempotent per eventId. */
  @Post('external-rewards')
  externalRewards(
    @Headers('x-integration-key') key?: string,
    @Body() body?: { eventId?: string; userId?: string; source?: string; label?: string; points?: number; xp?: number },
  ) {
    const expected = process.env.PLAYZONE_INTEGRATION_KEY;
    if (!expected) throw new HttpException('External rewards integration is disabled (PLAYZONE_INTEGRATION_KEY not set).', 503);
    if (key !== expected) throw new HttpException('Invalid integration key.', 403);
    if (!body?.eventId || !body.userId) throw new HttpException('eventId and userId are required.', 400);
    const id = `${body.source ?? 'external'}:${body.eventId}`;
    if (this.seenExternalEvents.has(id)) return { ok: true, duplicate: true };
    this.seenExternalEvents.add(id);
    this.careerService.awardExternalPoints(body.userId, body.label ?? `${body.source ?? 'External'} reward`, Math.max(0, Math.min(5000, Number(body.points) || 0)), Math.max(0, Math.min(5000, Number(body.xp) || 0)));
    return { ok: true, duplicate: false };
  }
}
