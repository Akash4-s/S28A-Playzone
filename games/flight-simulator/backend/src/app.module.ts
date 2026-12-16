import { Module } from '@nestjs/common';
import { FlightController } from './flight/flight.controller';
import { FlightService } from './flight/flight.service';
import { HealthController } from './health.controller';
import { AUTH_ADAPTER, createAuthAdapter } from './integration/auth';
import { REWARDS_GATEWAY, createRewardsGateway } from './integration/rewards';

@Module({
  controllers: [HealthController, FlightController],
  providers: [FlightService, { provide: AUTH_ADAPTER, useFactory: createAuthAdapter }, { provide: REWARDS_GATEWAY, useFactory: createRewardsGateway }],
})
export class AppModule {}
