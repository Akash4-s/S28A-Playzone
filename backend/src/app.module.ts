import { Module } from '@nestjs/common';
import { AdminController } from './admin/admin.controller';
import { AdminService } from './admin/admin.service';
import { AssetsController } from './assets/assets.controller';
import { AssetsService } from './assets/assets.service';
import { CareerController } from './career/career.controller';
import { CareerService } from './career/career.service';
import { IndiaController } from './india/india.controller';
import { IndiaService } from './india/india.service';
import { RoutesController } from './routes/routes.controller';
import { RoutesService } from './routes/routes.service';
import { SessionsController } from './sessions/sessions.controller';
import { SessionsService } from './sessions/sessions.service';
import { CacheService } from './storage/cache.service';
import { DataStoreService } from './storage/data-store.service';
import { TrainsController } from './trains/trains.controller';
import { TrainsService } from './trains/trains.service';

@Module({
  controllers: [
    TrainsController,
    RoutesController,
    AssetsController,
    SessionsController,
    AdminController,
    IndiaController,
    CareerController,
  ],
  providers: [
    DataStoreService,
    CacheService,
    TrainsService,
    RoutesService,
    AssetsService,
    SessionsService,
    AdminService,
    IndiaService,
    CareerService,
  ],
})
export class AppModule {}
