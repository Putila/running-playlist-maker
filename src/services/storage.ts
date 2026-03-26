import type { PaceEntry } from '../types/index.ts';

export interface RouteData {
  id: string;
  name: string;
  gpxContent: string;
  distanceKm: number;
  createdAt: string;
}

export interface PlanData {
  id: string;
  routeId: string;
  playlistId: string | null;
  playlistName: string | null;
  paces: PaceEntry[];
  songIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface StorageProvider {
  listRoutes(): Promise<RouteData[]>;
  getRoute(id: string): Promise<RouteData | null>;
  saveRoute(route: RouteData): Promise<void>;
  deleteRoute(id: string): Promise<void>;

  listPlans(): Promise<PlanData[]>;
  getPlan(id: string): Promise<PlanData | null>;
  savePlan(plan: PlanData): Promise<void>;
  deletePlan(id: string): Promise<void>;

  getPreference(key: string): Promise<string | null>;
  setPreference(key: string, value: string): Promise<void>;
}
