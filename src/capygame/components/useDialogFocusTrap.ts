import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container || typeof container.querySelectorAll !== 'function') return [];
  const nodes = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
  const visible: HTMLElement[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    if (el.hasAttribute('disabled') || el.getAttribute('aria-hidden') === 'true') continue;
    if (el.closest('[inert], [hidden]')) continue;
    visible.push(el);
  }
  return visible;
}

export interface UseDialogFocusTrapOptions {
  /** Whether this dialog trap is currently active (set false on parent when a nested child dialog opens). */
  active?: boolean;
  /** Optional ref to focus initially when the dialog opens (e.g. first input or safe Cancel button). */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Optional Escape key handler invoked in capture phase before global game keybindings. */
  onEscape?: () => void;
  /** Restore focus to the element that was focused before opening when the dialog closes. Default: true. */
  restoreFocus?: boolean;
}

/**
 * Accessible keyboard focus management for custom modal overlays:
 * - Captures previously focused element and restores focus on close/unmount.
 * - Moves focus into the dialog on open (to `initialFocusRef`, first focusable child, or container).
 * - Traps `Tab` / `Shift+Tab` inside the active dialog.
 * - Handles `Escape` in capture phase so nested dialogs cancel cleanly without closing parent modals
 *   and so pressing `Escape` inside text inputs still dismisses the dialog.
 */
export function useDialogFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  options: UseDialogFocusTrapOptions = {}
): void {
  const { active = true, initialFocusRef, onEscape, restoreFocus = true } = options;
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  // Capture & restore previous focus across the active lifecycle
  useEffect(() => {
    if (!active || typeof document === 'undefined') return;
    const prevFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusInitial = () => {
      const container = containerRef.current;
      if (!container) return;
      // Don't steal focus if already inside this dialog
      if (document.activeElement && container.contains(document.activeElement)) {
        return;
      }
      const preferred = initialFocusRef?.current;
      if (preferred && container.contains(preferred)) {
        preferred.focus();
        return;
      }
      const focusables = getFocusableElements(container);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        if (!container.hasAttribute('tabindex')) {
          container.setAttribute('tabindex', '-1');
        }
        container.focus();
      }
    };

    const rafId =
      typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame(focusInitial)
        : 0;
    if (rafId === 0) {
      focusInitial();
    }

    return () => {
      if (rafId !== 0 && typeof window !== 'undefined') {
        window.cancelAnimationFrame(rafId);
      }
      if (
        restoreFocus &&
        prevFocused &&
        prevFocused.isConnected &&
        typeof prevFocused.focus === 'function'
      ) {
        prevFocused.focus();
      }
    };
  }, [active, containerRef, initialFocusRef, restoreFocus]);

  // Capture-phase Escape + Tab/Shift+Tab focus containment
  useEffect(() => {
    if (!active || typeof window === 'undefined' || typeof document === 'undefined') return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const container = containerRef.current;
      if (!container) return;

      if (event.key === 'Escape') {
        const cb = onEscapeRef.current;
        if (!cb) return;
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        cb();
        return;
      }

      if (event.key !== 'Tab') return;
      const focusables = getFocusableElements(container);
      if (focusables.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const activeEl = document.activeElement as HTMLElement | null;

      if (!activeEl || !container.contains(activeEl)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }

      if (event.shiftKey && activeEl === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && activeEl === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [active, containerRef]);
}
