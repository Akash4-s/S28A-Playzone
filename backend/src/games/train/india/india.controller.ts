import { Controller, Get, Query } from '@nestjs/common';
import { DataStoreService } from '../../../storage/data-store.service';
import { IndiaService } from './india.service';

@Controller('api/v1/india')
export class IndiaController {
  constructor(
    private readonly india: IndiaService,
    private readonly store: DataStoreService,
  ) {}

  @Get('stations')
  stations(@Query('query') query?: string, @Query('limit') limit?: string) {
    return { items: this.india.searchStations(query, limit ? Number(limit) : 20) };
  }

  @Get('trains')
  trains(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('query') query?: string,
    @Query('limit') limit?: string,
  ) {
    return this.india.searchTrains({ from, to, q: query, limit: limit ? Number(limit) : undefined });
  }

  @Get('journey')
  journey(@Query('train') train: string, @Query('from') from: string, @Query('to') to: string) {
    const j = this.india.getJourney(train, from, to);
    // attach the vehicle specs the physics engine needs (same shape as /trains/:n/formation)
    const vehicles = j.formation.vehicles.map((v) => ({
      ...v,
      spec:
        this.store.locomotives.find((l) => l.assetId === v.assetId) ??
        this.store.coaches.find((c) => c.assetId === v.assetId) ??
        null,
    }));
    return { ...j, formation: { ...j.formation, vehicles } };
  }
}
