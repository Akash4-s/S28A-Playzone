import { Body, Controller, Get, Headers, Param, Post } from '@nestjs/common';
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
}
