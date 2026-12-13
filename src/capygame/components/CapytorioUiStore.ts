import { useCallback, useRef, useSyncExternalStore } from 'react';
import type { CapytorioUiSnapshot } from '../capytorio/sim/CapytorioFactoryEngine';

export interface CapytorioUiStore {
  getSnapshot: () => CapytorioUiSnapshot | null;
  subscribe: (listener: () => void) => () => void;
  publish: (next: CapytorioUiSnapshot | null) => void;
}

const NOOP_UNSUBSCRIBE = () => {};
const NOOP_SUBSCRIBE = () => NOOP_UNSUBSCRIBE;

/**
 * Lightweight zero-dependency pub-sub store for 10 Hz Capytorio UI snapshots.
 * Uses type-only Capytorio imports so cold-boot shell components (`CapyGameView`)
 * never eagerly pull `feature-capytorio-*` chunks and never re-render the root
 * shell on high-frequency simulation snapshot ticks.
 */
export function createCapytorioUiStore(
  initial: CapytorioUiSnapshot | null = null
): CapytorioUiStore {
  let snapshot: CapytorioUiSnapshot | null = initial;
  const listeners = new Set<() => void>();

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    publish: (next: CapytorioUiSnapshot | null) => {
      if (Object.is(snapshot, next)) return;
      snapshot = next;
      listeners.forEach((listener) => listener());
    },
  };
}

/**
 * Pure memoized slice getter factory for `useSyncExternalStore` and unit tests.
 * Caches the previous selected slice so unchanged fields return a referentially
 * stable value across snapshots, avoiding spurious React re-renders.
 */
export function createCapytorioSliceGetter<T>(
  store: CapytorioUiStore,
  selector: (snap: CapytorioUiSnapshot | null) => T,
  isEqual: (a: T, b: T) => boolean = Object.is
): () => T {
  let hasValue = false;
  let lastSnap: CapytorioUiSnapshot | null = null;
  let lastValue!: T;

  return () => {
    const snap = store.getSnapshot();
    if (hasValue && Object.is(snap, lastSnap)) {
      return lastValue;
    }
    const nextValue = selector(snap);
    lastSnap = snap;
    if (hasValue && isEqual(lastValue, nextValue)) {
      return lastValue;
    }
    hasValue = true;
    lastValue = nextValue;
    return nextValue;
  };
}

/**
 * Subscribes to the full `CapytorioUiSnapshot` from a store, or returns `fallback`
 * when no store is provided (preserving legacy direct-`snap` prop compatibility).
 */
export function useCapytorioSnapshot(
  store?: CapytorioUiStore | null,
  fallback: CapytorioUiSnapshot | null = null
): CapytorioUiSnapshot | null {
  const subscribe = store ? store.subscribe : NOOP_SUBSCRIBE;
  const getSnapshot = useCallback(
    () => (store ? store.getSnapshot() : fallback),
    [store, fallback]
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/**
 * Subscribes to a narrow derived slice of `CapytorioUiSnapshot`, only triggering
 * a component re-render when `isEqual(prevSlice, nextSlice)` returns `false`.
 */
export function useCapytorioSlice<T>(
  store: CapytorioUiStore,
  selector: (snap: CapytorioUiSnapshot | null) => T,
  isEqual: (a: T, b: T) => boolean = Object.is
): T {
  const selectorRef = useRef(selector);
  selectorRef.current = selector;
  const isEqualRef = useRef(isEqual);
  isEqualRef.current = isEqual;

  const cacheRef = useRef<{
    store: CapytorioUiStore;
    hasValue: boolean;
    lastSnap: CapytorioUiSnapshot | null;
    lastSelector: (snap: CapytorioUiSnapshot | null) => T;
    lastValue: T;
  } | null>(null);

  const getSlice = useCallback(() => {
    const snap = store.getSnapshot();
    const sel = selectorRef.current;
    const cache = cacheRef.current;
    if (
      cache &&
      cache.store === store &&
      cache.hasValue &&
      Object.is(cache.lastSnap, snap) &&
      Object.is(cache.lastSelector, sel)
    ) {
      return cache.lastValue;
    }
    const nextValue = sel(snap);
    if (
      cache &&
      cache.store === store &&
      cache.hasValue &&
      isEqualRef.current(cache.lastValue, nextValue)
    ) {
      cache.lastSnap = snap;
      cache.lastSelector = sel;
      return cache.lastValue;
    }
    cacheRef.current = {
      store,
      hasValue: true,
      lastSnap: snap,
      lastSelector: sel,
      lastValue: nextValue,
    };
    return nextValue;
  }, [store]);

  return useSyncExternalStore(store.subscribe, getSlice, getSlice);
}

/**
 * Subscribes to a narrow derived slice of `CapytorioUiSnapshot` when a store is
 * supplied, or derives the slice from `fallbackSnap` when rendered with a direct
 * `snap` prop (preserving SSR and unit-test compatibility).
 */
export function useCapytorioOptionalSlice<T>(
  store: CapytorioUiStore | null | undefined,
  fallbackSnap: CapytorioUiSnapshot | null,
  selector: (snap: CapytorioUiSnapshot | null) => T,
  isEqual: (a: T, b: T) => boolean = Object.is
): T {
  const selectorRef = useRef(selector);
  selectorRef.current = selector;
  const isEqualRef = useRef(isEqual);
  isEqualRef.current = isEqual;
  const fallbackRef = useRef(fallbackSnap);
  fallbackRef.current = fallbackSnap;

  const cacheRef = useRef<{
    store: CapytorioUiStore | null | undefined;
    hasValue: boolean;
    lastSnap: CapytorioUiSnapshot | null;
    lastSelector: (snap: CapytorioUiSnapshot | null) => T;
    lastValue: T;
  } | null>(null);

  const subscribe = store ? store.subscribe : NOOP_SUBSCRIBE;
  const getSlice = useCallback(() => {
    const snap = store ? store.getSnapshot() : fallbackRef.current;
    const sel = selectorRef.current;
    const cache = cacheRef.current;
    if (
      cache &&
      cache.store === store &&
      cache.hasValue &&
      Object.is(cache.lastSnap, snap) &&
      Object.is(cache.lastSelector, sel)
    ) {
      return cache.lastValue;
    }
    const nextValue = sel(snap);
    if (
      cache &&
      cache.store === store &&
      cache.hasValue &&
      isEqualRef.current(cache.lastValue, nextValue)
    ) {
      cache.lastSnap = snap;
      cache.lastSelector = sel;
      return cache.lastValue;
    }
    cacheRef.current = {
      store,
      hasValue: true,
      lastSnap: snap,
      lastSelector: sel,
      lastValue: nextValue,
    };
    return nextValue;
  }, [store]);

  return useSyncExternalStore(subscribe, getSlice, getSlice);
}

