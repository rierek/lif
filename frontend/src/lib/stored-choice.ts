/** One stored choice: read, write and subscribe, for `useSyncExternalStore`. */
export interface StoredChoice<T extends string> {
  /** The stored value, or null when none is stored (or the storage holds something else). */
  read: () => T | null;
  /** Store the value and tell every subscriber of this tab. */
  write: (value: T) => void;
  /** Follows this tab and, through the `storage` event, other tabs. */
  subscribe: (onChange: () => void) => () => void;
}

/**
 * A choice kept per browser in the local storage under `key`, limited to `values`. A value the storage refuses holds for the
 * open page.
 */
export function storedChoice<T extends string>(key: string, values: readonly T[]): StoredChoice<T> {
  let kept: T | null = null;
  const listeners = new Set<() => void>();
  return {
    read() {
      if (kept) return kept;
      try {
        const value = window.localStorage.getItem(key);
        return values.find((v) => v === value) ?? null;
      } catch {
        return null;
      }
    },
    write(value) {
      try {
        window.localStorage.setItem(key, value);
        kept = null;
      } catch {
        kept = value;
      }
      for (const listener of listeners) listener();
    },
    subscribe(onChange) {
      const onStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === key) onChange();
      };
      listeners.add(onChange);
      window.addEventListener('storage', onStorage);
      return () => {
        listeners.delete(onChange);
        window.removeEventListener('storage', onStorage);
      };
    }
  };
}
