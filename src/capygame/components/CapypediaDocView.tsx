import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileCode2,
  FileText,
  History,
  Info,
  Scale,
  Search,
  X,
} from 'lucide-react';
import {
  resolveCapyGameDocGitHubUrl,
  resolveCapyGameReleaseChannel,
  resolveCapyGameRepoUrl,
} from '../config/appVersion';
import {
  CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID,
  CAPYPEDIA_PROJECT_DOCS,
  CAPYPEDIA_PROJECT_DOC_BY_ID,
  parseGitHubOwnerRepo,
  parseProjectDocMarkdown,
  resolveProjectDocEntryIdFromHref,
  sanitizeProjectDocMarkdown,
  slugifyDocHeading,
  type CapypediaProjectDocIconKind,
  type CapypediaProjectDocId,
  type DocBlockNode,
  type DocInlineNode,
} from '../engine/ProjectDocsCatalog';
import { loadProjectDocRawMarkdown } from '../engine/ProjectDocsLoader';
import { CAPYPEDIA_ABOUT_ENTRY_ID } from '@capytorio/CapytorioStateGuard';
import {
  expandExternalSearchTerms,
  matchesExpandedSearchTerms,
} from '@capytorio/core/CapytorioExternalIdCodec';
import { AudioService } from '../services/AudioService';

const FACTORIO_BTN_IDLE =
  'bg-[#2b2e35] hover:bg-[#393d46] border border-[#4a4f5b] border-b-[#14161a] border-r-[#14161a] text-[#e4e6eb]';

export interface CapypediaDocViewProps {
  docId: CapypediaProjectDocId;
  onNavigateEntry: (nextEntryId: string) => void;
}

export const ProjectDocIcon: React.FC<{
  docKind: CapypediaProjectDocIconKind;
  color: string;
  size: number;
  className?: string;
}> = ({ docKind, color, size, className = '' }) => {
  if (docKind === 'changelog') {
    return <History style={{ width: size, height: size, color }} className={className} />;
  }
  if (docKind === 'readme') {
    return <BookOpen style={{ width: size, height: size, color }} className={className} />;
  }
  if (docKind === 'legal') {
    return <Scale style={{ width: size, height: size, color }} className={className} />;
  }
  return <FileCode2 style={{ width: size, height: size, color }} className={className} />;
};

function resolveDocImageUrl(src: string, repoUrl: string): string | null {
  const clean = (src || '').trim();
  if (!clean) return null;
  if (/^https?:\/\//i.test(clean)) return clean;
  if (clean.startsWith('./docs/') || clean.startsWith('docs/')) {
    const parsed = parseGitHubOwnerRepo(repoUrl);
    if (!parsed) return null;
    const rel = clean.replace(/^\.?\//, '');
    return `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/main/${rel}`;
  }
  if (clean.startsWith('./assets/') || clean.startsWith('assets/')) {
    return clean.startsWith('./') ? clean : `./${clean}`;
  }
  return null;
}

const DocImage: React.FC<{ src: string; alt: string; repoUrl: string; compact?: boolean }> = ({
  src,
  alt,
  repoUrl,
  compact = false,
}) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src, repoUrl]);
  const resolved = resolveDocImageUrl(src, repoUrl);
  if (!resolved || failed) return null;
  return (
    <img
      src={resolved}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={
        compact
          ? 'w-full max-h-44 object-cover rounded-[2px] border border-[#2c303a] bg-[#0e1014]'
          : 'w-full max-h-64 object-cover rounded-[2px] border border-[#2c303a] bg-[#0e1014]'
      }
    />
  );
};

function inlineNodesToPlainText(nodes: DocInlineNode[]): string {
  let out = '';
  for (const node of nodes) {
    if (node.kind === 'text' || node.kind === 'code') {
      out += node.text;
    } else if (node.kind === 'badge') {
      out += node.label;
    } else if (node.kind === 'image') {
      out += node.alt;
    } else {
      out += inlineNodesToPlainText(node.children);
    }
  }
  return out;
}

function blockToPlainText(block: DocBlockNode): string {
  switch (block.kind) {
    case 'heading':
      return block.text;
    case 'paragraph':
      return inlineNodesToPlainText(block.inlines);
    case 'code':
      return block.code;
    case 'blockquote':
      return block.lines.map(inlineNodesToPlainText).join(' ');
    case 'list':
      return block.items.map((item) => inlineNodesToPlainText(item.inlines)).join(' ');
    case 'table':
      return [
        ...block.headers.map(inlineNodesToPlainText),
        ...block.rows.flatMap((row) => row.map(inlineNodesToPlainText)),
      ].join(' ');
    case 'figure':
      return `${block.alt} ${block.caption ?? ''}`;
    case 'hr':
      return '';
  }
}

export const CapypediaDocView: React.FC<CapypediaDocViewProps> = ({ docId, onNavigateEntry }) => {
  const spec = CAPYPEDIA_PROJECT_DOC_BY_ID.get(docId);
  const [rawMarkdown, setRawMarkdown] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filterText, setFilterText] = useState('');
  const [showSections, setShowSections] = useState(false);
  const [pendingScrollHeadingId, setPendingScrollHeadingId] = useState<string | null>(null);

  const channelInfo = useMemo(() => resolveCapyGameReleaseChannel(), []);
  const repoUrl = useMemo(() => resolveCapyGameRepoUrl(), []);
  const githubDocUrl = useMemo(
    () => (spec ? resolveCapyGameDocGitHubUrl(spec.repoRelPath, channelInfo) : repoUrl),
    [spec, channelInfo, repoUrl]
  );

  useEffect(() => {
    let cancelled = false;
    setRawMarkdown(null);
    setLoadError(null);
    setFilterText('');
    setShowSections(false);
    setPendingScrollHeadingId(null);

    loadProjectDocRawMarkdown(docId)
      .then((content) => {
        if (!cancelled) setRawMarkdown(content);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load documentation file.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [docId]);

  const parsedDoc = useMemo(() => {
    if (rawMarkdown === null) return null;
    const sanitized = sanitizeProjectDocMarkdown(rawMarkdown, {
      repoUrl,
      docKind: spec?.docKind,
    });
    return parseProjectDocMarkdown(sanitized);
  }, [rawMarkdown, repoUrl, spec?.docKind]);

  const sectionHeadings = useMemo(() => {
    if (!parsedDoc) return [];
    return parsedDoc.headings.filter((h) => h.level === 2);
  }, [parsedDoc]);

  const visibleBlocks = useMemo(() => {
    if (!parsedDoc) return [];
    const query = filterText.trim().toLowerCase();
    if (!query) return parsedDoc.blocks;

    // Group blocks into sections delimited by h2 headings so filtering a release or topic keeps its context
    const sections: DocBlockNode[][] = [];
    let current: DocBlockNode[] = [];
    for (const block of parsedDoc.blocks) {
      if (block.kind === 'heading' && block.level === 2 && current.length > 0) {
        sections.push(current);
        current = [block];
      } else {
        current.push(block);
      }
    }
    if (current.length > 0) sections.push(current);

    const expandedTerms = expandExternalSearchTerms(query);
    const matched: DocBlockNode[] = [];
    for (const section of sections) {
      const hasMatch = section.some((b) => {
        const plain = blockToPlainText(b);
        return (
          plain.toLowerCase().includes(query) ||
          (expandedTerms.length > 1 && matchesExpandedSearchTerms(plain, expandedTerms))
        );
      });
      if (hasMatch) {
        matched.push(...section);
      }
    }
    return matched;
  }, [parsedDoc, filterText]);

  const scrollToHeading = (headingId: string) => {
    if (typeof document === 'undefined') return;
    const directEl = document.getElementById(`capypedia-doc-${docId}-${headingId}`);
    const el =
      directEl ??
      document.getElementById(`capypedia-doc-${docId}-${slugifyDocHeading(headingId)}`);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  useEffect(() => {
    if (!pendingScrollHeadingId || filterText.trim().length > 0 || !parsedDoc) return;
    scrollToHeading(pendingScrollHeadingId);
    setPendingScrollHeadingId(null);
  }, [pendingScrollHeadingId, filterText, parsedDoc, docId]);

  const jumpToHeading = (headingId: string) => {
    if (filterText.trim().length > 0) {
      setFilterText('');
      setPendingScrollHeadingId(headingId);
      return;
    }
    scrollToHeading(headingId);
  };

  const renderLink = (
    href: string,
    children: React.ReactNode,
    key: string,
    isBadge = false
  ) => {
    const trimmedHref = (href || '').trim();
    const internalDocId = resolveProjectDocEntryIdFromHref(trimmedHref);
    const pillClass = isBadge
      ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] bg-[#16202e] hover:bg-[#1f2f45] border border-[#2f4d73] text-[10px] font-mono text-[#93c5fd] transition-colors mr-1.5 mb-1 cursor-pointer'
      : 'text-[#7dd3fc] hover:text-[#bae6fd] underline decoration-[#38bdf8]/45 underline-offset-2 transition-colors cursor-pointer inline-flex items-center gap-0.5';

    if (internalDocId) {
      return (
        <button
          key={key}
          type="button"
          onClick={() => {
            AudioService.playUiClick('tap');
            onNavigateEntry(internalDocId);
          }}
          className={pillClass}
        >
          {children}
        </button>
      );
    }

    if (trimmedHref.startsWith('#')) {
      const targetSlug = trimmedHref.slice(1).toLowerCase();
      return (
        <button
          key={key}
          type="button"
          onClick={() => {
            AudioService.playUiClick('tap');
            jumpToHeading(targetSlug);
          }}
          className={pillClass}
        >
          {children}
        </button>
      );
    }

    if (/^(?:javascript|data|vbscript):/i.test(trimmedHref)) {
      return <span key={key}>{children}</span>;
    }

    if (/^mailto:/i.test(trimmedHref)) {
      return (
        <a
          key={key}
          href={trimmedHref}
          onClick={() => AudioService.playUiClick('tap')}
          className={pillClass}
        >
          <span>{children}</span>
        </a>
      );
    }

    const safeHref = /^https?:\/\//i.test(trimmedHref)
      ? trimmedHref
      : resolveCapyGameDocGitHubUrl(trimmedHref, channelInfo);

    return (
      <a
        key={key}
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => AudioService.playUiClick('tap')}
        className={pillClass}
      >
        <span>{children}</span>
        <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-75" />
      </a>
    );
  };

  const renderInlines = (nodes: DocInlineNode[], keyPrefix: string): React.ReactNode =>
    nodes.map((node, idx) => {
      const key = `${keyPrefix}-${idx}`;
      switch (node.kind) {
        case 'text':
          return <React.Fragment key={key}>{node.text}</React.Fragment>;
        case 'code':
          return (
            <code
              key={key}
              className="px-1 py-[1px] rounded-[2px] bg-[#1d222c] border border-[#2f3644] text-[11px] font-mono text-[#fcd34d]"
            >
              {node.text}
            </code>
          );
        case 'strong':
          return (
            <strong key={key} className="font-semibold text-[#f3f5f9]">
              {renderInlines(node.children, key)}
            </strong>
          );
        case 'em':
          return (
            <em key={key} className="italic text-[#cbd2df]">
              {renderInlines(node.children, key)}
            </em>
          );
        case 'link':
          return renderLink(node.href, renderInlines(node.children, key), key, false);
        case 'badge':
          return renderLink(node.href, node.label, key, true);
        case 'image':
          return (
            <span key={key} className="block my-1.5">
              <DocImage src={node.src} alt={node.alt} repoUrl={repoUrl} compact />
            </span>
          );
      }
    });

  if (!spec) {
    return null;
  }

  return (
    <div
      data-testid="capypedia-doc-entry"
      data-doc-id={spec.id}
      className="space-y-3"
    >
      {/* Document Hero Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-[#2b2e35]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-[2px] bg-[#111317] border border-[#3c4049] flex items-center justify-center shrink-0">
            <ProjectDocIcon docKind={spec.docKind} color={spec.accentColor} size={24} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                data-testid="capytorio-pedia-title"
                className="text-sm sm:text-base font-bold text-[#f4b054] truncate"
              >
                {spec.title}
              </h2>
              <span className="px-1.5 py-0.5 rounded-[2px] bg-[#242832] border border-[#3b404d] text-[9.5px] font-mono text-[#b8bfcc]">
                {spec.repoRelPath}
              </span>
            </div>
            <p className="text-[11px] text-[#9aa0ac] mt-0.5">{spec.subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <a
            href={githubDocUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="capypedia-doc-github-link"
            onClick={() => AudioService.playUiClick('tap')}
            className="h-7 px-2.5 rounded-[2px] text-[10px] font-mono inline-flex items-center gap-1 bg-[#16202e] hover:bg-[#1e2d42] border border-[#2f4d73] text-[#93c5fd] transition-colors"
          >
            <FileText className="w-3 h-3 shrink-0" />
            <span>GitHub</span>
            <ExternalLink className="w-2.5 h-2.5 shrink-0" />
          </a>
          <button
            type="button"
            data-testid="doc-open-about-btn"
            onClick={() => {
              AudioService.playUiClick('tap');
              onNavigateEntry(CAPYPEDIA_ABOUT_ENTRY_ID);
            }}
            className={`h-7 px-2.5 rounded-[2px] text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1 shrink-0 ${FACTORIO_BTN_IDLE}`}
          >
            <Info className="w-3 h-3 text-sky-400 shrink-0" />
            <span>About</span>
          </button>
        </div>
      </div>

      {/* In-Doc Filter & Section Jump Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-[#8e95a2] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            data-testid="capypedia-doc-filter"
            placeholder={
              spec.id === CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID
                ? 'Filter releases, versions, or keywords (e.g. 1.49, Coal Power)...'
                : `Filter sections in ${spec.repoRelPath}...`
            }
            aria-label={`Filter ${spec.title}`}
            className="w-full h-7 pl-7 pr-6 rounded-[2px] bg-[#111317] border border-[#323640] focus:border-[#e58926] outline-none text-[11px] text-[#eef1f5] placeholder-[#6c7382]"
          />
          {filterText.length > 0 && (
            <button
              type="button"
              onClick={() => setFilterText('')}
              aria-label="Clear document filter"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#8e95a2] hover:text-[#eef1f5] cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {sectionHeadings.length >= 3 && (
          <button
            type="button"
            data-testid="capypedia-doc-sections-toggle"
            onClick={() => {
              AudioService.playUiClick('tap');
              setShowSections((prev) => !prev);
            }}
            className={`h-7 px-2.5 rounded-[2px] text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1 shrink-0 ${FACTORIO_BTN_IDLE}`}
          >
            <span>Sections ({sectionHeadings.length})</span>
            {showSections ? (
              <ChevronUp className="w-3 h-3 shrink-0" />
            ) : (
              <ChevronDown className="w-3 h-3 shrink-0" />
            )}
          </button>
        )}
      </div>

      {showSections && sectionHeadings.length > 0 && (
        <div
          data-testid="capypedia-doc-toc"
          className="p-2 rounded-[2px] bg-[#111317] border border-[#2c303a] flex flex-wrap gap-1 max-h-36 overflow-y-auto"
        >
          {sectionHeadings.map((h) => {
            const cleanLabel = h.text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[`*]/g, '');
            return (
              <button
                key={h.id}
                type="button"
                onClick={() => {
                  AudioService.playUiClick('tap');
                  jumpToHeading(h.id);
                }}
                className="px-2 py-0.5 rounded-[2px] bg-[#1b1f27] hover:bg-[#272d38] border border-[#323846] text-[10px] font-mono text-[#cdd4e0] cursor-pointer transition-colors"
              >
                {cleanLabel}
              </button>
            );
          })}
        </div>
      )}

      {/* Markdown Body */}
      {loadError ? (
        <div className="p-3 rounded-[2px] bg-rose-950/30 border border-rose-500/40 text-xs text-rose-200">
          Failed to load {spec.repoRelPath}: {loadError}
        </div>
      ) : !parsedDoc ? (
        <div
          data-testid="capypedia-doc-loading"
          className="p-3 rounded-[2px] bg-[#121418] border border-[#2c303a] text-xs text-[#9aa0ac] font-mono"
        >
          Loading {spec.repoRelPath}...
        </div>
      ) : visibleBlocks.length === 0 ? (
        <div className="p-4 rounded-[2px] bg-[#121418] border border-[#2c303a] text-xs text-[#9aa0ac] text-center">
          No sections in {spec.repoRelPath} match "{filterText}".
        </div>
      ) : (
        <div
          data-testid="capypedia-doc-content"
          className="p-3.5 rounded-[2px] bg-[#121418] border border-[#2c303a] space-y-2.5 text-xs text-[#dce0e8] leading-relaxed select-text"
        >
          {visibleBlocks.map((block, bIdx) => {
            const bKey = `${docId}-blk-${bIdx}`;
            switch (block.kind) {
              case 'heading': {
                const domId = `capypedia-doc-${docId}-${block.id}`;
                if (block.level === 1) {
                  return (
                    <h1
                      key={bKey}
                      id={domId}
                      className="text-base sm:text-lg font-bold text-[#f8c173] pb-1.5 border-b border-[#2b2e35]"
                    >
                      {renderInlines(block.inlines, bKey)}
                    </h1>
                  );
                }
                if (block.level === 2) {
                  return (
                    <h2
                      key={bKey}
                      id={domId}
                      className="text-sm font-bold text-[#f4b054] pt-2 pb-1 border-b border-white/8"
                    >
                      {renderInlines(block.inlines, bKey)}
                    </h2>
                  );
                }
                if (block.level === 3) {
                  return (
                    <h3
                      key={bKey}
                      id={domId}
                      className="text-xs sm:text-[13px] font-semibold text-[#93c5fd] pt-1.5"
                    >
                      {renderInlines(block.inlines, bKey)}
                    </h3>
                  );
                }
                return (
                  <h4
                    key={bKey}
                    id={domId}
                    className="text-xs font-semibold text-[#e4e6eb] pt-1"
                  >
                    {renderInlines(block.inlines, bKey)}
                  </h4>
                );
              }
              case 'paragraph':
                return (
                  <p key={bKey} className="text-xs text-[#dce0e8] leading-relaxed">
                    {renderInlines(block.inlines, bKey)}
                  </p>
                );
              case 'hr':
                return <hr key={bKey} className="border-t border-[#2b2e35] my-2" />;
              case 'code':
                return (
                  <pre
                    key={bKey}
                    className="p-2.5 rounded-[2px] bg-[#0c0e12] border border-[#2a2f3a] overflow-x-auto text-[11px] font-mono text-[#d4dbe8] leading-snug"
                  >
                    <code>{block.code}</code>
                  </pre>
                );
              case 'blockquote':
                return (
                  <blockquote
                    key={bKey}
                    className="pl-3 py-1.5 pr-2 rounded-[2px] bg-[#161b24] border-l-2 border-[#38bdf8] space-y-1 text-xs text-[#cdd4e0]"
                  >
                    {block.alertType && (
                      <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#7dd3fc]">
                        {block.alertType}
                      </div>
                    )}
                    {block.lines.map((lineInlines, lIdx) => (
                      <p key={`${bKey}-q-${lIdx}`}>{renderInlines(lineInlines, `${bKey}-q-${lIdx}`)}</p>
                    ))}
                  </blockquote>
                );
              case 'list': {
                const ListTag = block.ordered ? 'ol' : 'ul';
                return (
                  <ListTag
                    key={bKey}
                    className={
                      block.ordered
                        ? 'list-decimal pl-5 space-y-1 text-xs text-[#dce0e8]'
                        : 'list-disc pl-5 space-y-1 text-xs text-[#dce0e8]'
                    }
                  >
                    {block.items.map((item, iIdx) => (
                      <li
                        key={`${bKey}-li-${iIdx}`}
                        style={item.indent > 0 ? { marginLeft: `${item.indent * 14}px` } : undefined}
                        className="leading-relaxed"
                      >
                        {renderInlines(item.inlines, `${bKey}-li-${iIdx}`)}
                      </li>
                    ))}
                  </ListTag>
                );
              }
              case 'table':
                return (
                  <div key={bKey} className="overflow-x-auto rounded-[2px] border border-[#2c303a]">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="bg-[#1b1f27] border-b border-[#2c303a]">
                          {block.headers.map((hdr, hIdx) => (
                            <th
                              key={`${bKey}-th-${hIdx}`}
                              className="px-2.5 py-1.5 font-semibold text-[#f8c173] whitespace-nowrap"
                            >
                              {renderInlines(hdr, `${bKey}-th-${hIdx}`)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#252932]">
                        {block.rows.map((row, rIdx) => (
                          <tr key={`${bKey}-tr-${rIdx}`} className="bg-[#111317]/70">
                            {row.map((cell, cIdx) => (
                              <td
                                key={`${bKey}-td-${rIdx}-${cIdx}`}
                                className="px-2.5 py-1.5 align-top text-[#d4dbe8]"
                              >
                                {renderInlines(cell, `${bKey}-td-${rIdx}-${cIdx}`)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              case 'figure':
                return (
                  <figure
                    key={bKey}
                    className="p-2 rounded-[2px] bg-[#0f1116] border border-[#282d37] space-y-1.5"
                  >
                    <DocImage src={block.src} alt={block.alt} repoUrl={repoUrl} />
                    {(block.caption || block.alt) && (
                      <figcaption className="text-[11px] italic text-[#9aa0ac] text-center">
                        {block.caption || block.alt}
                      </figcaption>
                    )}
                  </figure>
                );
            }
          })}
        </div>
      )}

      {/* Quick Switcher for Other Project Docs */}
      <div className="p-2.5 rounded-[2px] bg-[#111317] border border-[#2b2e35] space-y-1.5">
        <div className="text-[10px] font-mono uppercase tracking-wider text-[#8e95a2]">
          Project Documentation
        </div>
        <div className="flex flex-wrap gap-1">
          {CAPYPEDIA_PROJECT_DOCS.map((doc) => {
            const isCurrent = doc.id === spec.id;
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => {
                  if (isCurrent) return;
                  AudioService.playUiClick('tap');
                  onNavigateEntry(doc.id);
                }}
                className={`px-2 py-0.5 rounded-[2px] text-[10px] font-mono cursor-pointer border transition-colors ${
                  isCurrent
                    ? 'bg-[#3c2a14] border-[#e58926] text-[#ffe4b5] font-bold'
                    : 'bg-[#1a1d24] hover:bg-[#252a34] border-[#323640] text-[#cbd2df]'
                }`}
              >
                {doc.shortName}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
