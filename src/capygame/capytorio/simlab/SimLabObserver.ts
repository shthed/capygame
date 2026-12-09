/**
 * Pure zero-dependency observer hook shared by Capytorio simulation modules
 * and the in-game Sim Lab visual unit-test runner.
 *
 * INVARIANT: This file MUST remain a pure TypeScript leaf with ZERO imports so
 * it can safely live in `capy-shared-core` (main) and `worker-capytorio-shared`
 * (workers) without introducing any Rollup circular chunk edges or per-frame
 * allocations during normal gameplay.
 */

export type SimLabWorldKind = 'factory' | 'rail' | 'heat' | 'dogs' | 'space';

export type SimLabActionKind =
  | 'world_init'
  | 'mapgen'
  | 'reset'
  | 'place_machine'
  | 'remove_machine'
  | 'set_recipe'
  | 'set_circuit'
  | 'connect_wire'
  | 'set_logistics'
  | 'place_rail'
  | 'place_ramp'
  | 'place_support'
  | 'place_train_stop'
  | 'place_rolling_stock'
  | 'train_schedule'
  | 'train_mode'
  | 'heat_sync'
  | 'dog_spawn'
  | 'space_action';

export interface SimLabAssertionRecord {
  index: number;
  op: string;
  message: string;
  passed: boolean;
  actualPreview?: string;
  expectedPreview?: string;
  errorText?: string;
}

export interface SimLabObserverSink {
  onWorldCreated(
    kind: SimLabWorldKind,
    instance: unknown,
    meta?: Record<string, unknown>
  ): void;
  onAction(
    kind: SimLabActionKind,
    instance: unknown,
    label: string,
    gx?: number,
    gz?: number,
    payload?: Record<string, unknown>
  ): void;
  onStep(kind: SimLabWorldKind, instance: unknown, dt: number): void;
  onAssertion(record: SimLabAssertionRecord): void;
}

let activeSimLabObserver: SimLabObserverSink | null = null;
let simLabAssertionCounter = 0;

export function hasSimLabObserver(): boolean {
  return activeSimLabObserver !== null;
}

export function getSimLabObserver(): SimLabObserverSink | null {
  return activeSimLabObserver;
}

export function setSimLabObserver(
  observer: SimLabObserverSink | null
): SimLabObserverSink | null {
  const prev = activeSimLabObserver;
  activeSimLabObserver = observer;
  if (observer !== null) {
    simLabAssertionCounter = 0;
  }
  return prev;
}

export function nextSimLabAssertionIndex(): number {
  simLabAssertionCounter += 1;
  return simLabAssertionCounter;
}

export function notifySimLabWorldCreated(
  kind: SimLabWorldKind,
  instance: unknown,
  meta?: Record<string, unknown>
): void {
  if (activeSimLabObserver !== null) {
    activeSimLabObserver.onWorldCreated(kind, instance, meta);
  }
}

export function notifySimLabAction(
  kind: SimLabActionKind,
  instance: unknown,
  label: string,
  gx?: number,
  gz?: number,
  payload?: Record<string, unknown>
): void {
  if (activeSimLabObserver !== null) {
    activeSimLabObserver.onAction(kind, instance, label, gx, gz, payload);
  }
}

export function notifySimLabStep(
  kind: SimLabWorldKind,
  instance: unknown,
  dt: number
): void {
  if (activeSimLabObserver !== null) {
    activeSimLabObserver.onStep(kind, instance, dt);
  }
}

export function notifySimLabAssertion(record: SimLabAssertionRecord): void {
  if (activeSimLabObserver !== null) {
    activeSimLabObserver.onAssertion(record);
  }
}
