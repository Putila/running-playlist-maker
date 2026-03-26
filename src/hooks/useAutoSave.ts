import { useState, useEffect, useRef, useCallback } from 'react';
import type { StorageProvider, RouteData, PlanData } from '../services/storage.ts';

const DEBOUNCE_MS = 2000;

interface UseAutoSaveResult {
  saving: boolean;
  lastSaved: Date | null;
}

export function useAutoSave(
  storage: StorageProvider,
  route: RouteData | null,
  plan: PlanData | null,
): UseAutoSaveResult {
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const save = useCallback(async () => {
    if (!route) return;

    setSaving(true);
    try {
      await storage.saveRoute(route);
      if (plan) {
        await storage.savePlan(plan);
      }
      setLastSaved(new Date());
    } finally {
      setSaving(false);
    }
  }, [storage, route, plan]);

  useEffect(() => {
    if (!route?.id) return;

    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }

    timerRef.current = setTimeout(() => {
      void save();
    }, DEBOUNCE_MS);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, [route, plan, save]);

  return { saving, lastSaved };
}
