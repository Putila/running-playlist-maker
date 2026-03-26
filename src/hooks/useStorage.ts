import { LocalStorageProvider } from '../services/localStorageProvider.ts';
import type { StorageProvider } from '../services/storage.ts';

const instance = new LocalStorageProvider();

/**
 * Returns a singleton StorageProvider instance.
 * Currently returns a LocalStorageProvider; in the future this could
 * inspect auth state and return an ApiStorageProvider instead.
 */
export function useStorage(): StorageProvider {
  return instance;
}
