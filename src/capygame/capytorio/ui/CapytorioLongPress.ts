export const CAPYTORIO_LONG_PRESS_DELAY_MS = 450;
export const CAPYTORIO_LONG_PRESS_FEEDBACK_DELAY_MS = 140;
export const CAPYTORIO_LONG_PRESS_MOVE_TOLERANCE_PX = 6;
export const CAPYTORIO_LONG_PRESS_GHOST_CLICK_WINDOW_MS = 800;

export type LongPressTimerHandle = ReturnType<typeof setTimeout>;

export interface LongPressPointerDownInput {
  pointerId: number;
  pointerType: string;
  button: number;
  clientX: number;
  clientY: number;
  altKey?: boolean;
  isPrimary?: boolean;
}

export interface LongPressPointerMoveInput {
  pointerId: number;
  clientX: number;
  clientY: number;
}

export interface LongPressPointerEndInput {
  pointerId: number;
}

export interface LongPressControllerOptions {
  delayMs?: number;
  feedbackDelayMs?: number;
  moveTolerancePx?: number;
  ghostClickWindowMs?: number;
  onTrigger: (pointerType: string) => void;
  onFeedbackChange?: (active: boolean) => void;
  onInstallPostTriggerGuard?: () => void;
  setTimer?: (fn: () => void, ms: number) => LongPressTimerHandle;
  clearTimer?: (handle: LongPressTimerHandle) => void;
}

export interface LongPressController {
  onPointerDown: (input: LongPressPointerDownInput) => void;
  onPointerMove: (input: LongPressPointerMoveInput) => void;
  onPointerEnd: (input: LongPressPointerEndInput) => void;
  shouldSuppressClick: () => boolean;
  shouldSuppressContextMenu: () => boolean;
  isPressing: () => boolean;
  getActivePointerCount: () => number;
  cancel: () => void;
  dispose: () => void;
}

export function createLongPressController(
  options: LongPressControllerOptions
): LongPressController {
  const delayMs = options.delayMs ?? CAPYTORIO_LONG_PRESS_DELAY_MS;
  const feedbackDelayMs = Math.min(
    options.feedbackDelayMs ?? CAPYTORIO_LONG_PRESS_FEEDBACK_DELAY_MS,
    delayMs
  );
  const moveTolerancePx = options.moveTolerancePx ?? CAPYTORIO_LONG_PRESS_MOVE_TOLERANCE_PX;
  const moveToleranceSq = moveTolerancePx * moveTolerancePx;
  const ghostClickWindowMs =
    options.ghostClickWindowMs ?? CAPYTORIO_LONG_PRESS_GHOST_CLICK_WINDOW_MS;

  const setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((handle) => clearTimeout(handle));

  const activePointers = new Set<number>();
  let activePointerId: number | null = null;
  let activePointerType = 'touch';
  let startX = 0;
  let startY = 0;
  let feedbackActive = false;
  let feedbackTimer: LongPressTimerHandle | null = null;
  let triggerTimer: LongPressTimerHandle | null = null;
  let suppressNextClick = false;
  let suppressResetTimer: LongPressTimerHandle | null = null;
  let canceledByMove = false;

  const setFeedback = (next: boolean) => {
    if (feedbackActive === next) return;
    feedbackActive = next;
    options.onFeedbackChange?.(next);
  };

  const clearPendingTimers = () => {
    if (feedbackTimer !== null) {
      clearTimer(feedbackTimer);
      feedbackTimer = null;
    }
    if (triggerTimer !== null) {
      clearTimer(triggerTimer);
      triggerTimer = null;
    }
  };

  const clearSuppressTimer = () => {
    if (suppressResetTimer !== null) {
      clearTimer(suppressResetTimer);
      suppressResetTimer = null;
    }
  };

  const cancel = () => {
    clearPendingTimers();
    activePointerId = null;
    setFeedback(false);
  };

  const onPointerDown = (input: LongPressPointerDownInput) => {
    if (input.altKey) return;
    if (input.pointerType === 'mouse' && input.button !== 0) return;

    // A non-primary pointer (2nd/3rd finger touching down) ALWAYS represents multi-touch
    // (pinch-zoom / 2-finger pan) and must cancel immediately without ever starting a hold.
    if (input.isPrimary === false) {
      activePointers.add(input.pointerId);
      cancel();
      return;
    }
    if (
      input.isPrimary === true ||
      (canceledByMove && activePointerId === null && activePointers.size === 1)
    ) {
      activePointers.clear();
      canceledByMove = false;
    }
    activePointers.add(input.pointerId);
    // Any multi-touch gesture (pinch-zoom or two-finger pan) immediately cancels pending long-press
    if (activePointers.size > 1) {
      cancel();
      return;
    }
    if (activePointerId !== null) return;

    activePointerId = input.pointerId;
    activePointerType = input.pointerType;
    startX = input.clientX;
    startY = input.clientY;

    clearPendingTimers();

    if (feedbackDelayMs > 0 && feedbackDelayMs < delayMs) {
      feedbackTimer = setTimer(() => {
        feedbackTimer = null;
        if (activePointerId === input.pointerId && activePointers.size === 1) {
          setFeedback(true);
        }
      }, feedbackDelayMs);
    } else {
      setFeedback(true);
    }

    triggerTimer = setTimer(() => {
      if (activePointers.size > 1) {
        cancel();
        return;
      }
      const firedPointerType = activePointerType;
      clearPendingTimers();
      activePointerId = null;
      setFeedback(false);

      suppressNextClick = true;
      clearSuppressTimer();
      suppressResetTimer = setTimer(() => {
        suppressResetTimer = null;
        suppressNextClick = false;
      }, ghostClickWindowMs);

      options.onInstallPostTriggerGuard?.();
      options.onTrigger(firedPointerType);
    }, delayMs);
  };

  const onPointerMove = (input: LongPressPointerMoveInput) => {
    if (activePointers.size > 1) {
      cancel();
      return;
    }
    if (activePointerId === null || input.pointerId !== activePointerId) return;
    const dx = input.clientX - startX;
    const dy = input.clientY - startY;
    if (dx * dx + dy * dy > moveToleranceSq) {
      canceledByMove = true;
      cancel();
    }
  };

  const onPointerEnd = (input: LongPressPointerEndInput) => {
    activePointers.delete(input.pointerId);
    if (activePointers.size === 0) {
      canceledByMove = false;
    }
    if (activePointerId === null || input.pointerId !== activePointerId) return;
    cancel();
  };

  const shouldSuppressClick = (): boolean => {
    if (!suppressNextClick) return false;
    suppressNextClick = false;
    clearSuppressTimer();
    return true;
  };

  const shouldSuppressContextMenu = (): boolean => {
    return activePointerId !== null || suppressNextClick;
  };

  const isPressing = (): boolean => activePointerId !== null;
  const getActivePointerCount = (): number => activePointers.size;

  const dispose = () => {
    activePointers.clear();
    cancel();
    suppressNextClick = false;
    clearSuppressTimer();
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerEnd,
    shouldSuppressClick,
    shouldSuppressContextMenu,
    isPressing,
    getActivePointerCount,
    cancel,
    dispose,
  };
}

export interface WindowGuardTarget {
  addEventListener: (
    type: string,
    listener: (ev: { preventDefault?: () => void; stopPropagation?: () => void }) => void,
    options?: boolean | AddEventListenerOptions
  ) => void;
  removeEventListener: (
    type: string,
    listener: (ev: { preventDefault?: () => void; stopPropagation?: () => void }) => void,
    options?: boolean | EventListenerOptions
  ) => void;
}

/**
 * Installs a short-lived capture-phase guard right when a long-press triggers.
 * Because opening Capypedia unmounts the inventory drawer while the player's finger
 * is still resting on the screen, releasing the finger would otherwise dispatch a
 * synthetic click onto the modal backdrop (immediately closing Capypedia) or trigger
 * a mobile browser context menu. A subsequent deliberate pointerdown tears the guard
 * down immediately so the next tap inside Capypedia always works.
 */
export function installPostLongPressWindowGuard(
  target: WindowGuardTarget | undefined = typeof window !== 'undefined'
    ? (window as unknown as WindowGuardTarget)
    : undefined,
  options?: {
    durationMs?: number;
    setTimer?: (fn: () => void, ms: number) => LongPressTimerHandle;
    clearTimer?: (handle: LongPressTimerHandle) => void;
  }
): () => void {
  if (!target) return () => {};

  const durationMs = options?.durationMs ?? CAPYTORIO_LONG_PRESS_GHOST_CLICK_WINDOW_MS;
  const setTimer = options?.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options?.clearTimer ?? ((handle) => clearTimeout(handle));

  let active = true;
  let timer: LongPressTimerHandle | null = null;

  const cleanup = () => {
    if (!active) return;
    active = false;
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
    target.removeEventListener('click', swallowClick, true);
    target.removeEventListener('contextmenu', swallowContextMenu, true);
    target.removeEventListener('pointerdown', onNextPointerDown, true);
  };

  const swallowClick = (ev: { preventDefault?: () => void; stopPropagation?: () => void }) => {
    ev.preventDefault?.();
    ev.stopPropagation?.();
    cleanup();
  };

  const swallowContextMenu = (ev: {
    preventDefault?: () => void;
    stopPropagation?: () => void;
  }) => {
    ev.preventDefault?.();
    ev.stopPropagation?.();
  };

  const onNextPointerDown = () => {
    cleanup();
  };

  target.addEventListener('click', swallowClick, true);
  target.addEventListener('contextmenu', swallowContextMenu, true);
  target.addEventListener('pointerdown', onNextPointerDown, true);
  timer = setTimer(cleanup, durationMs);

  return cleanup;
}
