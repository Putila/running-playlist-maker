import type { StorageProvider, RouteData, PlanData } from './storage.ts';

const ROUTES_KEY = 'rpm_routes';
const PLANS_KEY = 'rpm_plans';
const PREF_PREFIX = 'rpm_pref_';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value));
}

export class LocalStorageProvider implements StorageProvider {
  // --- Routes ---

  async listRoutes(): Promise<RouteData[]> {
    return readJson<RouteData[]>(ROUTES_KEY, []);
  }

  async getRoute(id: string): Promise<RouteData | null> {
    const routes = readJson<RouteData[]>(ROUTES_KEY, []);
    return routes.find((r) => r.id === id) ?? null;
  }

  async saveRoute(route: RouteData): Promise<void> {
    const routes = readJson<RouteData[]>(ROUTES_KEY, []);
    const idx = routes.findIndex((r) => r.id === route.id);
    if (idx >= 0) {
      routes[idx] = route;
    } else {
      routes.push(route);
    }
    writeJson(ROUTES_KEY, routes);
  }

  async deleteRoute(id: string): Promise<void> {
    const routes = readJson<RouteData[]>(ROUTES_KEY, []);
    writeJson(
      ROUTES_KEY,
      routes.filter((r) => r.id !== id),
    );
  }

  // --- Plans ---

  async listPlans(): Promise<PlanData[]> {
    return readJson<PlanData[]>(PLANS_KEY, []);
  }

  async getPlan(id: string): Promise<PlanData | null> {
    const plans = readJson<PlanData[]>(PLANS_KEY, []);
    return plans.find((p) => p.id === id) ?? null;
  }

  async savePlan(plan: PlanData): Promise<void> {
    const plans = readJson<PlanData[]>(PLANS_KEY, []);
    const idx = plans.findIndex((p) => p.id === plan.id);
    if (idx >= 0) {
      plans[idx] = plan;
    } else {
      plans.push(plan);
    }
    writeJson(PLANS_KEY, plans);
  }

  async deletePlan(id: string): Promise<void> {
    const plans = readJson<PlanData[]>(PLANS_KEY, []);
    writeJson(
      PLANS_KEY,
      plans.filter((p) => p.id !== id),
    );
  }

  // --- Preferences ---

  async getPreference(key: string): Promise<string | null> {
    return localStorage.getItem(`${PREF_PREFIX}${key}`);
  }

  async setPreference(key: string, value: string): Promise<void> {
    localStorage.setItem(`${PREF_PREFIX}${key}`, value);
  }
}
