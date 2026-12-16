import { Body, Controller, Delete, Get, Headers, Inject, Param, Post, Put } from '@nestjs/common';
import { FlightService } from './flight.service';
import { AIRCRAFT, AIRLINES, MISSIONS, LEVELS } from '@s28a/flight-contracts';
import { AUTH_ADAPTER, type AuthAdapter } from '../integration/auth';

/** /api/v1/flight — progression, sessions & server-side scoring. Static catalogues (aircraft, missions) come from the same shared data module. */
@Controller('api/v1/flight')
export class FlightController {
  constructor(private readonly flight: FlightService, @Inject(AUTH_ADAPTER) private readonly auth: AuthAdapter) {}
  private uid(h: Record<string, string | string[] | undefined>) { return this.auth.resolveUserId(h); }

  @Get('catalog')
  catalog() { return { aircraft: AIRCRAFT, airlines: AIRLINES.map(({ flightNo: _f, ...a }) => a), missions: MISSIONS, levels: LEVELS }; }

  @Get('progress')
  async progress(@Headers() h: Record<string, string>) { return this.flight.getProgress(await this.uid(h)); }

  @Get('history')
  async history(@Headers() h: Record<string, string>) { return { items: this.flight.getProgress(await this.uid(h)).history }; }

  @Post('sessions')
  async start(@Headers() h: Record<string, string>, @Body() body: { sessionId?: string; aircraftId: string; missionId?: string | null; from: string; to: string; plan?: unknown }) { return this.flight.startSession(await this.uid(h), body); }

  @Put('sessions/:id/checkpoint')
  async checkpoint(@Headers() h: Record<string, string>, @Param('id') id: string, @Body() body: { snapshot: unknown }) { return this.flight.saveCheckpoint(await this.uid(h), id, body?.snapshot); }

  @Delete('sessions/:id')
  async abandon(@Headers() h: Record<string, string>, @Param('id') id: string) { return this.flight.abandon(await this.uid(h), id); }

  @Post('sessions/:id/complete')
  async complete(@Headers() h: Record<string, string>, @Param('id') id: string, @Body() body: { missionId?: string | null; aircraftId: string; from: string; to: string; metrics: never }) { return this.flight.complete(await this.uid(h), id, body); }
}
