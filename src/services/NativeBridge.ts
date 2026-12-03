import {
  detectEmbeddedIframe,
  shouldUseHistoryBackSentinel,
} from '../capygame/engine/FocusGuard';

export type HapticType = 'tick' | 'success' | 'warning' | 'error';

export interface PlayGamesPlayerProfile {
  playerId: string;
  displayName: string;
  avatarUrl?: string;
}

export interface PlayGamesSnapshotPayload {
  data: string;
  updatedAtMs: number;
  description?: string;
}

export interface PlayGamesNativePlugin {
  signIn: () => Promise<PlayGamesPlayerProfile | null>;
  signOut?: () => Promise<void>;
  getCurrentPlayer?: () => Promise<PlayGamesPlayerProfile | null>;
  loadSavedGame: (slotName: string) => Promise<PlayGamesSnapshotPayload | null>;
  saveGame: (
    slotName: string,
    data: string,
    description: string
  ) => Promise<{ updatedAtMs: number }>;
  deleteSavedGame?: (slotName: string) => Promise<void>;
}

interface CapacitorAppPlugin {
  addListener?: (
    eventName: 'backButton',
    listenerFunc: (event: { canGoBack?: boolean }) => void
  ) => { remove?: () => void } | Promise<{ remove?: () => void }>;
}

declare global {
  interface Window {
    __capyCloseModal?: () => boolean;
    CapyPlayGamesBridge?: PlayGamesNativePlugin;
    Capacitor?: {
      Plugins?: {
        App?: CapacitorAppPlugin;
        PlayGames?: PlayGamesNativePlugin;
      };
    };
  }
}

const BACK_SENTINEL_KEY = '__capyModalSentinel';

class NativeBridgeService {
  private modalCloseHandler: (() => void) | null = null;
  private hasHistorySentinel: boolean = false;
  private ignoreNextPopstate: boolean = false;
  private silentSentinelHashchangeUntilMs: number = 0;
  private prePopSentinelHash: string = '';

  constructor() {
    if (typeof window !== 'undefined') {
      window.__capyCloseModal = () => this.dismissOpenModal();

      // Android TWA / PWA hardware Back button intercepts the lightweight
      // history sentinel pushed when a modal/drawer opens so Back closes
      // overlays cleanly before ever exiting the app.
      window.addEventListener('popstate', this.handlePopState);

      // Optional Capacitor Android WebView hardware Back hook when packaged natively
      try {
        window.Capacitor?.Plugins?.App?.addListener?.('backButton', () => {
          this.dismissOpenModal();
        });
      } catch {
        // Ignore when running outside Capacitor
      }
    }
  }

  private handlePopState = (): void => {
    if (this.ignoreNextPopstate) {
      this.ignoreNextPopstate = false;
      const curHash = typeof window !== 'undefined' ? (window.location?.hash ?? '') : '';
      if (curHash === this.prePopSentinelHash) {
        this.silentSentinelHashchangeUntilMs = 0;
      }
      this.prePopSentinelHash = '';
      return;
    }
    this.silentSentinelHashchangeUntilMs = 0;
    this.prePopSentinelHash = '';
    if (!this.hasHistorySentinel) return;
    this.hasHistorySentinel = false;
    const handler = this.modalCloseHandler;
    this.modalCloseHandler = null;
    if (handler) {
      handler();
    }
  };

  /**
   * Dismisses the currently active modal/drawer if one is registered.
   * Returns true if a modal was closed, false otherwise.
   */
  public dismissOpenModal(): boolean {
    const handler = this.modalCloseHandler;
    if (!handler) return false;
    this.modalCloseHandler = null;
    this.popHistorySentinelSilently();
    handler();
    return true;
  }

  private pushHistorySentinel(): void {
    if (
      this.hasHistorySentinel ||
      typeof window === 'undefined' ||
      !shouldUseHistoryBackSentinel(detectEmbeddedIframe())
    ) {
      return;
    }
    try {
      const currentState =
        window.history.state && typeof window.history.state === 'object'
          ? window.history.state
          : {};
      if (!(currentState as Record<string, unknown>)[BACK_SENTINEL_KEY]) {
        window.history.pushState(
          { ...currentState, [BACK_SENTINEL_KEY]: true },
          '',
          window.location.href
        );
      }
      this.hasHistorySentinel = true;
      this.silentSentinelHashchangeUntilMs = 0;
      this.prePopSentinelHash = '';
    } catch {
      // Ignore restricted history APIs (e.g. sandboxed iframes)
    }
  }

  private popHistorySentinelSilently(): void {
    if (!this.hasHistorySentinel || typeof window === 'undefined') return;
    this.hasHistorySentinel = false;
    if (!shouldUseHistoryBackSentinel(detectEmbeddedIframe())) return;
    try {
      const state = window.history.state as Record<string, unknown> | null;
      if (state && state[BACK_SENTINEL_KEY]) {
        this.prePopSentinelHash = window.location?.hash ?? '';
        this.ignoreNextPopstate = true;
        this.silentSentinelHashchangeUntilMs = Date.now() + 300;
        window.history.back();
      }
    } catch {
      this.ignoreNextPopstate = false;
      this.silentSentinelHashchangeUntilMs = 0;
      this.prePopSentinelHash = '';
    }
  }

  /**
   * Returns true and clears the flag when a `hashchange` event was triggered solely by
   * silently popping the internal modal-back history sentinel via `window.history.back()`.
   */
  public consumeSilentSentinelHashchange(): boolean {
    if (this.silentSentinelHashchangeUntilMs <= 0) return false;
    const active = Date.now() <= this.silentSentinelHashchangeUntilMs;
    this.silentSentinelHashchangeUntilMs = 0;
    this.prePopSentinelHash = '';
    return active;
  }

  haptic(type: HapticType = 'tick', enabled: boolean = true): void {
    if (!enabled || typeof window === 'undefined') return;

    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        switch (type) {
          case 'tick':
            navigator.vibrate(8);
            break;
          case 'success':
            navigator.vibrate([15, 40, 25]);
            break;
          case 'warning':
            navigator.vibrate(20);
            break;
          case 'error':
            navigator.vibrate([30, 50, 30]);
            break;
        }
      }
    } catch {
      // Ignore haptic errors on unsupported devices
    }
  }

  setBackModalOpen(isOpen: boolean, onClose?: () => void): void {
    if (isOpen && onClose) {
      this.modalCloseHandler = onClose;
      this.pushHistorySentinel();
    } else {
      this.modalCloseHandler = null;
      this.popHistorySentinelSilently();
    }
  }

  /**
   * Exposed for deterministic unit testing of sentinel state transitions.
   */
  public hasActiveBackSentinel(): boolean {
    return this.hasHistorySentinel;
  }

  /**
   * Deterministic unit-test helper: dispatches the internal popstate handler and/or resets
   * sentinel state without leaking browser listeners across Node.js 22 unit suites.
   */
  public dispatchPopStateForTest(): void {
    this.handlePopState();
  }

  public resetForTest(): void {
    this.modalCloseHandler = null;
    this.hasHistorySentinel = false;
    this.ignoreNextPopstate = false;
    this.silentSentinelHashchangeUntilMs = 0;
    this.prePopSentinelHash = '';
  }
}

export const NativeBridge = new NativeBridgeService();
