import { Injectable, NotFoundException } from '@nestjs/common';
import { CacheService } from '../../../storage/cache.service';
import { DataStoreService } from '../../../storage/data-store.service';

@Injectable()
export class RoutesService {
  constructor(
    private readonly store: DataStoreService,
    private readonly cache: CacheService,
  ) {}

  getRoute(routeId: string) {
    const route = this.store.routes.find((r) => r.routeId === routeId);
    if (!route) {
      throw new NotFoundException(`Route ${routeId} not found`);
    }
    return route;
  }

  getRouteGraph(routeId: string) {
    const route = this.getRoute(routeId);
    const cacheKey = `route-graph:${route.routeId}:${route.version}`;
    const cached = this.cache.get<ReturnType<RoutesService['buildGraph']>>(cacheKey);
    if (cached) return cached;

    const graph = this.buildGraph(route.routeId, route.version);
    this.cache.set(cacheKey, graph, 300);
    return graph;
  }

  private buildGraph(routeId: string, version: string) {
    const edges = this.store.railwayTracks.filter((e) => e.routeId === routeId);
    const edgeIds = new Set(edges.map((e) => e.edgeId));
    const nodeIds = new Set<string>();
    for (const edge of edges) {
      nodeIds.add(edge.startNodeId);
      nodeIds.add(edge.endNodeId);
    }

    const signals = this.store.signals.filter((s) => edgeIds.has(s.trackEdgeId));
    const junctions = this.store.junctions.filter((j) =>
      j.connectedEdgeIds.some((id) => edgeIds.has(id)),
    );
    const platforms = this.store.platforms.filter((p) => edgeIds.has(p.connectedEdgeId));

    return {
      routeId,
      version,
      nodeCount: nodeIds.size,
      edgeCount: edges.length,
      nodes: Array.from(nodeIds),
      edges,
      signals,
      junctions,
      platforms,
    };
  }

  getStation(stationCode: string) {
    const code = stationCode.toUpperCase();
    const station = this.store.stations.find((s) => s.stationCode === code);
    if (!station) {
      throw new NotFoundException(`Station ${stationCode} not found`);
    }
    const platforms = this.store.platforms.filter((p) => p.stationId === code);
    return {
      ...station,
      platforms,
    };
  }
}
