import React, { useEffect, useId, useRef, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { CAPYTORIO_RECIPES } from '../core/CapytorioData';
import { toNativeCapyId } from '../core/CapytorioExternalIdCodec';
import type { CapytorioBlueprintParameterSpec } from '../core/CapytorioBlueprintContracts';
import {
  CAPYTORIO_BTN_ACTIVE,
  CAPYTORIO_BTN_IDLE,
  CAPYTORIO_HEADER_BAR,
  CAPYTORIO_PANEL_FRAME,
} from './CapytorioTooltip';

export interface CapytorioBlueprintParamModalProps {
  blueprintLabel: string;
  parameters: ReadonlyArray<CapytorioBlueprintParameterSpec>;
  onApply: (values: Record<string, string>) => void;
  onCancel: () => void;
}

const DEFAULT_ID_SUGGESTIONS = [
  'iron-gear-wheel',
  'electronic-circuit',
  'copper-cable',
  'transport-belt',
  'inserter',
  'iron-plate',
  'copper-plate',
  'steel-plate',
  'advanced-circuit',
  'processing-unit',
];

export const CapytorioBlueprintParamModal: React.FC<CapytorioBlueprintParamModalProps> = ({
  blueprintLabel,
  parameters,
  onApply,
  onCancel,
}) => {
  const titleId = useId();
  const listId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [values, setValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (let i = 0; i < parameters.length; i++) {
      const p = parameters[i];
      init[p.id] =
        p.defaultValue ??
        (p.type === 'number' ? (p.number ?? '1') : DEFAULT_ID_SUGGESTIONS[i % DEFAULT_ID_SUGGESTIONS.length]);
    }
    return init;
  });

  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    let isUnmounting = false;
    if (!dialog.open && typeof dialog.showModal === 'function') {
      dialog.showModal();
    }

    const handleClose = () => {
      const val = dialog.returnValue;
      dialog.returnValue = '';
      if (!isUnmounting && val !== 'apply') {
        onCancelRef.current();
      }
    };
    dialog.addEventListener('close', handleClose);

    // Progressive light-dismiss fallback when `closedBy` is unavailable (e.g. Safari)
    let cleanupOutside: (() => void) | undefined;
    if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) {
          dialog.close('cancel');
        }
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      cleanupOutside = () => {
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      isUnmounting = true;
      dialog.removeEventListener('close', handleClose);
      cleanupOutside?.();
      if (dialog.open) {
        dialog.close('cancel');
      }
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized: Record<string, string> = {};
    for (let i = 0; i < parameters.length; i++) {
      const p = parameters[i];
      const raw = values[p.id] ?? '';
      normalized[p.id] =
        p.type === 'id' && raw.trim()
          ? toNativeCapyId(raw.trim()).replace(/_/g, '-')
          : raw;
    }
    onApply(normalized);
    if (dialogRef.current?.open) {
      dialogRef.current.close('apply');
    }
  };

  const handleCancelClick = () => {
    if (dialogRef.current?.open) {
      dialogRef.current.close('cancel');
    } else {
      onCancel();
    }
  };

  return (
    <>
      <style>{`
        dialog.capy-bp-param-dialog:modal {
          overscroll-behavior: contain;
          background: transparent;
          border: none;
          padding: 0;
          margin: auto;
          max-width: min(460px, calc(100vw - 24px));
          width: 100%;
          overflow: visible;
        }
        dialog.capy-bp-param-dialog::backdrop {
          background: rgba(6, 10, 16, 0.72);
          overflow: hidden;
          overscroll-behavior: contain;
        }
      `}</style>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        data-testid="capytorio-blueprint-param-modal"
        className="capy-bp-param-dialog"
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <form
          onSubmit={handleSubmit}
          className={`${CAPYTORIO_PANEL_FRAME} w-full flex flex-col overflow-hidden text-[#e6e8ec]`}
        >
          <div className={CAPYTORIO_HEADER_BAR}>
            <div className="flex items-center gap-2 min-w-0">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
              <h1
                id={titleId}
                className="text-xs font-bold tracking-wider uppercase text-[#f4b054] truncate"
              >
                Blueprint Parameters
              </h1>
            </div>
            <button
              type="button"
              aria-label="Cancel blueprint parameters"
              onClick={handleCancelClick}
              className={`h-6 w-6 rounded-[2px] flex items-center justify-center shrink-0 cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-3 bg-[#181b20] flex flex-col gap-2.5 max-h-[65vh] overflow-y-auto">
            <p className="text-[11px] text-[#aeb6c4] leading-snug">
              Configure Factorio 2.0 parameters for <strong className="text-[#eef1f5]">{blueprintLabel}</strong> before placing ghosts.
            </p>

            <datalist id={listId}>
              {CAPYTORIO_RECIPES.map((r) => (
                <option key={r.id} value={r.id.replace(/_/g, '-')}>
                  {r.name}
                </option>
              ))}
            </datalist>

            <div className="flex flex-col gap-2">
              {parameters.map((param, idx) => (
                <label key={param.id} className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[#c8d0dc] flex items-center justify-between gap-2">
                    <span>{param.name || param.id}</span>
                    <span className="font-mono text-[#7f8a9c]">
                      {param.type === 'number' ? 'Number' : 'Item / Recipe'} · {param.id}
                    </span>
                  </span>
                  <input
                    type={param.type === 'number' ? 'number' : 'text'}
                    list={param.type === 'id' ? listId : undefined}
                    autoFocus={idx === 0}
                    value={values[param.id] ?? ''}
                    onChange={(e) =>
                      setValues((prev) => ({
                        ...prev,
                        [param.id]: e.target.value,
                      }))
                    }
                    placeholder={param.type === 'number' ? '1' : 'iron-gear-wheel'}
                    className="h-8 px-2.5 rounded-[2px] bg-[#101216] border border-[#2f333d] focus:border-[#e58926] outline-none text-xs font-mono text-[#eef1f5]"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="px-3 py-2 bg-[#14171c] border-t border-[#2b303a] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleCancelClick}
              className={`h-7 px-3 rounded-[2px] text-[11px] font-semibold cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
            >
              Skip
            </button>
            <button
              type="submit"
              data-testid="capytorio-blueprint-param-apply-btn"
              className={`h-7 px-3 rounded-[2px] text-[11px] font-bold cursor-pointer ${CAPYTORIO_BTN_ACTIVE}`}
            >
              Apply & Place
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
};
