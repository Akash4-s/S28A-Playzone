import { Controller, Get, Param, Query } from '@nestjs/common';
import { TrainsService } from './trains.service';

@Controller('api/v1/trains')
export class TrainsController {
  constructor(private readonly trainsService: TrainsService) {}

  @Get()
  search(
    @Query('query') query?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.trainsService.searchTrains(
      query,
      page ? Number(page) : 1,
      limit ? Number(limit) : 20,
    );
  }

  @Get(':trainNumber')
  getOne(@Param('trainNumber') trainNumber: string) {
    return this.trainsService.getTrainDetail(trainNumber);
  }

  @Get(':trainNumber/timetable')
  getTimetable(
    @Param('trainNumber') trainNumber: string,
    @Query('date') date?: string,
  ) {
    return this.trainsService.getEffectiveTimetable(trainNumber, date);
  }

  @Get(':trainNumber/formation')
  getFormation(
    @Param('trainNumber') trainNumber: string,
    @Query('date') date?: string,
  ) {
    return this.trainsService.getEffectiveFormation(trainNumber, date);
  }
}
