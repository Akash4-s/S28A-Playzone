import { Controller, Get, Query } from '@nestjs/common';
import { AssetsService } from './assets.service';

@Controller('api/v1')
export class AssetsController {
  constructor(private readonly assetsService: AssetsService) {}

  @Get('assets/catalog')
  getCatalog(@Query('routeId') routeId?: string) {
    return this.assetsService.getAssetCatalog(routeId);
  }

  @Get('scenarios')
  getScenarios(@Query('routeId') routeId?: string) {
    return this.assetsService.getScenarios(routeId);
  }
}
