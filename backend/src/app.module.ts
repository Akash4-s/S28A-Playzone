import { Module } from '@nestjs/common';
import { AdminController } from './games/train/admin/admin.controller';
import { AdminService } from './games/train/admin/admin.service';
import { AssetsController } from './games/train/assets/assets.controller';
import { AssetsService } from './games/train/assets/assets.service';
import { CareerController } from './games/train/career/career.controller';
import { CareerService } from './games/train/career/career.service';
import { IndiaController } from './games/train/india/india.controller';
import { IndiaService } from './games/train/india/india.service';
import { RoutesController } from './games/train/routes/routes.controller';
import { RoutesService } from './games/train/routes/routes.service';
import { SessionsController } from './games/train/sessions/sessions.controller';
import { SessionsService } from './games/train/sessions/sessions.service';
import { CacheService } from './storage/cache.service';
import { DataStoreService } from './storage/data-store.service';
import { TrainsController } from './games/train/trains/trains.controller';
import { TrainsService } from './games/train/trains/trains.service';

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
