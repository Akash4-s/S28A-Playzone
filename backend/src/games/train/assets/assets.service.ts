import { Injectable } from '@nestjs/common';
import { DataStoreService } from '../../../storage/data-store.service';

@Injectable()
export class AssetsService {
  constructor(private readonly store: DataStoreService) {}

  getAssetCatalog(routeId?: string) {
    return {
      routeId: routeId ?? 'ALL',
      generatedAt: new Date().toISOString(),
      assets: this.store.assetLibrary,
      locomotives: this.store.locomotives,
      coaches: this.store.coaches,
    };
  }

  getScenarios(routeId?: string) {
    const items = routeId
      ? this.store.scenarios.filter((s) => s.routeId === routeId)
      : this.store.scenarios;
    return {
      routeId: routeId ?? 'ALL',
      items,
    };
  }
}
