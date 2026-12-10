import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  FileText,
  GitBranch,
  GitPullRequest,
  History,
  Info,
  RefreshCw,
  RotateCcw,
  Square,
} from 'lucide-react';
import {
  formatAppVersionLabel,
  resolveCapyGameChannelUrl,
  resolveCapyGamePrUrl,
  type CapyGameReleaseChannelInfo,
} from '../config/appVersion';
import {
  CAPYPEDIA_ABOUT_ENTRY_ID,
} from '@capytorio/CapytorioStateGuard';
import { CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID } from '../engine/ProjectDocsCatalog';
import {
  clearCheckedPrTestingSteps,
  getCheckedPrTestingSteps,
  parsePrInlineMarkdown,
  parsePrPreviewMarkdown,
  toggleCheckedPrTestingStep,
  type CapyGamePrPreviewPayload,
  type ParsedPrListItem,
  type ParsedPrMarkdownBlock,
  type ParsedPrSection,
} from '../engine/PrPreviewService';
import { AudioService } from '../services/AudioService';

const FACTORIO_BTN_IDLE =
  'bg-[#2b2e35] hover:bg-[#393d46] border border-[#4a4f5b] border-b-[#14161a] border-r-[#14161a] text-[#e4e6eb]';

const InlineMarkdown: React.FC<{ text: string }> = ({ text }) => {
  const tokens = useMemo(() => parsePrInlineMarkdown(text), [text]);
  return (
    <>
      {tokens.map((tok, idx) => {
        if (tok.kind === 'code') {
          return (
            <code
              key={idx}
              className="px-1 py-[1px] rounded bg-[#0e1014] border border-[#2c313d] font-mono text-[11px] text-amber-200 break-words"
            >
              {tok.text}
            </code>
          );
        }
        if (tok.kind === 'bold') {
          return (
            <strong key={idx} className="font-semibold text-white">
              {tok.text}
            </strong>
          );
        }
        if (tok.kind === 'italic') {
          return (
            <em key={idx} className="italic text-[#d5dbe6]">
              {tok.text}
            </em>
          );
        }
        if (tok.kind === 'link') {
          return (
            <a
              key={idx}
              href={tok.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.stopPropagation();
                AudioService.playUiClick('tap');
              }}
              className="inline-flex items-center gap-0.5 text-sky-300 hover:text-sky-200 underline decoration-sky-400/50 hover:decoration-sky-300 break-words"
            >
              <span>{tok.label}</span>
              <ExternalLink className="w-2.5 h-2.5 shrink-0 inline" />
            </a>
          );
        }
        return <React.Fragment key={idx}>{tok.text}</React.Fragment>;
      })}
    </>
  );
};

interface MarkdownBlocksProps {
  blocks: ParsedPrMarkdownBlock[];
  interactiveChecklist?: boolean;
  checkedIds?: ReadonlySet<string>;
  onToggleStep?: (stepId: string) => void;
}

const MarkdownBlocks: React.FC<MarkdownBlocksProps> = ({
  blocks,
  interactiveChecklist = false,
  checkedIds,
  onToggleStep,
}) => {
  const renderSubItems = (subItems: ParsedPrListItem[]) => {
    if (subItems.length === 0) return null;
    return (
      <ul className="mt-1.5 space-y-1 pl-4 list-disc marker:text-[#6f7785]">
        {subItems.map((sub) => (
          <li key={sub.id} className="text-[11.5px] text-[#c7cdd9] leading-relaxed">
            <InlineMarkdown text={sub.text} />
          </li>
        ))}
      </ul>
    );
  };

  return (
    <div className="space-y-2">
      {blocks.map((block, bIdx) => {
        if (block.kind === 'heading') {
          return (
            <h4
              key={bIdx}
              className="text-[11px] font-bold uppercase tracking-wider text-amber-300 pt-1.5 first:pt-0"
            >
              <InlineMarkdown text={block.text} />
            </h4>
          );
        }
        if (block.kind === 'paragraph') {
          return (
            <p key={bIdx} className="text-xs text-[#dce0e8] leading-relaxed">
              <InlineMarkdown text={block.text} />
            </p>
          );
        }
        if (block.kind === 'quote') {
          return (
            <blockquote
              key={bIdx}
              className="pl-2.5 py-1 border-l-2 border-amber-400/60 bg-amber-500/5 text-xs text-[#cfd5e0] italic leading-relaxed"
            >
              <InlineMarkdown text={block.text} />
            </blockquote>
          );
        }
        if (block.kind === 'code') {
          return (
            <pre
              key={bIdx}
              className="p-2 rounded-[2px] bg-[#0b0d11] border border-[#282d37] text-[11px] font-mono text-emerald-200 overflow-x-auto leading-relaxed select-text"
            >
              <code>{block.code}</code>
            </pre>
          );
        }
        if (block.kind === 'list') {
          if (interactiveChecklist && onToggleStep) {
            return (
              <ol key={bIdx} className="space-y-1.5">
                {block.items.map((item, itemIdx) => {
                  const isChecked = checkedIds?.has(item.id) ?? Boolean(item.checked);
                  return (
                    <li
                      key={item.id}
                      data-testid={`pr-testing-step-${itemIdx + 1}`}
                      className={`rounded-[2px] border transition-colors ${
                        isChecked
                          ? 'bg-emerald-950/30 border-emerald-400/40'
                          : 'bg-[#12151a] border-[#2c323e] hover:border-amber-400/45'
                      }`}
                    >
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={isChecked}
                        data-testid={`pr-testing-step-toggle-${itemIdx + 1}`}
                        onClick={() => {
                          AudioService.playUiClick('tap');
                          onToggleStep(item.id);
                        }}
                        className="w-full p-2.5 text-left flex items-start gap-2.5 cursor-pointer"
                      >
                        <span className="mt-0.5 shrink-0">
                          {isChecked ? (
                            <CheckSquare className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <Square className="w-4 h-4 text-amber-300/80" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-xs leading-relaxed ${
                              isChecked ? 'text-emerald-200/80 line-through' : 'text-[#eef1f6]'
                            }`}
                          >
                            {block.ordered && (
                              <span className="font-mono font-bold text-amber-300 mr-1.5 no-underline inline-block">
                                {itemIdx + 1}.
                              </span>
                            )}
                            <InlineMarkdown text={item.text} />
                          </div>
                          {renderSubItems(item.subItems)}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ol>
            );
          }

          const ListTag = block.ordered ? 'ol' : 'ul';
          return (
            <ListTag
              key={bIdx}
              className={`space-y-1.5 pl-4 ${
                block.ordered
                  ? 'list-decimal marker:text-amber-300 marker:font-mono marker:text-[11px]'
                  : 'list-disc marker:text-[#7c8494]'
              }`}
            >
              {block.items.map((item) => (
                <li key={item.id} className="text-xs text-[#dce0e8] leading-relaxed">
                  <InlineMarkdown text={item.text} />
                  {renderSubItems(item.subItems)}
                </li>
              ))}
            </ListTag>
          );
        }
        if (block.kind === 'details') {
          return (
            <details
              key={bIdx}
              data-testid="pr-preview-details-block"
              className="rounded-[2px] bg-[#0f1217] border border-[#2c303a] [&[open]>summary>svg]:rotate-90"
            >
              <summary className="px-2.5 py-1.5 text-xs font-semibold text-[#c5ccd9] hover:text-white cursor-pointer flex items-center gap-1.5 list-none">
                <ChevronRight
                  className="w-3.5 h-3.5 text-amber-300 transition-transform shrink-0"
                  aria-hidden="true"
                />
                <span>{block.summary}</span>
              </summary>
              <div className="px-2.5 pb-2.5 pt-1.5 border-t border-white/8">
                <MarkdownBlocks blocks={block.blocks} />
              </div>
            </details>
          );
        }
        return null;
      })}
    </div>
  );
};

function countChecklistItems(section: ParsedPrSection | null): number {
  if (!section) return 0;
  let total = 0;
  for (const block of section.blocks) {
    if (block.kind === 'list') {
      total += block.items.length;
    }
  }
  return total;
}

function formatUpdatedTimestamp(iso: string | null): string | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return null;
  try {
    return new Date(parsed).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export interface CapypediaPrPreviewViewProps {
  channelInfo: CapyGameReleaseChannelInfo;
  payload: CapyGamePrPreviewPayload | null;
  isLoading: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
  onNavigateEntry: (entryId: string) => void;
}

export const CapypediaPrPreviewView: React.FC<CapypediaPrPreviewViewProps> = ({
  channelInfo,
  payload,
  isLoading,
  isRefreshing,
  onRefresh,
  onNavigateEntry,
}) => {
  const prNumber = payload?.number ?? channelInfo.prNumber;
  const badgeLabel = channelInfo.badgeLabel ?? (prNumber ? `PR #${prNumber}` : 'PR Preview');
  const prUrl =
    payload?.htmlUrl ??
    resolveCapyGamePrUrl(prNumber) ??
    resolveCapyGameChannelUrl(channelInfo);
  const parsedDoc = useMemo(
    () => parsePrPreviewMarkdown(payload?.body ?? ''),
    [payload?.body]
  );

  const [checkedSteps, setCheckedSteps] = useState<ReadonlySet<string>>(() =>
    getCheckedPrTestingSteps(prNumber)
  );

  const totalTestingSteps = useMemo(
    () => countChecklistItems(parsedDoc.humanTestingSection),
    [parsedDoc.humanTestingSection]
  );

  const checkedTestingStepsCount = useMemo(() => {
    if (!parsedDoc.humanTestingSection) return 0;
    let count = 0;
    for (const block of parsedDoc.humanTestingSection.blocks) {
      if (block.kind !== 'list') continue;
      for (const item of block.items) {
        if (checkedSteps.has(item.id)) count++;
      }
    }
    return count;
  }, [parsedDoc.humanTestingSection, checkedSteps]);

  const handleToggleStep = (stepId: string) => {
    const next = toggleCheckedPrTestingStep(prNumber, stepId);
    setCheckedSteps(new Set(next));
  };

  const handleResetChecklist = () => {
    AudioService.playUiClick('tap');
    clearCheckedPrTestingSteps(prNumber);
    setCheckedSteps(new Set());
  };

  const updatedLabel = formatUpdatedTimestamp(payload?.updatedAt ?? null);
  const shortSha = payload?.headSha ? payload.headSha.slice(0, 7) : null;
  const prGitHubLinkLabel = prNumber ? `GitHub PR #${prNumber}` : 'GitHub PR';

  return (
    <div data-testid="capypedia-pr-preview-entry" className="space-y-3 select-text">
      {/* PR Hero Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-[#2b2e35]">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="w-11 h-11 rounded-[2px] bg-[#241b11] border border-[#b46d22]/70 flex items-center justify-center shrink-0">
            <GitPullRequest className="w-6 h-6 text-amber-300" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                data-testid="pr-preview-badge"
                className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/45"
              >
                {badgeLabel}
              </span>
              <button
                type="button"
                data-testid="pr-preview-version-label"
                title={`View Changelog (${formatAppVersionLabel()}) in Capypedia`}
                onClick={() => {
                  AudioService.playUiClick('tap');
                  onNavigateEntry(CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID);
                }}
                className="text-[11px] font-mono px-2 py-0.5 rounded bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 hover:text-sky-200 border border-sky-400/35 hover:border-sky-300/70 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
              >
                {formatAppVersionLabel()}
              </button>
              {payload?.draft && (
                <span className="text-[9.5px] font-mono uppercase px-1.5 py-0.5 rounded bg-zinc-700/60 text-zinc-300 border border-zinc-500/40">
                  Draft
                </span>
              )}
              {prUrl ? (
                <a
                  href={prUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="pr-preview-github-link"
                  onClick={() => AudioService.playUiClick('tap')}
                  className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded bg-[#241b11] hover:bg-[#332515] text-amber-200 hover:text-amber-100 border border-[#b46d22]/75 hover:border-amber-300/80 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                >
                  <span>{prGitHubLinkLabel}</span>
                  <ExternalLink className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                </a>
              ) : (
                payload?.source === 'build-snapshot' && (
                  <span
                    data-testid="pr-preview-source-badge"
                    className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-[#181c24] text-[#9aa4b5] border border-[#2f3542]"
                  >
                    Build snapshot
                  </span>
                )
              )}
            </div>
            <h2
              data-testid="capytorio-pedia-title"
              className="text-sm sm:text-base font-bold text-[#f4b054] mt-1 leading-snug break-words"
            >
              {payload?.title || channelInfo.branchLabel}
            </h2>
            {(payload?.headBranch || shortSha || updatedLabel) && (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10.5px] font-mono text-[#9aa0ac] mt-1">
                {payload?.headBranch && (
                  <span className="inline-flex items-center gap-1 text-[#c2c9d6]">
                    <GitBranch className="w-3 h-3 text-amber-300/80 shrink-0" aria-hidden="true" />
                    <span className="truncate max-w-[220px]">{payload.headBranch}</span>
                    {payload.baseBranch && (
                      <span className="text-[#7c8494]">→ {payload.baseBranch}</span>
                    )}
                  </span>
                )}
                {shortSha && <span>@{shortSha}</span>}
                {updatedLabel && <span>Updated {updatedLabel}</span>}
              </div>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="pr-preview-refresh-btn"
            disabled={isRefreshing || isLoading}
            onClick={() => {
              AudioService.playUiClick('tap');
              onRefresh();
            }}
            title="Fetch the latest PR description and testing instructions from GitHub"
            className={`h-7 px-2.5 rounded-[2px] text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 ${FACTORIO_BTN_IDLE}`}
          >
            <RefreshCw className={`w-3 h-3 text-sky-300 shrink-0 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            data-testid="pr-preview-open-changelog-btn"
            onClick={() => {
              AudioService.playUiClick('tap');
              onNavigateEntry(CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID);
            }}
            className={`h-7 px-2.5 rounded-[2px] text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 ${FACTORIO_BTN_IDLE}`}
          >
            <History className="w-3 h-3 text-amber-300 shrink-0" aria-hidden="true" />
            <span>Changelog</span>
          </button>
          <button
            type="button"
            data-testid="pr-preview-open-about-btn"
            onClick={() => {
              AudioService.playUiClick('tap');
              onNavigateEntry(CAPYPEDIA_ABOUT_ENTRY_ID);
            }}
            className={`h-7 px-2.5 rounded-[2px] text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 ${FACTORIO_BTN_IDLE}`}
          >
            <Info className="w-3 h-3 text-sky-400 shrink-0" aria-hidden="true" />
            <span>About</span>
          </button>
        </div>
      </div>

      {/* Loading state (only when no payload is cached yet) */}
      {isLoading && !payload && (
        <div
          data-testid="pr-preview-loading"
          className="p-3 rounded-[2px] bg-[#121418] border border-[#2c303a] text-xs text-[#a3aab7] flex items-center gap-2"
        >
          <RefreshCw className="w-3.5 h-3.5 text-amber-300 animate-spin shrink-0" />
          <span>Loading {badgeLabel} testing instructions...</span>
        </div>
      )}

      {/* Primary Section: Human Testing Checklist */}
      {parsedDoc.humanTestingSection ? (
        <section
          data-testid="pr-preview-human-testing-section"
          className="p-3 rounded-[2px] bg-emerald-950/15 border border-emerald-400/35 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
              <ClipboardCheck className="w-4 h-4 shrink-0" />
              <span>{parsedDoc.humanTestingSection.heading}</span>
            </h3>
            <div className="flex items-center gap-2">
              {totalTestingSteps > 0 && (
                <span
                  data-testid="pr-testing-progress-badge"
                  className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                    checkedTestingStepsCount === totalTestingSteps
                      ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200 font-bold'
                      : 'bg-[#12161d] border-[#2e3645] text-[#c3cad6]'
                  }`}
                >
                  {checkedTestingStepsCount} / {totalTestingSteps} checked
                </span>
              )}
              {checkedTestingStepsCount > 0 && (
                <button
                  type="button"
                  data-testid="pr-testing-reset-btn"
                  onClick={handleResetChecklist}
                  className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#1a1e26] hover:bg-[#252b36] border border-[#353c4a] text-[#b4bccb] cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>
          <MarkdownBlocks
            blocks={parsedDoc.humanTestingSection.blocks}
            interactiveChecklist
            checkedIds={checkedSteps}
            onToggleStep={handleToggleStep}
          />
        </section>
      ) : (
        !isLoading && (
          <section
            data-testid="pr-preview-no-testing-section"
            className="p-3 rounded-[2px] bg-[#161920] border border-amber-400/30 space-y-1.5"
          >
            <div className="text-xs font-semibold text-amber-200 flex items-center gap-1.5">
              <ClipboardCheck className="w-4 h-4 text-amber-300 shrink-0" />
              <span>Human Testing Instructions</span>
            </div>
            <p className="text-xs text-[#b5bcc9] leading-relaxed">
              {payload?.body?.trim()
                ? 'This PR description does not include a dedicated "Human Testing" section yet. Review the PR summary below or click Refresh after updating the PR on GitHub.'
                : `Could not load ${badgeLabel} testing instructions yet. Click Refresh to fetch from GitHub, or open the pull request directly.`}
            </p>
          </section>
        )
      )}

      {/* Summary Section */}
      {parsedDoc.summarySection && (
        <section
          data-testid="pr-preview-summary-section"
          className="p-3 rounded-[2px] bg-[#121418] border border-[#2c303a] space-y-2"
        >
          <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>{parsedDoc.summarySection.heading}</span>
          </h3>
          <MarkdownBlocks blocks={parsedDoc.summarySection.blocks} />
        </section>
      )}

      {/* Secondary PR Sections (e.g., Verification, Modified Files) */}
      {parsedDoc.otherSections.length > 0 && (
        <div className="space-y-2">
          {parsedDoc.otherSections.map((section) => {
            const defaultOpen =
              !parsedDoc.humanTestingSection && !parsedDoc.summarySection;
            return (
              <details
                key={section.id}
                open={defaultOpen}
                data-testid={`pr-preview-extra-${section.id}`}
                className="rounded-[2px] bg-[#121418] border border-[#2c303a] group"
              >
                <summary className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-[#c5ccd9] hover:text-white cursor-pointer flex items-center gap-1.5 list-none">
                  <ChevronRight
                    className="w-3.5 h-3.5 text-amber-300 transition-transform group-open:rotate-90 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{section.heading}</span>
                </summary>
                <div className="px-3 pb-3 pt-1 border-t border-white/8">
                  <MarkdownBlocks blocks={section.blocks} />
                </div>
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
};
