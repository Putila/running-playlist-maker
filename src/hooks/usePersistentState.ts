import { useCallback, useEffect, useRef, useState } from 'react';

const PREFIX = 'mara_';

function read<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(`${PREFIX}${key}`);
    if (raw === null) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    // Merge onto the fallback so a stored object written by an older version of
    // the app still gains any keys added since.
    if (
      parsed !== null &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      typeof fallback === 'object' &&
      fallback !== null &&
      !Array.isArray(fallback)
    ) {
      return { ...fallback, ...(parsed as object) } as T;
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

/**
 * useState that survives a page reload. Everything the runner types — target
 * time, body weight, race date — is worth keeping, because they will come back
 * to this app repeatedly over a training block.
 */
export function usePersistentState<T>(
  key: string,
  initial: T,
): [T, (value: T | ((previous: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => read(key, initial));
  const keyRef = useRef(key);
  useEffect(() => {
    keyRef.current = key;
  }, [key]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        `${PREFIX}${keyRef.current}`,
        JSON.stringify(value),
      );
    } catch {
      // Private browsing or a full quota; in-memory state still works.
    }
  }, [value]);

  const update = useCallback((next: T | ((previous: T) => T)) => {
    setValue(next);
  }, []);

  return [value, update];
}
