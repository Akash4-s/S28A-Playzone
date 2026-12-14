import { Controller, Get, Param } from '@nestjs/common';
import { RoutesService } from './routes.service';

@Controller('api/v1')
export class RoutesController {
  constructor(private readonly routesService: RoutesService) {}

  @Get('routes/:routeId')
  getRoute(@Param('routeId') routeId: string) {
    return this.routesService.getRoute(routeId);
  }

  @Get('routes/:routeId/graph')
  getRouteGraph(@Param('routeId') routeId: string) {
    return this.routesService.getRouteGraph(routeId);
  }

  @Get('stations/:stationCode')
  getStation(@Param('stationCode') stationCode: string) {
    return this.routesService.getStation(stationCode);
  }
}
