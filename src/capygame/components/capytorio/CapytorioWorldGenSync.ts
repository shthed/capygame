import {
  areCapytorioMapGenConfigsEqual,
  cloneCapytorioMapGenConfig,
  sanitizeCapytorioMapGenConfig,
  type ApplyCapytorioMapGenOptions,
  type CapytorioMapGenConfig,
} from '../../engine/capytorio/FactorioMapExchangeCodec';

/** Trailing debounce delay (ms) for live 3D slider previews on empty worlds. */
export const WORLDGEN_SLIDER_DEBOUNCE_MS = 200;

const MAX_IN_FLIGHT_SELF_APPLIES = 8;

export interface WorldGenActiveSyncState {
  lastSyncedActive: CapytorioMapGenConfig;
  inFlightSelfApplies: CapytorioMapGenConfig[];
}

export type WorldGenActiveSyncResult =
  | {
      shouldSyncDraft: false;
      wasSelfEcho: boolean;
    }
  | {
      shouldSyncDraft: true;
      wasSelfEcho: false;
      syncedConfig: CapytorioMapGenConfig;
    };

export function createWorldGenActiveSyncState(
  initialActive: CapytorioMapGenConfig
): WorldGenActiveSyncState {
  return {
    lastSyncedActive: cloneCapytorioMapGenConfig(initialActive),
    inFlightSelfApplies: [],
  };
}

export function recordWorldGenSelfApply(
  state: WorldGenActiveSyncState,
  config: CapytorioMapGenConfig
): void {
  const clean = sanitizeCapytorioMapGenConfig(config);
  state.inFlightSelfApplies.push(clean);
  while (state.inFlightSelfApplies.length > MAX_IN_FLIGHT_SELF_APPLIES) {
    state.inFlightSelfApplies.shift();
  }
}

function findLastMatchingInFlightIndex(
  inFlight: readonly CapytorioMapGenConfig[],
  target: CapytorioMapGenConfig
): number {
  for (let i = inFlight.length - 1; i >= 0; i--) {
    if (areCapytorioMapGenConfigsEqual(inFlight[i], target)) {
      return i;
    }
  }
  return -1;
}

export function reconcileWorldGenActiveProp(
  state: WorldGenActiveSyncState,
  nextActive: CapytorioMapGenConfig
): WorldGenActiveSyncResult {
  const matchIdx = findLastMatchingInFlightIndex(state.inFlightSelfApplies, nextActive);

  if (areCapytorioMapGenConfigsEqual(state.lastSyncedActive, nextActive)) {
    if (matchIdx >= 0) {
      state.inFlightSelfApplies.splice(0, matchIdx + 1);
      return { shouldSyncDraft: false, wasSelfEcho: true };
    }
    return { shouldSyncDraft: false, wasSelfEcho: false };
  }

  state.lastSyncedActive = cloneCapytorioMapGenConfig(nextActive);

  if (matchIdx >= 0) {
    state.inFlightSelfApplies.splice(0, matchIdx + 1);
    return { shouldSyncDraft: false, wasSelfEcho: true };
  }

  state.inFlightSelfApplies.length = 0;
  return {
    shouldSyncDraft: true,
    wasSelfEcho: false,
    syncedConfig: cloneCapytorioMapGenConfig(nextActive),
  };
}

export type WorldGenTimerHandle = ReturnType<typeof setTimeout>;

export interface WorldGenSliderDebouncerOptions {
  delayMs?: number;
  onApply: (config: CapytorioMapGenConfig, options: ApplyCapytorioMapGenOptions) => void;
  setTimer?: (fn: () => void, delayMs: number) => WorldGenTimerHandle;
  clearTimer?: (handle: WorldGenTimerHandle) => void;
}

export interface WorldGenSliderDebouncer {
  schedule: (config: CapytorioMapGenConfig) => void;
  flush: () => boolean;
  cancel: () => boolean;
  hasPending: () => boolean;
}

export function createWorldGenSliderDebouncer(
  options: WorldGenSliderDebouncerOptions
): WorldGenSliderDebouncer {
  const delayMs = options.delayMs ?? WORLDGEN_SLIDER_DEBOUNCE_MS;
  const setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((handle) => clearTimeout(handle));

  let timer: WorldGenTimerHandle | null = null;
  let pendingConfig: CapytorioMapGenConfig | null = null;
  let timerGeneration = 0;

  const clearScheduledTimer = () => {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  };

  return {
    schedule(config: CapytorioMapGenConfig): void {
      pendingConfig = sanitizeCapytorioMapGenConfig(config);
      clearScheduledTimer();
      timerGeneration++;
      const myGen = timerGeneration;
      timer = setTimer(() => {
        if (myGen !== timerGeneration) {
          return;
        }
        const nextConfig = pendingConfig;
        timer = null;
        pendingConfig = null;
        if (nextConfig) {
          options.onApply(nextConfig, { silent: true, flushAutosave: false });
        }
      }, delayMs);
    },

    flush(): boolean {
      timerGeneration++;
      const nextConfig = pendingConfig;
      clearScheduledTimer();
      if (!nextConfig) {
        return false;
      }
      pendingConfig = null;
      options.onApply(nextConfig, { silent: true, flushAutosave: true });
      return true;
    },

    cancel(): boolean {
      timerGeneration++;
      const hadPending = pendingConfig !== null || timer !== null;
      clearScheduledTimer();
      pendingConfig = null;
      return hadPending;
    },

    hasPending(): boolean {
      return pendingConfig !== null;
    },
  };
}
