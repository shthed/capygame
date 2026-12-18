import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bug,
  Check,
  ChevronRight,
  ClipboardCheck,
  Cpu,
  Droplets,
  ExternalLink,
  Factory,
  FileText,
  FlaskConical,
  GitPullRequest,
  Globe,
  GraduationCap,
  Hammer,
  Info,
  MessageSquare,
  PawPrint,
  Play,
  Search,
  Settings as SettingsIcon,
  Shield,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  formatAppVersionLabel,
  resolveCapyGameChannelUrl,
  resolveCapyGameReleaseChannel,
} from '../../config/appVersion';
import {
  CAPYTORIO_ALL_RECIPES,
  CAPYTORIO_RECIPES,
  ensureCapytorioCatalogLoaded,
  getCapytorioFluidSpec,
  getCapytorioItemMeta,
  getCapytorioLuaCatalogInfo,
  isCapytorioCatalogHydrated,
  resolveCapytorioItemShape,
  subscribeCapytorioLuaChanges,
  type CapytorioCatalogStatus,
  type CapytorioLuaCatalogInfo,
  type CapytorioRecipeSpec,
  type CapytorioTechId,
} from '../core/CapytorioData';
import type {
  CapytorioTileInspection,
  CapytorioUiSnapshot,
} from '../sim/CapytorioFactoryEngine';
import {
  CAPYPEDIA_ABOUT_ENTRY_ID,
  CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID,
  CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID,
  CAPYPEDIA_DOC_README_ENTRY_ID,
  CAPYPEDIA_PR_PREVIEW_ENTRY_ID,
  CAPYPEDIA_TUTORIALS_ENTRY_ID,
  FACTORIO_WIKI_BASE_URL,
  FACTORIOPEDIA_ONLINE_BASE_URL,
  WUBE_FACTORIO_DATA_REPO_URL,
  WUBE_FACTORIO_DATA_TAG,
  buildCapytorioPediaCatalog,
  filterCapytorioPediaCatalog,
  getCapytorioPediaEntry,
  type CapytorioPediaCategory,
  type CapytorioPediaEntry,
} from '../core/CapytorioPedia';
import {
  CAPYPEDIA_DOC_CAPYTORIO_ENTRY_ID,
  CAPYPEDIA_DOC_GAME_ENTRY_ID,
  CAPYPEDIA_PROJECT_DOCS,
} from '../../engine/ProjectDocsCatalog';
import {
  getCachedPrPreviewPayload,
  loadPrPreviewPayload,
  type CapyGamePrPreviewPayload,
} from '../../engine/PrPreviewService';
import {
  CAPYGAME_BUG_REPORT_URL,
  CAPYGAME_OTHER_TUTORIALS,
  CAPYGAME_OVERVIEW_COPY,
  CAPYTORIO_ATTRIBUTION_COPY,
  CAPYTORIO_TUTORIALS,
  type CapyTutorial,
} from '../../engine/TutorialCatalog';
import {
  canRequestProgrammaticFocus,
  readDocumentFocusState,
  shouldRunDeferredSearchFocus,
} from '../../engine/FocusGuard';
import { AudioService } from '../../services/AudioService';
import { CapypediaDocView, ProjectDocIcon } from '../../components/CapypediaDocView';
import { CapypediaPrPreviewView } from '../../components/CapypediaPrPreviewView';
import {
  CapytorioItemIcon,
  CapytorioMachineIcon,
  CapytorioWorldIcon,
} from './CapytorioSlotIcon';

const LazySimLabPediaView = React.lazy(() => import('../simlab/ui/SimLabPediaView'));

const CAPYTORIO_PANEL_FRAME =
  'rounded-[3px] bg-[#1f2126] border-2 border-[#3c4049] border-t-[#545966] border-l-[#4c515c] border-b-[#111216] border-r-[#111216] shadow-[0_18px_48px_rgba(0,0,0,0.72)]';

const CAPYTORIO_HEADER_BAR =
  'px-3 py-1.5 bg-[#2c2f36] border-b-2 border-[#121317] flex items-center justify-between gap-2';

const CAPYTORIO_WELL =
  'rounded-[2px] bg-[#16181c] border border-[#0b0c0e] border-b-[#353942] border-r-[#353942]';

const CAPYTORIO_BTN_IDLE =
  'bg-[#2b2e35] hover:bg-[#393d46] border border-[#4a4f5b] border-b-[#14161a] border-r-[#14161a] text-[#e4e6eb]';

const CAPYTORIO_BTN_ACTIVE =
  'bg-[#e58926] hover:bg-[#ef9837] border border-[#f8c173] border-b-[#8b4f0f] border-r-[#8b4f0f] text-[#151618] font-bold';

const CATEGORY_FILTERS: Array<{ id: 'all' | CapytorioPediaCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'guide', label: 'Guide' },
  { id: 'docs', label: 'Docs' },
  { id: 'buildings', label: 'Buildings' },
  { id: 'logistics', label: 'Logistics' },
  { id: 'resources', label: 'Ores' },
  { id: 'fluids', label: 'Fluids' },
  { id: 'intermediates', label: 'Parts' },
  { id: 'science', label: 'Science' },
  { id: 'tech', label: 'Tech' },
  { id: 'planets', label: 'Planets' },
  { id: 'quality', label: 'Quality' },
  { id: 'factions', label: 'Sausage Dogs' },
  { id: 'world', label: 'World' },
];

function resolveStationDisplay(rec: CapytorioRecipeSpec): { id: string; label: string } {
  const cat = rec.craftingCategory ?? '';
  if (rec.station === 'furnace' || cat === 'smelting') return { id: 'electric_furnace', label: 'Furnace' };
  if (cat === 'oil-processing') return { id: 'oil_refinery', label: 'Oil refinery' };
  if (cat === 'chemistry') return { id: 'chemical_plant', label: 'Chemical plant' };
  if (cat === 'centrifuging') return { id: 'centrifuge', label: 'Centrifuge' };
  if (cat === 'recycling') return { id: 'recycler', label: 'Recycler' };
  if (cat === 'metallurgy' || cat === 'metallurgy-or-assembling' || cat === 'crafting-with-fluid-or-metallurgy') {
    return { id: 'foundry', label: 'Foundry' };
  }
  if (cat === 'electromagnetics' || cat === 'electronics' || cat === 'electronics-or-assembling') {
    return { id: 'electromagnetic_plant', label: 'EM plant' };
  }
  if (cat === 'organic' || cat === 'organic-or-hand-crafting' || cat === 'organic-or-assembling') {
    return { id: 'biochamber', label: 'Biochamber' };
  }
  if (cat === 'cryogenics' || cat === 'chemistry-or-cryogenics' || cat === 'cryogenics-or-assembling') {
    return { id: 'cryogenic_plant', label: 'Cryo plant' };
  }
  if (cat === 'crushing') return { id: 'crusher', label: 'Crusher' };
  if (cat === 'rocket-building') return { id: 'rocket_silo', label: 'Rocket silo' };
  return { id: 'assembling_machine_1', label: 'Assembling machine' };
}

const StatusBadge: React.FC<{ status?: CapytorioCatalogStatus; compact?: boolean }> = ({
  status,
  compact = false,
}) => {
  if (!status) return null;
  const isLive = status === 'live';
  return (
    <span
      data-testid={compact ? undefined : `capypedia-status-${status}`}
      className={`${
        compact ? 'px-1 py-[1px] text-[8px]' : 'px-1.5 py-0.5 text-[9px]'
      } rounded-[2px] font-mono uppercase tracking-wider border shrink-0 ${
        isLive
          ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
          : 'bg-violet-500/15 border-violet-400/40 text-violet-300'
      }`}
    >
      {isLive ? 'Live' : 'Upcoming'}
    </span>
  );
};

export interface CapytorioPediaViewProps {
  entryId: string;
  initialCategoryFilter?: 'all' | CapytorioPediaCategory;
  onCategoryFilterChange?: (nextCategory: 'all' | CapytorioPediaCategory) => void;
  contextInfo?: CapytorioTileInspection | null;
  snap?: CapytorioUiSnapshot | null;
  luaCatalogInfo?: CapytorioLuaCatalogInfo;
  searchFocusNonce?: number;
  isCapytorioMode?: boolean;
  initialSimLabSuiteId?: string | null;
  onNavigateEntry: (nextEntryId: string) => void;
  onClose: () => void;
  onSelectTool?: (toolId: string, promoteToRecent?: boolean) => void;
  onCraftRecipe?: (recipeId: string, count: number, autoEquipResult?: boolean) => void;
  onSelectTech?: (techId: CapytorioTechId) => void;
  onStartTutorial?: (tutorial: CapyTutorial) => void;
  onWatchSimLabTest?: (suiteId: string, testIdOrSlug: string) => void;
  onPlaySimLabPlaylist?: (suiteId: string) => void;
  onOpenSettings?: () => void;
  onOpenFeedback?: () => void;
  onOpenPrivacy?: () => void;
  onOpenTerms?: () => void;
}

const EntryIconView: React.FC<{
  icon: CapytorioPediaEntry['icon'];
  size: number;
  className?: string;
}> = ({ icon, size, className = '' }) => {
  if (icon.kind === 'about') {
    return <Info style={{ width: size, height: size, color: icon.color }} className={className} />;
  }
  if (icon.kind === 'pr_preview') {
    return (
      <GitPullRequest
        style={{ width: size, height: size, color: icon.color }}
        className={className}
      />
    );
  }
  if (icon.kind === 'simlab') {
    return (
      <FlaskConical
        style={{ width: size, height: size, color: icon.color }}
        className={className}
      />
    );
  }
  if (icon.kind === 'tutorials') {
    return (
      <GraduationCap
        style={{ width: size, height: size, color: icon.color }}
        className={className}
      />
    );
  }
  if (icon.kind === 'doc') {
    return (
      <ProjectDocIcon
        docKind={icon.docKind}
        color={icon.color}
        size={size}
        className={className}
      />
    );
  }
  if (icon.kind === 'fluid') {
    if (icon.fluidId) {
      return (
        <CapytorioItemIcon
          itemId={icon.fluidId}
          shape="flask"
          color={icon.color}
          size={size}
          className={className}
        />
      );
    }
    return <Droplets style={{ width: size, height: size, color: icon.color }} className={className} />;
  }
  if (icon.kind === 'planet') {
    return <Globe style={{ width: size, height: size, color: icon.color }} className={className} />;
  }
  if (icon.kind === 'quality') {
    return <Sparkles style={{ width: size, height: size, color: icon.color }} className={className} />;
  }
  if (icon.kind === 'faction') {
    return <PawPrint style={{ width: size, height: size, color: icon.color }} className={className} />;
  }
  if (icon.kind === 'machine') {
    return (
      <CapytorioMachineIcon
        machineType={icon.machineType}
        variantItemId={icon.variantItemId}
        color={icon.color}
        size={size}
        className={className}
      />
    );
  }
  if (icon.kind === 'item') {
    return (
      <CapytorioItemIcon
        itemId={icon.itemId}
        shape={icon.shape}
        color={icon.color}
        size={size}
        className={className}
      />
    );
  }
  if (icon.kind === 'world') {
    return <CapytorioWorldIcon kind={icon.worldKind} size={size} className={className} />;
  }
  return <FlaskConical style={{ width: size, height: size, color: icon.color }} className={className} />;
};

export const CapytorioPediaView: React.FC<CapytorioPediaViewProps> = React.memo(({
  entryId,
  initialCategoryFilter = 'all',
  onCategoryFilterChange,
  contextInfo = null,
  snap = null,
  luaCatalogInfo,
  searchFocusNonce = 0,
  isCapytorioMode = false,
  initialSimLabSuiteId = null,
  onNavigateEntry,
  onClose,
  onSelectTool,
  onCraftRecipe,
  onSelectTech,
  onStartTutorial,
  onWatchSimLabTest,
  onPlaySimLabPlaylist,
  onOpenSettings,
  onOpenFeedback,
  onOpenPrivacy,
  onOpenTerms,
}) => {
  const effectiveEntryId =
    typeof entryId === 'string' && entryId.trim().length > 0
      ? entryId.trim()
      : CAPYPEDIA_ABOUT_ENTRY_ID;

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | CapytorioPediaCategory>(
    initialCategoryFilter
  );
  const [statusFilter, setStatusFilter] = useState<'all' | CapytorioCatalogStatus>('all');
  const [localCatalogVersion, setLocalCatalogVersion] = useState<number>(
    () => getCapytorioLuaCatalogInfo().version
  );
  const [isHydratingCatalog, setIsHydratingCatalog] = useState<boolean>(
    () => !isCapytorioCatalogHydrated()
  );

  // Self-bootstrap the lazy 10-pack .lua catalog if Capypedia opens directly from Infinite Zoom or Forest
  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeCapytorioLuaChanges((info) => {
      if (!active) return;
      setLocalCatalogVersion(info.version);
      setIsHydratingCatalog(!info.hydrated);
    });
    if (!isCapytorioCatalogHydrated()) {
      setIsHydratingCatalog(true);
      void ensureCapytorioCatalogLoaded().then((info) => {
        if (!active) return;
        setLocalCatalogVersion(info.version);
        setIsHydratingCatalog(false);
      });
    } else {
      setIsHydratingCatalog(false);
    }
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handleCategoryFilterSelect = (nextCategory: 'all' | CapytorioPediaCategory) => {
    setCategoryFilter(nextCategory);
    onCategoryFilterChange?.(nextCategory);
  };
  const [mobileShowIndex, setMobileShowIndex] = useState(false);
  const [history, setHistory] = useState<string[]>([effectiveEntryId]);
  const [historyCursor, setHistoryCursor] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const releaseChannel = useMemo(() => resolveCapyGameReleaseChannel(), []);
  const isPrPreviewRelease = releaseChannel.channel === 'preview';
  const [prPreviewPayload, setPrPreviewPayload] = useState<CapyGamePrPreviewPayload | null>(() =>
    isPrPreviewRelease ? getCachedPrPreviewPayload(releaseChannel) : null
  );
  const [isLoadingPrPreview, setIsLoadingPrPreview] = useState<boolean>(
    () => isPrPreviewRelease && !getCachedPrPreviewPayload(releaseChannel)
  );
  const [isRefreshingPrPreview, setIsRefreshingPrPreview] = useState<boolean>(false);

  // Fetch PR preview metadata (./pr-preview.json + silent GitHub freshness check) strictly on PR preview builds
  useEffect(() => {
    if (!isPrPreviewRelease) return;
    let active = true;
    const isViewingPrEntry = effectiveEntryId === CAPYPEDIA_PR_PREVIEW_ENTRY_ID;
    if (!prPreviewPayload) {
      setIsLoadingPrPreview(true);
    }
    void loadPrPreviewPayload(releaseChannel, {
      checkLiveUpdate: isViewingPrEntry,
    }).then((loaded) => {
      if (!active) return;
      if (loaded) setPrPreviewPayload(loaded);
      setIsLoadingPrPreview(false);
    });
    return () => {
      active = false;
    };
  }, [isPrPreviewRelease, releaseChannel, effectiveEntryId]);

  const handleRefreshPrPreview = () => {
    if (!isPrPreviewRelease || isRefreshingPrPreview) return;
    setIsRefreshingPrPreview(true);
    void loadPrPreviewPayload(releaseChannel, { forceRefresh: true })
      .then((loaded) => {
        if (loaded) setPrPreviewPayload(loaded);
      })
      .finally(() => {
        setIsRefreshingPrPreview(false);
      });
  };

  const catalogVersion = Math.max(luaCatalogInfo?.version ?? 0, localCatalogVersion);
  const catalog = useMemo(
    () =>
      buildCapytorioPediaCatalog(
        isPrPreviewRelease
          ? {
              prPreview: {
                prNumber: prPreviewPayload?.number ?? releaseChannel.prNumber,
                badgeLabel: releaseChannel.badgeLabel ?? 'PR Preview',
                branchLabel: releaseChannel.branchLabel,
                versionLabel: formatAppVersionLabel(),
                title: prPreviewPayload?.title ?? null,
                body: prPreviewPayload?.body ?? null,
                headBranch: prPreviewPayload?.headBranch ?? null,
              },
            }
          : undefined
      ),
    [catalogVersion, isPrPreviewRelease, releaseChannel, prPreviewPayload]
  );

  // Push externally selected entryIds (e.g., new Alt+Left-Click or About -> Tutorials link) into history stack
  useEffect(() => {
    setHistory((prev) => {
      if (prev[historyCursor] === effectiveEntryId) return prev;
      const truncated = prev.slice(0, historyCursor + 1);
      const next = [...truncated, effectiveEntryId].slice(-40);
      setHistoryCursor(next.length - 1);
      return next;
    });
    setMobileShowIndex(false);
  }, [effectiveEntryId]);

  const lastHandledSearchFocusNonceRef = useRef<number>(searchFocusNonce);

  useEffect(() => {
    const docFocus = readDocumentFocusState();
    if (
      !shouldRunDeferredSearchFocus(searchFocusNonce, lastHandledSearchFocusNonceRef.current, {
        hasWindowFocus: docFocus.documentHasFocus,
        documentHasFocus: docFocus.documentHasFocus,
        visibilityState: docFocus.visibilityState,
      })
    ) {
      lastHandledSearchFocusNonceRef.current = searchFocusNonce;
      return;
    }
    lastHandledSearchFocusNonceRef.current = searchFocusNonce;
    setMobileShowIndex(true);
    searchInputRef.current?.focus();
    searchInputRef.current?.select();
    const rafId = requestAnimationFrame(() => {
      const latestFocus = readDocumentFocusState();
      if (
        !canRequestProgrammaticFocus({
          hasWindowFocus: latestFocus.documentHasFocus,
          documentHasFocus: latestFocus.documentHasFocus,
          visibilityState: latestFocus.visibilityState,
        })
      ) {
        return;
      }
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    });
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [searchFocusNonce]);

  const entry = useMemo(
    () => getCapytorioPediaEntry(effectiveEntryId, catalog),
    [effectiveEntryId, catalog]
  );

  const pediaSearchActive = searchQuery.trim().length > 0;

  const filteredCatalog = useMemo(
    () =>
      filterCapytorioPediaCatalog(catalog, {
        categoryFilter,
        statusFilter,
        searchQuery,
      }),
    [catalog, categoryFilter, statusFilter, searchQuery]
  );

  const jumpTo = (targetId: string) => {
    onNavigateEntry(targetId);
    setMobileShowIndex(false);
  };

  const canGoBack = historyCursor > 0;
  const canGoForward = historyCursor < history.length - 1;

  const goBack = () => {
    if (!canGoBack) return;
    const nextIdx = historyCursor - 1;
    setHistoryCursor(nextIdx);
    onNavigateEntry(history[nextIdx]);
  };

  const goForward = () => {
    if (!canGoForward) return;
    const nextIdx = historyCursor + 1;
    setHistoryCursor(nextIdx);
    onNavigateEntry(history[nextIdx]);
  };

  // Owned pocket count for current entry (only when Capytorio snapshot is active)
  const ownedCount = (() => {
    if (!entry || !snap) return 0;
    const lookupId = entry.itemId ?? entry.placeableToolId;
    if (lookupId) {
      return snap.pocketItems[lookupId] ?? 0;
    }
    return 0;
  })();

  const firstPocketCraftableRecipe = snap
    ? entry?.producedByRecipes.find(
        (r) => r.pocketCraftable && snap.unlockedRecipes.includes(r.id)
      )
    : undefined;
  const canCraftRecipe =
    Boolean(snap && onCraftRecipe) &&
    firstPocketCraftableRecipe !== undefined &&
    firstPocketCraftableRecipe.ingredients.every(
      (i) => (snap?.pocketItems[i.item] ?? 0) >= i.count
    );

  // Scanned contextual entities from Alt+Click tile (cargo on belt, ore under drill, active recipe, ground drops)
  const tileContextLinks = useMemo(() => {
    if (!contextInfo || entry?.kind === 'about' || entry?.kind === 'tutorials') return [];
    const links: Array<{ pediaId: string; label: string; tag: string }> = [];
    const pushed = new Set<string>();
    const addLink = (pediaId: string, label: string, tag: string) => {
      if (pushed.has(`${tag}:${pediaId}`)) return;
      pushed.add(`${tag}:${pediaId}`);
      links.push({ pediaId, label, tag });
    };

    if (contextInfo.machine) {
      const m = contextInfo.machine;
      addLink(m.variantItemId ?? m.type, m.name, 'Building');
      for (const bi of m.beltItemsByType) {
        addLink(bi.item, `${getCapytorioItemMeta(bi.item).name} ×${bi.count}`, 'On Belt');
      }
      if (m.holdingItem) {
        addLink(m.holdingItem, getCapytorioItemMeta(m.holdingItem).name, 'Holding');
      }
      if (m.recipeId) {
        const recList = CAPYTORIO_ALL_RECIPES.length > 0 ? CAPYTORIO_ALL_RECIPES : CAPYTORIO_RECIPES;
        const rec = recList.find((r) => r.id === m.recipeId);
        if (rec) {
          addLink(rec.result, `${rec.name}`, 'Recipe');
        }
      }
    }
    if (contextInfo.resource) {
      addLink(
        contextInfo.resource.id,
        `${contextInfo.resource.name} (${contextInfo.resource.remaining.toLocaleString()})`,
        contextInfo.machine ? 'Underneath' : 'Ore'
      );
    }
    if (contextInfo.tree) {
      addLink('world:tree', contextInfo.tree.name, 'Flora');
      addLink('wood', 'Wood (+3)', 'Yield');
      addLink('orange', 'Fresh orange (+1 bonus)', 'Yield');
    }
    for (const sp of contextInfo.spilledItems) {
      addLink(sp.item, `${getCapytorioItemMeta(sp.item).name} ×${sp.count}`, 'Floor');
    }
    if (contextInfo.isBeacon) {
      addLink('world:beacon', 'Landing Pad', 'Base Hub');
    }
    return links;
  }, [contextInfo, entry?.kind]);

  const renderRecipeCard = (rec: CapytorioRecipeSpec, keyPrefix: string) => {
    const outFluid = getCapytorioFluidSpec(rec.result);
    const outMeta = getCapytorioItemMeta(rec.result);
    const outShape = outMeta.shape ?? resolveCapytorioItemShape(outMeta.id, outMeta.category);
    const station = resolveStationDisplay(rec);
    const techId = rec.requiredTechId;
    const isUnlocked = Boolean(snap?.unlockedRecipes.includes(rec.id));
    const hasMultiOutputs =
      (rec.solidResults && rec.solidResults.length > 1) ||
      (rec.fluidResults && rec.fluidResults.length > 0 && (rec.solidResults?.length ?? 0) > 0) ||
      (rec.fluidResults && rec.fluidResults.length > 1) ||
      Boolean(rec.solidResults?.some((sr) => sr.probability !== undefined));

    return (
      <div
        key={`${keyPrefix}-${rec.id}`}
        data-testid={`capypedia-recipe-card-${rec.id}`}
        className="p-2 rounded-[2px] bg-[#121418] border border-[#2c303a] space-y-1.5 text-[10px]"
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => jumpTo(rec.result)}
            className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer hover:text-[#f4b054]"
          >
            {outFluid ? (
              <CapytorioItemIcon itemId={outFluid.id} shape="flask" color={outFluid.cssColor} size={18} className="shrink-0" />
            ) : (
              <CapytorioItemIcon itemId={outMeta.id} shape={outShape} color={outMeta.cssColor} size={18} className="shrink-0" />
            )}
            <span className="font-bold text-[#eef1f5] truncate">
              {rec.name}
              {!hasMultiOutputs ? ` ×${rec.resultCount}` : ''}
            </span>
          </button>
          <div className="flex items-center gap-1 shrink-0">
            {rec.synthesizedKind && (
              <span className="px-1 py-[1px] rounded-[2px] bg-[#1e2430] border border-[#364155] text-[8px] font-mono uppercase text-[#93c5fd]">
                {rec.synthesizedKind}
              </span>
            )}
            <span className="font-mono text-[9px] text-[#9aa0ac]">
              {rec.craftTimeSec}s
            </span>
          </div>
        </div>

        {/* Inputs: Solid + Fluid */}
        <div className="flex flex-wrap items-center gap-1">
          {rec.ingredients.map((ing) => {
            const ingMeta = getCapytorioItemMeta(ing.item);
            const ingShape = ingMeta.shape ?? resolveCapytorioItemShape(ingMeta.id, ingMeta.category);
            return (
              <button
                key={`s-${ing.item}`}
                type="button"
                onClick={() => jumpTo(ing.item)}
                title={`Open ${ingMeta.name} in Capypedia`}
                className="px-1.5 py-0.5 rounded-[2px] bg-[#1d2027] hover:bg-[#2a2f3a] border border-[#3a3f4b] flex items-center gap-1 text-[9.5px] font-mono cursor-pointer"
              >
                <CapytorioItemIcon itemId={ingMeta.id} shape={ingShape} color={ingMeta.cssColor} size={14} />
                <span className="text-[#dce0e8]">
                  {ing.count}× {ingMeta.shortName}
                </span>
              </button>
            );
          })}
          {rec.fluidIngredients?.map((fIng) => {
            const fSpec = getCapytorioFluidSpec(fIng.fluid);
            const fColor = fSpec?.cssColor ?? '#38bdf8';
            const fName = fSpec?.shortName ?? fIng.fluid.replace(/_/g, ' ');
            return (
              <button
                key={`f-${fIng.fluid}`}
                type="button"
                onClick={() => jumpTo(fIng.fluid)}
                title={`Open ${fSpec?.name ?? fIng.fluid} in Capypedia`}
                className="px-1.5 py-0.5 rounded-[2px] bg-[#14202c] hover:bg-[#1c2e40] border border-[#2a4a66] flex items-center gap-1 text-[9.5px] font-mono cursor-pointer"
              >
                <CapytorioItemIcon itemId={fIng.fluid} shape="flask" color={fColor} size={14} />
                <span className="text-[#bae6fd]">
                  {fIng.amount} {fName}
                </span>
              </button>
            );
          })}
          <span className="text-[#7e8594] font-mono px-0.5">→</span>
          {/* Multi-output / Fluid / Probability Results */}
          {hasMultiOutputs && (
            <>
              {rec.solidResults?.slice(0, 12).map((sr, sIdx) => {
                const srMeta = getCapytorioItemMeta(sr.item);
                const srShape = srMeta.shape ?? resolveCapytorioItemShape(srMeta.id, srMeta.category);
                const pct =
                  sr.probability !== undefined && sr.probability < 0.999
                    ? ` (${Math.round(sr.probability * 100)}%)`
                    : '';
                return (
                  <button
                    key={`sr-${sr.item}-${sIdx}`}
                    type="button"
                    onClick={() => jumpTo(sr.item)}
                    className="px-1.5 py-0.5 rounded-[2px] bg-[#1a221d] hover:bg-[#243228] border border-[#35503d] flex items-center gap-1 text-[9px] font-mono cursor-pointer"
                  >
                    <CapytorioItemIcon itemId={srMeta.id} shape={srShape} color={srMeta.cssColor} size={13} />
                    <span className="text-[#dcfce7]">
                      {sr.count}× {srMeta.shortName}{pct}
                    </span>
                  </button>
                );
              })}
              {rec.fluidResults?.map((fr) => {
                const frSpec = getCapytorioFluidSpec(fr.fluid);
                const frColor = frSpec?.cssColor ?? '#38bdf8';
                const frName = frSpec?.shortName ?? fr.fluid.replace(/_/g, ' ');
                return (
                  <button
                    key={`fr-${fr.fluid}`}
                    type="button"
                    onClick={() => jumpTo(fr.fluid)}
                    className="px-1.5 py-0.5 rounded-[2px] bg-[#132633] hover:bg-[#1a3447] border border-[#2d5b7a] flex items-center gap-1 text-[9px] font-mono cursor-pointer"
                  >
                    <CapytorioItemIcon itemId={fr.fluid} shape="flask" color={frColor} size={13} />
                    <span className="text-[#bae6fd]">
                      {fr.amount} {frName}{fr.temperature !== undefined ? ` @${fr.temperature}°C` : ''}
                    </span>
                  </button>
                );
              })}
            </>
          )}
          <button
            type="button"
            onClick={() => jumpTo(station.id)}
            className="px-1.5 py-0.5 rounded-[2px] bg-[#1a2230] hover:bg-[#253247] border border-[#334863] text-[#93c5fd] text-[9px] font-mono cursor-pointer"
          >
            {station.label}
          </button>
          {techId && (
            <button
              type="button"
              onClick={() => jumpTo(`tech:${techId}`)}
              className={`px-1.5 py-0.5 rounded-[2px] border text-[9px] font-mono cursor-pointer ${
                isUnlocked
                  ? 'bg-[#17281a] border-[#45b649]/60 text-[#86ef92]'
                  : 'bg-[#2a1f2d] border-[#a855f7]/60 text-[#d8b4fe]'
              }`}
            >
              Tech: {techId.replace(/_/g, ' ')}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      data-testid="capytorio-drawer-pedia"
      role="dialog"
      aria-label="Capypedia Encyclopedia and Help"
      onClick={(e) => e.stopPropagation()}
      className={`${CAPYTORIO_PANEL_FRAME} w-full max-w-[960px] h-full max-h-[86vh] sm:max-h-[82vh] flex flex-col overflow-hidden text-[#e6e8ec]`}
    >
      {/* HEADER */}
      <div className={`${CAPYTORIO_HEADER_BAR} flex-wrap shrink-0`}>
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            data-testid="capytorio-pedia-back-btn"
            disabled={!canGoBack}
            onClick={goBack}
            title="Previous entry"
            aria-label="Back"
            className={`w-6 h-6 rounded-[2px] flex items-center justify-center shrink-0 ${
              canGoBack
                ? `${CAPYTORIO_BTN_IDLE} cursor-pointer`
                : 'bg-[#1d1f24] border border-[#2d3038] text-[#555a66] cursor-not-allowed'
            }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="capytorio-pedia-fwd-btn"
            disabled={!canGoForward}
            onClick={goForward}
            title="Next entry"
            aria-label="Forward"
            className={`w-6 h-6 rounded-[2px] flex items-center justify-center shrink-0 ${
              canGoForward
                ? `${CAPYTORIO_BTN_IDLE} cursor-pointer`
                : 'bg-[#1d1f24] border border-[#2d3038] text-[#555a66] cursor-not-allowed'
            }`}
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          <BookOpen className="w-4 h-4 text-[#f4b054] shrink-0 ml-1" />
          <span className="text-xs font-bold tracking-wider uppercase text-[#f4b054] whitespace-nowrap">
            Capypedia
          </span>
          {isCapytorioMode && (
            <span className="hidden lg:inline text-[10px] font-mono text-[#9aa0ac] px-1.5 py-0.5 rounded-[2px] bg-[#181a1f] border border-[#30343e] whitespace-nowrap">
              Alt + Left-Click anything
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
          <a
            href={`${FACTORIO_WIKI_BASE_URL}/`}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="capypedia-header-wiki-link"
            title="Open the Official Factorio Wiki in a new tab"
            onClick={() => AudioService.playUiClick('tap')}
            className={`hidden sm:inline-flex items-center gap-1 h-6 px-2 rounded-[2px] text-[10px] font-semibold cursor-pointer whitespace-nowrap ${CAPYTORIO_BTN_IDLE}`}
          >
            <span>Factorio Wiki</span>
            <ExternalLink className="w-2.5 h-2.5 text-[#7dd3fc] shrink-0" />
          </a>
          <a
            href={`${FACTORIOPEDIA_ONLINE_BASE_URL}/`}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="capypedia-header-factoriopedia-link"
            title="Open Factoriopedia Online in a new tab"
            onClick={() => AudioService.playUiClick('tap')}
            className={`hidden sm:inline-flex items-center gap-1 h-6 px-2 rounded-[2px] text-[10px] font-semibold cursor-pointer whitespace-nowrap ${CAPYTORIO_BTN_IDLE}`}
          >
            <span>Factoriopedia</span>
            <ExternalLink className="w-2.5 h-2.5 text-[#f4b054] shrink-0" />
          </a>
          <a
            href={WUBE_FACTORIO_DATA_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="capypedia-header-factorio-data-link"
            title={`Open Wube Software wube/factorio-data (v${WUBE_FACTORIO_DATA_TAG}) on GitHub`}
            onClick={() => AudioService.playUiClick('tap')}
            className={`hidden md:inline-flex items-center gap-1 h-6 px-2 rounded-[2px] text-[10px] font-semibold cursor-pointer whitespace-nowrap ${CAPYTORIO_BTN_IDLE}`}
          >
            <span>factorio-data</span>
            <ExternalLink className="w-2.5 h-2.5 text-[#7ce680] shrink-0" />
          </a>
          <button
            type="button"
            onClick={() => setMobileShowIndex((prev) => !prev)}
            className={`md:hidden h-6 px-2 rounded-[2px] text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
              mobileShowIndex ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
            }`}
          >
            {mobileShowIndex ? 'Article' : `Index (${catalog.length})`}
          </button>
          <button
            type="button"
            data-testid="capytorio-pedia-close-btn"
            onClick={onClose}
            aria-label="Close Capypedia"
            className={`w-6 h-6 rounded-[2px] flex items-center justify-center cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* BODY: Searchable Left Index + Rich Encyclopedia Article */}
      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 gap-2.5 p-2.5 overflow-hidden">
        {/* LEFT INDEX */}
        <div
          className={`${
            mobileShowIndex ? 'flex' : 'hidden md:flex'
          } md:col-span-4 flex-col gap-2 min-h-0 ${CAPYTORIO_WELL} p-2`}
        >
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#8e95a2] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              data-testid="capytorio-pedia-search"
              placeholder="Search about, docs, changelog, items, tech..."
              aria-label="Search Capypedia"
              className="w-full h-7 pl-7 pr-6 rounded-[2px] bg-[#111317] border border-[#323640] focus:border-[#e58926] outline-none text-[11px] text-[#eef1f5] placeholder-[#6c7382]"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#8e95a2] hover:text-[#eef1f5] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1">
            {CATEGORY_FILTERS.map((cat) => {
              const catActive = pediaSearchActive ? cat.id === 'all' : categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    if (pediaSearchActive) setSearchQuery('');
                    handleCategoryFilterSelect(cat.id);
                  }}
                  className={`px-1.5 py-0.5 rounded-[2px] text-[9.5px] font-semibold cursor-pointer ${
                    catActive ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-1 text-[9px] font-mono">
            <div className="flex items-center gap-1">
              {(['all', 'live', 'upcoming'] as const).map((st) => {
                const stActive = pediaSearchActive ? st === 'all' : statusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    data-testid={`capypedia-status-filter-${st}`}
                    onClick={() => {
                      if (pediaSearchActive) setSearchQuery('');
                      setStatusFilter(st);
                    }}
                    className={`px-1.5 py-0.5 rounded-[2px] uppercase cursor-pointer border ${
                      stActive
                        ? st === 'live'
                          ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200 font-bold'
                          : st === 'upcoming'
                            ? 'bg-violet-500/20 border-violet-400/60 text-violet-200 font-bold'
                            : 'bg-[#3c2a14] border-[#e58926] text-[#ffe4b5] font-bold'
                        : 'bg-[#121418] border-[#2d313b] text-[#9aa0ac] hover:text-[#dce0e8]'
                    }`}
                  >
                    {st}
                  </button>
                );
              })}
            </div>
            <span className="text-[#7c8391]">{filteredCatalog.length}</span>
          </div>

          {isHydratingCatalog && (
            <div
              data-testid="capypedia-hydrating-banner"
              className="px-2 py-1 rounded-[2px] bg-[#16202e] border border-[#2d4868] text-[9.5px] font-mono text-[#93c5fd]"
            >
              Loading Factorio 2.1.26 .lua catalog packs...
            </div>
          )}

          <div
            onWheel={(e) => e.stopPropagation()}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y space-y-0.5 pr-0.5"
          >
            {filteredCatalog.length === 0 ? (
              <div className="text-[11px] text-[#7c8391] py-6 text-center">
                No entries match "{searchQuery}"
              </div>
            ) : (
              filteredCatalog.map((item) => {
                const isSel = entry?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`capytorio-pedia-index-${item.id}`}
                    onClick={() => jumpTo(item.id)}
                    className={`w-full px-2 py-1.5 rounded-[2px] flex items-center gap-2 text-left cursor-pointer transition-colors ${
                      isSel
                        ? 'bg-[#3c2a14] border border-[#e58926] text-[#ffe4b5]'
                        : 'bg-[#121418] hover:bg-[#1e222a] border border-transparent text-[#dce0e8]'
                    }`}
                  >
                    <EntryIconView icon={item.icon} size={20} className="shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11px] font-semibold truncate leading-tight">
                          {item.title}
                        </span>
                        {item.status === 'upcoming' && <StatusBadge status="upcoming" compact />}
                      </div>
                      <div className="text-[9px] font-mono text-[#8e95a2] truncate">
                        {item.categoryLabel}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT ARTICLE DETAIL */}
        <div
          data-testid="capytorio-pedia-detail"
          onWheel={(e) => e.stopPropagation()}
          className={`${
            mobileShowIndex ? 'hidden md:flex' : 'flex'
          } md:col-span-8 flex-col gap-2.5 overflow-y-auto flex-1 min-h-0 overscroll-contain touch-pan-y ${CAPYTORIO_WELL} p-3`}
        >
          {entry?.kind === 'about' ? (
            <div data-testid="capygame-about-modal" className="space-y-3.5">
              {/* About Hero Header */}
              <div className="flex items-start gap-3 pb-2.5 border-b border-[#2b2e35]">
                <div className="w-11 h-11 rounded-[2px] bg-[#111317] border border-[#3c4049] flex items-center justify-center shrink-0">
                  <EntryIconView icon={entry.icon} size={26} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2
                      data-testid="capytorio-pedia-title"
                      className="text-sm sm:text-base font-bold tracking-wide text-[#f4b054]"
                    >
                      {CAPYGAME_OVERVIEW_COPY.heading}
                    </h2>
                    <button
                      type="button"
                      data-testid="about-version-label"
                      title={`View Changelog (${formatAppVersionLabel()}) in Capypedia`}
                      onClick={() => {
                        AudioService.playUiClick('tap');
                        jumpTo(CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 hover:text-sky-200 border border-sky-400/35 hover:border-sky-300/70 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
                    >
                      <span>{formatAppVersionLabel()}</span>
                    </button>
                    {releaseChannel.badgeLabel ? (
                      isPrPreviewRelease ? (
                        <button
                          type="button"
                          data-testid="about-channel-badge"
                          title={`Open ${releaseChannel.badgeLabel} details & human testing instructions`}
                          onClick={() => {
                            AudioService.playUiClick('tap');
                            jumpTo(CAPYPEDIA_PR_PREVIEW_ENTRY_ID);
                          }}
                          className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 hover:text-amber-200 border border-amber-400/40 hover:border-amber-300/75 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                        >
                          {releaseChannel.badgeLabel}
                        </button>
                      ) : (() => {
                          const channelUrl = resolveCapyGameChannelUrl(releaseChannel);
                          return channelUrl ? (
                            <a
                              href={channelUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-testid="about-channel-badge"
                              title={`Open ${releaseChannel.branchLabel} on GitHub`}
                              onClick={() => AudioService.playUiClick('tap')}
                              className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 hover:text-amber-200 border border-amber-400/40 hover:border-amber-300/70 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                            >
                              <span>{releaseChannel.badgeLabel}</span>
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                            </a>
                          ) : (
                            <span
                              data-testid="about-channel-badge"
                              className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-400/40"
                            >
                              {releaseChannel.badgeLabel}
                            </span>
                          );
                        })()
                    ) : null}
                  </div>
                  <p className="text-xs text-[#9aa0ac] mt-0.5">
                    {CAPYGAME_OVERVIEW_COPY.subtitle}
                  </p>
                </div>
              </div>

              <div data-testid="about-scroll-body" className="space-y-3.5">
                {isPrPreviewRelease && (
                  <button
                    type="button"
                    data-testid="about-open-pr-preview-btn"
                    onClick={() => {
                      AudioService.playUiClick('tap');
                      jumpTo(CAPYPEDIA_PR_PREVIEW_ENTRY_ID);
                    }}
                    className="w-full p-3 rounded-[2px] bg-[#1c1710] hover:bg-[#272015] border border-amber-400/50 hover:border-amber-300 text-left transition-colors cursor-pointer flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-[2px] bg-[#2a2013] border border-amber-400/50 flex items-center justify-center shrink-0">
                        <ClipboardCheck className="w-5 h-5 text-emerald-300" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5 flex-wrap">
                          <span>{releaseChannel.badgeLabel ?? 'PR Preview'} Testing Guide</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-400/35">
                            Human Testing
                          </span>
                        </div>
                        <p className="text-[11px] text-[#c7cdd9] leading-snug mt-0.5 truncate">
                          {prPreviewPayload?.title || 'View PR summary and step-by-step testing instructions in-game.'}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-amber-300 shrink-0" />
                  </button>
                )}

                {/* Overview & Quick Controls */}
                <div className="p-3 rounded-[2px] bg-[#121418] border border-[#2c303a] space-y-2">
                  <p className="text-xs sm:text-[13px] text-[#e4e6eb] leading-relaxed">
                    {CAPYGAME_OVERVIEW_COPY.summary}
                  </p>
                  <p className="text-[11px] text-[#a3aab7] leading-relaxed border-t border-white/8 pt-2">
                    <span className="text-[#e4e6eb] font-medium">Quick Controls:</span>{' '}
                    {CAPYGAME_OVERVIEW_COPY.controlsSummary}
                  </p>
                </div>

                {/* Direct Links to Capytorio Tutorials & CapyGame Tutorials */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="about-open-capytorio-tutorials-btn"
                    onClick={() => {
                      AudioService.playUiClick('tap');
                      jumpTo(CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID);
                    }}
                    className="w-full p-3 rounded-[2px] bg-[#1a1812] hover:bg-[#242016] border border-[#e58926]/55 hover:border-[#f4b054] text-left transition-colors cursor-pointer flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-[2px] bg-[#2a2114] border border-[#e58926]/50 flex items-center justify-center shrink-0">
                        <Factory className="w-5 h-5 text-amber-300" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5 flex-wrap">
                          <span>Capytorio Tutorials</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-400/30">
                            {CAPYTORIO_TUTORIALS.length} Guides
                          </span>
                        </div>
                        <p className="text-[11px] text-[#b8bfcc] leading-snug mt-0.5">
                          Smart Starter Factory, Coal Power Plant Autopilot &amp; factory basics.
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-amber-300 shrink-0" />
                  </button>

                  <button
                    type="button"
                    data-testid="about-open-tutorials-btn"
                    onClick={() => {
                      AudioService.playUiClick('tap');
                      jumpTo(CAPYPEDIA_TUTORIALS_ENTRY_ID);
                    }}
                    className="w-full p-3 rounded-[2px] bg-[#121822] hover:bg-[#182230] border border-sky-400/45 hover:border-sky-300 text-left transition-colors cursor-pointer flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-[2px] bg-[#152436] border border-sky-400/45 flex items-center justify-center shrink-0">
                        <GraduationCap className="w-5 h-5 text-sky-300" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-sky-200 flex items-center gap-1.5 flex-wrap">
                          <span>CapyGame Tutorials</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/30">
                            {CAPYGAME_OTHER_TUTORIALS.length} Guides
                          </span>
                        </div>
                        <p className="text-[11px] text-[#b8bfcc] leading-snug mt-0.5">
                          Infinite Zoom flight, Forest Games &amp; Capy-Snake, and Pilot Setup.
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-sky-300 shrink-0" />
                  </button>
                </div>

                {/* Project Documentation, README & Changelog Quick Links */}
                <div
                  data-testid="about-project-docs-section"
                  className="p-3 rounded-[2px] bg-[#121418] border border-[#2c303a] space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                      <span>Project Documentation</span>
                    </h3>
                    <button
                      type="button"
                      data-testid="about-browse-docs-btn"
                      onClick={() => {
                        AudioService.playUiClick('tap');
                        setSearchQuery('');
                        handleCategoryFilterSelect('docs');
                        jumpTo(CAPYPEDIA_DOC_README_ENTRY_ID);
                      }}
                      className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1b2029] hover:bg-[#252c38] text-[#b8bfcc] border border-[#343a47] transition-colors cursor-pointer"
                    >
                      All {CAPYPEDIA_PROJECT_DOCS.length} Docs
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      data-testid="about-open-readme-btn"
                      onClick={() => {
                        AudioService.playUiClick('tap');
                        jumpTo(CAPYPEDIA_DOC_README_ENTRY_ID);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] bg-[#16202e] hover:bg-[#1e2d42] border border-[#2f4d73] text-[11px] font-semibold text-sky-200 transition-colors cursor-pointer"
                    >
                      <BookOpen className="w-3 h-3 text-sky-400 shrink-0" />
                      <span>README</span>
                    </button>
                    <button
                      type="button"
                      data-testid="about-open-changelog-btn"
                      onClick={() => {
                        AudioService.playUiClick('tap');
                        jumpTo(CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] bg-[#241b11] hover:bg-[#312416] border border-[#b46d22]/65 text-[11px] font-semibold text-amber-200 transition-colors cursor-pointer"
                    >
                      <FileText className="w-3 h-3 text-amber-400 shrink-0" />
                      <span>Changelog ({formatAppVersionLabel()})</span>
                    </button>
                    <button
                      type="button"
                      data-testid="about-open-game-doc-btn"
                      onClick={() => {
                        AudioService.playUiClick('tap');
                        jumpTo(CAPYPEDIA_DOC_GAME_ENTRY_ID);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] text-[11px] font-medium transition-colors cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                    >
                      <span>GAME.md</span>
                    </button>
                    <button
                      type="button"
                      data-testid="about-open-capytorio-doc-btn"
                      onClick={() => {
                        AudioService.playUiClick('tap');
                        jumpTo(CAPYPEDIA_DOC_CAPYTORIO_ENTRY_ID);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] text-[11px] font-medium transition-colors cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                    >
                      <span>CAPYTORIO.md</span>
                    </button>
                  </div>
                </div>

                {/* Wube Software / Factorio & Frank Hamand / factorio-mapgen Attribution */}
                <div
                  data-testid="about-wube-attribution"
                  className="p-3 rounded-[2px] bg-amber-950/20 border border-amber-400/25 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                      <Factory className="w-3.5 h-3.5 shrink-0" />
                      <span>{CAPYTORIO_ATTRIBUTION_COPY.heading}</span>
                    </h3>
                    <a
                      href={CAPYTORIO_ATTRIBUTION_COPY.repoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="about-wube-repo-link"
                      onClick={() => AudioService.playUiClick('tap')}
                      className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/35 transition-colors"
                    >
                      <span>{CAPYTORIO_ATTRIBUTION_COPY.repoLabel}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                  <p className="text-xs text-zinc-200 leading-relaxed">
                    {CAPYTORIO_ATTRIBUTION_COPY.tribute}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-2">
                    <p className="text-xs text-zinc-200 leading-relaxed flex-1 min-w-[200px]">
                      {CAPYTORIO_ATTRIBUTION_COPY.mapgenCredit}
                    </p>
                    <a
                      href={CAPYTORIO_ATTRIBUTION_COPY.mapgenRepoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="about-frankh-mapgen-link"
                      onClick={() => AudioService.playUiClick('tap')}
                      className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/35 transition-colors shrink-0 whitespace-nowrap"
                    >
                      <span>{CAPYTORIO_ATTRIBUTION_COPY.mapgenRepoLabel}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-2">
                    <p className="text-xs text-zinc-200 leading-relaxed flex-1 min-w-[200px]">
                      {CAPYTORIO_ATTRIBUTION_COPY.externalReferencesNote}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <a
                        href={CAPYTORIO_ATTRIBUTION_COPY.wikiUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="about-factorio-wiki-link"
                        onClick={() => AudioService.playUiClick('tap')}
                        className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border border-sky-400/35 transition-colors whitespace-nowrap"
                      >
                        <span>{CAPYTORIO_ATTRIBUTION_COPY.wikiLabel}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                      <a
                        href={CAPYTORIO_ATTRIBUTION_COPY.factoriopediaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="about-factoriopedia-online-link"
                        onClick={() => AudioService.playUiClick('tap')}
                        className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/35 transition-colors whitespace-nowrap"
                      >
                        <span>{CAPYTORIO_ATTRIBUTION_COPY.factoriopediaLabel}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    </div>
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed border-t border-white/8 pt-2">
                    {CAPYTORIO_ATTRIBUTION_COPY.disclaimer}
                  </p>
                </div>

                {/* Scrollable Action Bar (Settings, Feedback, Legal, Bug Report, Resume Game) */}
                <div
                  data-testid="about-footer-actions"
                  className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    {onOpenSettings && (
                      <button
                        type="button"
                        data-testid="about-open-settings-btn"
                        onClick={() => {
                          AudioService.playUiClick('tap');
                          onOpenSettings();
                        }}
                        className="flex items-center gap-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium text-xs px-2.5 py-1.5 rounded-lg border border-white/10 transition-colors cursor-pointer"
                      >
                        <SettingsIcon className="w-3.5 h-3.5 text-sky-400" />
                        <span>Settings</span>
                      </button>
                    )}
                    {onOpenFeedback && (
                      <button
                        type="button"
                        data-testid="open-feedback-btn"
                        onClick={() => {
                          AudioService.playUiClick('tap');
                          onOpenFeedback();
                        }}
                        className="flex items-center gap-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium text-xs px-2.5 py-1.5 rounded-lg border border-white/10 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-amber-300" />
                        <span>Send Feedback</span>
                      </button>
                    )}
                    {onOpenPrivacy && (
                      <button
                        type="button"
                        data-testid="open-privacy-policy-btn"
                        onClick={() => {
                          AudioService.playUiClick('tap');
                          onOpenPrivacy();
                        }}
                        className="flex items-center gap-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium text-xs px-2.5 py-1.5 rounded-lg border border-white/10 transition-colors cursor-pointer"
                      >
                        <Shield className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Privacy Policy</span>
                      </button>
                    )}
                    {onOpenTerms && (
                      <button
                        type="button"
                        data-testid="open-terms-of-service-btn"
                        onClick={() => {
                          AudioService.playUiClick('tap');
                          onOpenTerms();
                        }}
                        className="flex items-center gap-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium text-xs px-2.5 py-1.5 rounded-lg border border-white/10 transition-colors cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5 text-sky-400" />
                        <span>Terms of Service</span>
                      </button>
                    )}
                    <a
                      href={CAPYGAME_BUG_REPORT_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="about-report-bug-btn"
                      onClick={() => AudioService.playUiClick('tap')}
                      className="flex items-center gap-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium text-xs px-2.5 py-1.5 rounded-lg border border-white/10 transition-colors cursor-pointer"
                    >
                      <Bug className="w-3.5 h-3.5 text-amber-400" />
                      <span>Report a Bug</span>
                      <ExternalLink className="w-3 h-3 text-zinc-400" />
                    </a>
                  </div>
                  <button
                    type="button"
                    data-testid="close-about-btn"
                    onClick={() => {
                      AudioService.playUiClick('tap');
                      onClose();
                    }}
                    className="flex items-center gap-1.5 bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-xs px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Resume Game</span>
                  </button>
                </div>
              </div>
            </div>
          ) : entry?.kind === 'doc' && entry.docId ? (
            <CapypediaDocView docId={entry.docId} onNavigateEntry={jumpTo} />
          ) : entry?.kind === 'tutorials' ? (
            (() => {
              const isCapytorioTutorialsPage =
                entry.id === CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID;
              const pageTutorials = isCapytorioTutorialsPage
                ? CAPYTORIO_TUTORIALS
                : CAPYGAME_OTHER_TUTORIALS;
              const siblingEntryId = isCapytorioTutorialsPage
                ? CAPYPEDIA_TUTORIALS_ENTRY_ID
                : CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID;
              const siblingLabel = isCapytorioTutorialsPage
                ? 'CapyGame Tutorials'
                : 'Capytorio Tutorials';

              return (
                <div
                  data-testid="capypedia-tutorials-entry"
                  data-tutorials-page={isCapytorioTutorialsPage ? 'capytorio' : 'capygame'}
                  className="space-y-3"
                >
                  {/* Tutorials Header & Quick Navigation Between Tutorial Pages & About */}
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-[#2b2e35]">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-[2px] bg-[#111317] border border-[#3c4049] flex items-center justify-center shrink-0">
                        {isCapytorioTutorialsPage ? (
                          <Factory className="w-6 h-6 text-amber-400" />
                        ) : (
                          <EntryIconView icon={entry.icon} size={26} />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2
                            data-testid="capytorio-pedia-title"
                            className="text-sm sm:text-base font-bold text-[#f4b054] truncate"
                          >
                            {entry.title}
                          </h2>
                          <span className="px-1.5 py-0.5 rounded-[2px] bg-[#242832] border border-[#3b404d] text-[9px] font-mono uppercase text-[#b8bfcc]">
                            {entry.categoryLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#9aa0ac] mt-0.5">{entry.subtitle}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        data-testid="tutorials-switch-group-btn"
                        onClick={() => {
                          AudioService.playUiClick('tap');
                          jumpTo(siblingEntryId);
                        }}
                        className={`h-7 px-2.5 rounded-[2px] text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1 shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                      >
                        {isCapytorioTutorialsPage ? (
                          <GraduationCap className="w-3 h-3 text-sky-400 shrink-0" />
                        ) : (
                          <Factory className="w-3 h-3 text-amber-400 shrink-0" />
                        )}
                        <span>{siblingLabel}</span>
                      </button>
                      <button
                        type="button"
                        data-testid="tutorials-open-about-btn"
                        onClick={() => {
                          AudioService.playUiClick('tap');
                          jumpTo(CAPYPEDIA_ABOUT_ENTRY_ID);
                        }}
                        className={`h-7 px-2.5 rounded-[2px] text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1 shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                      >
                        <Info className="w-3 h-3 text-sky-400 shrink-0" />
                        <span>About CapyGame</span>
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-[#dce0e8] leading-relaxed">{entry.description}</p>

                  {isCapytorioTutorialsPage && (
                    <div
                      data-testid="capypedia-tutorials-external-links"
                      className="flex flex-wrap items-center gap-1.5"
                    >
                      <span className="text-[10px] font-mono uppercase tracking-wider text-[#8e95a2]">
                        Reference:
                      </span>
                      <a
                        href={CAPYTORIO_ATTRIBUTION_COPY.wikiUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="capypedia-tutorials-wiki-link"
                        onClick={() => AudioService.playUiClick('tap')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] bg-[#16202e] hover:bg-[#1e2d42] border border-[#2f4d73] text-[10px] font-mono text-[#93c5fd] transition-colors"
                      >
                        <span>{CAPYTORIO_ATTRIBUTION_COPY.wikiLabel}</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      </a>
                      <a
                        href={CAPYTORIO_ATTRIBUTION_COPY.factoriopediaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="capypedia-tutorials-factoriopedia-link"
                        onClick={() => AudioService.playUiClick('tap')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] bg-[#271d12] hover:bg-[#352717] border border-[#b46d22]/70 text-[10px] font-mono text-[#f8c173] transition-colors"
                      >
                        <span>{CAPYTORIO_ATTRIBUTION_COPY.factoriopediaLabel}</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      </a>
                      <a
                        href={CAPYTORIO_ATTRIBUTION_COPY.repoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="capypedia-tutorials-factorio-data-link"
                        onClick={() => AudioService.playUiClick('tap')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] bg-[#13251a] hover:bg-[#1a3324] border border-[#3c8f53]/70 text-[10px] font-mono text-[#86ef92] transition-colors"
                      >
                        <span>{CAPYTORIO_ATTRIBUTION_COPY.repoLabel}</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      </a>
                    </div>
                  )}

                  {/* Interactive Tutorials Grid (grouped by progression on Capytorio Tutorials page) */}
                  {(() => {
                    const renderTutorialCard = (tut: (typeof pageTutorials)[number]) => (
                      <div
                        key={tut.id}
                        data-testid={`tutorial-card-${tut.id}`}
                        className="flex flex-col justify-between p-3.5 rounded-[3px] bg-[#121418] border border-[#2c303a] text-left gap-3"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-xs sm:text-[13px] font-semibold text-zinc-100 leading-snug">
                              {tut.title}
                            </h3>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {typeof tut.campaignOrder === 'number' && (
                                <span
                                  data-testid={`tutorial-campaign-order-${tut.campaignOrder}`}
                                  title={`Campaign Step ${tut.campaignOrder}`}
                                  className="px-1.5 py-0.5 rounded-[2px] bg-amber-500/15 border border-amber-400/35 text-[9.5px] font-mono font-bold tabular-nums text-amber-200"
                                >
                                  #{tut.campaignOrder}
                                </span>
                              )}
                              <span className="text-[10px] font-mono text-amber-300/90 shrink-0">
                                {tut.badge}
                              </span>
                            </div>
                          </div>
                          <p className="text-[11px] text-zinc-400 leading-relaxed">
                            {tut.summary}
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/8">
                          <span className="text-[11px] text-zinc-500 font-mono">
                            {tut.durationLabel}
                          </span>
                          <button
                            type="button"
                            data-testid={`start-tutorial-${tut.id}`}
                            onClick={() => {
                              AudioService.playUiClick('tap');
                              onStartTutorial?.(tut);
                            }}
                            className="min-h-[32px] px-3 py-1.5 rounded-[3px] bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-950 font-bold text-[11px] shadow-sm border border-amber-300/70 transition-all inline-flex items-center gap-1.5 shrink-0 cursor-pointer select-none"
                          >
                            <Play className="w-3 h-3 fill-current shrink-0" />
                            <span>Start Tutorial</span>
                          </button>
                        </div>
                      </div>
                    );

                    if (!isCapytorioTutorialsPage) {
                      return (
                        <div
                          data-testid="about-tutorials-list"
                          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                        >
                          {pageTutorials.map(renderTutorialCard)}
                        </div>
                      );
                    }

                    const groupDefs: ReadonlyArray<{
                      slug: string;
                      title: string;
                      subtitle: string;
                      ids: ReadonlySet<string>;
                    }> = [
                      {
                        slug: 'foundations',
                        title: 'Foundations',
                        subtitle: 'Core automation, steam power & first steps',
                        ids: new Set([
                          'capytorio_starter_autopilot',
                          'capytorio_coal_power_autopilot',
                          'capytorio_basics',
                        ]),
                      },
                      {
                        slug: 'science',
                        title: 'Science Packs',
                        subtitle: 'All 7 science packs plus the full end-to-end lab spine',
                        ids: new Set([
                          'capytorio_red_science_autopilot',
                          'capytorio_green_science_autopilot',
                          'capytorio_military_science_autopilot',
                          'capytorio_blue_science_autopilot',
                          'capytorio_purple_science_autopilot',
                          'capytorio_yellow_science_autopilot',
                          'capytorio_space_science_autopilot',
                          'capytorio_science_autopilot',
                        ]),
                      },
                      {
                        slug: 'systems',
                        title: 'Factory Systems',
                        subtitle: 'Beeport drones, railways, nuclear steam, circuits, defense, quality & blueprints',
                        ids: new Set([
                          'capytorio_logistics_autopilot',
                          'capytorio_rail_autopilot',
                          'capytorio_nuclear_autopilot',
                          'capytorio_circuits_autopilot',
                          'capytorio_defense_vehicles_autopilot',
                          'capytorio_quality_beacons_autopilot',
                          'capytorio_advanced_rail_autopilot',
                          'capytorio_blueprints_planning_autopilot',
                        ]),
                      },
                      {
                        slug: 'planets',
                        title: 'Alien Planets',
                        subtitle: 'Fly your UFO to distant worlds, build ships & reach the Booped Planet',
                        ids: new Set([
                          'capytorio_lava_world_autopilot',
                          'capytorio_zappy_world_autopilot',
                          'capytorio_swamp_world_autopilot',
                          'capytorio_penguin_world_autopilot',
                          'capytorio_space_ship_autopilot',
                          'capytorio_booped_planet_autopilot',
                        ]),
                      },
                      {
                        slug: 'bio',
                        title: 'Living Bio-World',
                        subtitle: 'Bees, honey hives, bandana crafters & sausage-dog miners',
                        ids: new Set(['capytorio_bio_world_autopilot']),
                      },
                    ];

                    const assigned = new Set<string>();
                    const sections = groupDefs
                      .map((g) => {
                        const items = pageTutorials
                          .filter((t) => {
                            if (!g.ids.has(t.id)) return false;
                            assigned.add(t.id);
                            return true;
                          })
                          .sort(
                            (a, b) =>
                              (a.campaignOrder ?? Number.MAX_SAFE_INTEGER) -
                              (b.campaignOrder ?? Number.MAX_SAFE_INTEGER)
                          );
                        return { ...g, items };
                      })
                      .filter((s) => s.items.length > 0);
                    const remainder = pageTutorials.filter((t) => !assigned.has(t.id));
                    if (remainder.length > 0) {
                      sections.push({
                        slug: 'more',
                        title: 'More Tutorials',
                        subtitle: 'Additional guided walkthroughs',
                        ids: new Set<string>(),
                        items: remainder,
                      });
                    }

                    return (
                      <div data-testid="about-tutorials-list" className="space-y-4">
                        {sections.map((section) => (
                          <section
                            key={section.slug}
                            data-testid={`tutorial-group-${section.slug}`}
                            className="space-y-2"
                          >
                            <div className="flex items-baseline justify-between gap-2 pb-1 border-b border-white/10">
                              <div className="flex items-baseline gap-2 min-w-0">
                                <h2 className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-300 shrink-0">
                                  {section.title}
                                </h2>
                                <span className="text-[11px] text-zinc-500 truncate">
                                  {section.subtitle}
                                </span>
                              </div>
                              <span className="text-[10px] font-mono tabular-nums text-zinc-500 shrink-0">
                                {section.items.length}
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              {section.items.map(renderTutorialCard)}
                            </div>
                          </section>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              );
            })()
          ) : entry?.kind === 'pr_preview' ? (
            <CapypediaPrPreviewView
              channelInfo={releaseChannel}
              payload={prPreviewPayload}
              isLoading={isLoadingPrPreview}
              isRefreshing={isRefreshingPrPreview}
              onRefresh={handleRefreshPrPreview}
              onNavigateEntry={jumpTo}
            />
          ) : entry?.kind === 'simlab' ? (
            <React.Suspense
              fallback={
                <div className="p-4 text-xs text-zinc-400">Loading Capytorio Sim Lab...</div>
              }
            >
              <LazySimLabPediaView
                initialSuiteId={initialSimLabSuiteId}
                onWatchTest={(suiteId, slug) => {
                  onWatchSimLabTest?.(suiteId, slug);
                }}
                onPlaySuitePlaylist={(suiteId) => {
                  onPlaySimLabPlaylist?.(suiteId);
                }}
              />
            </React.Suspense>
          ) : entry ? (
            <>
              {/* Live Tile Scan Context Bar (when Alt+Left-Clicked on the factory grid) */}
              {contextInfo && tileContextLinks.length > 0 && (
                <div className="p-2 rounded-[2px] bg-[#121822] border border-[#2a4361] space-y-1">
                  <div className="text-[9px] font-mono uppercase tracking-wider text-[#7dd3fc]">
                    Scanned Tile ({contextInfo.gx}, {contextInfo.gz})
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {tileContextLinks.map((lnk) => (
                      <button
                        key={`${lnk.tag}-${lnk.pediaId}`}
                        type="button"
                        onClick={() => jumpTo(lnk.pediaId)}
                        className={`px-1.5 py-0.5 rounded-[2px] text-[9.5px] font-mono cursor-pointer ${
                          entry.id === lnk.pediaId
                            ? 'bg-[#2a3f59] border border-[#38bdf8] text-[#e0f2fe] font-bold'
                            : 'bg-[#17212e] hover:bg-[#223246] border border-[#2b425e] text-[#bae6fd]'
                        }`}
                      >
                        <span className="opacity-70">{lnk.tag}:</span> {lnk.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Hero Title & Quick Actions */}
              <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-[#2b2e35]">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-[2px] bg-[#111317] border border-[#3c4049] flex items-center justify-center shrink-0">
                    <EntryIconView icon={entry.icon} size={38} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2
                        data-testid="capytorio-pedia-title"
                        className="text-sm sm:text-base font-bold text-[#f4b054] truncate"
                      >
                        {entry.title}
                      </h2>
                      <span className="px-1.5 py-0.5 rounded-[2px] bg-[#242832] border border-[#3b404d] text-[9px] font-mono uppercase text-[#b8bfcc]">
                        {entry.categoryLabel}
                      </span>
                      <StatusBadge status={entry.status} />
                    </div>
                    <p className="text-[11px] text-[#9aa0ac] mt-0.5">{entry.subtitle}</p>
                    {snap && (ownedCount > 0 || entry.kind === 'machine' || entry.kind === 'item') && (
                      <p className="text-[10px] font-mono text-[#7ce680] mt-0.5">
                        In pocket: ×{ownedCount}
                      </p>
                    )}
                  </div>
                </div>

                {snap && (
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {entry.placeableToolId && entry.status !== 'upcoming' && onSelectTool && (
                      <button
                        type="button"
                        data-testid="capytorio-pedia-equip-btn"
                        onClick={() => {
                          onSelectTool(entry.placeableToolId!, true);
                          onClose();
                        }}
                        className={`h-7 px-2.5 rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 ${CAPYTORIO_BTN_ACTIVE}`}
                      >
                        <Wrench className="w-3 h-3 shrink-0" />
                        <span>Equip</span>
                      </button>
                    )}

                    {canCraftRecipe && firstPocketCraftableRecipe && onCraftRecipe && (
                      <button
                        type="button"
                        data-testid="capytorio-pedia-craft-btn"
                        onClick={() => onCraftRecipe(firstPocketCraftableRecipe.id, 1, false)}
                        className="h-7 px-2.5 rounded-[2px] bg-[#1e2d20] hover:bg-[#273c2a] border border-[#45b649]/75 text-[#86ef92] text-[10px] font-semibold cursor-pointer flex items-center gap-1"
                      >
                        <Hammer className="w-3 h-3 shrink-0" />
                        <span>Craft ×{firstPocketCraftableRecipe.resultCount}</span>
                      </button>
                    )}

                    {entry.techId && entry.status !== 'upcoming' && onSelectTech && (
                      <button
                        type="button"
                        data-testid="capytorio-pedia-research-btn"
                        onClick={() => onSelectTech(entry.techId!)}
                        className={`h-7 px-2.5 rounded-[2px] text-[10px] font-semibold cursor-pointer flex items-center gap-1 ${CAPYTORIO_BTN_ACTIVE}`}
                      >
                        <FlaskConical className="w-3 h-3 shrink-0" />
                        <span>
                          {snap.activeTechId === entry.techId ? 'Researching' : 'Set Active Research'}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Description & Key Telemetry Stats */}
              <div className="space-y-2">
                <p className="text-[11.5px] leading-relaxed text-[#dce0e8]">{entry.description}</p>
                <div className="text-[10px] font-mono text-[#a3aab7]">
                  <span className="text-[#f4b054] font-semibold">Source:</span> {entry.sourceSummary}
                </div>

                {(entry.externalLinks?.wikiUrl ||
                  entry.externalLinks?.factoriopediaUrl ||
                  entry.externalLinks?.factorioDataUrl) && (
                  <div
                    data-testid="capypedia-entry-external-links"
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#8e95a2]">
                      Online Docs:
                    </span>
                    {entry.externalLinks.wikiUrl && (
                      <a
                        href={entry.externalLinks.wikiUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="capypedia-entry-wiki-link"
                        title={`Open ${entry.title} on the Official Factorio Wiki`}
                        onClick={() => AudioService.playUiClick('tap')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] bg-[#16202e] hover:bg-[#1e2d42] border border-[#2f4d73] text-[10px] font-mono text-[#93c5fd] transition-colors"
                      >
                        <span>{entry.externalLinks.wikiLabel ?? 'Factorio Wiki'}</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      </a>
                    )}
                    {entry.externalLinks.factoriopediaUrl && (
                      <a
                        href={entry.externalLinks.factoriopediaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="capypedia-entry-factoriopedia-link"
                        title={`Open ${entry.title} on Factoriopedia Online`}
                        onClick={() => AudioService.playUiClick('tap')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] bg-[#271d12] hover:bg-[#352717] border border-[#b46d22]/70 text-[10px] font-mono text-[#f8c173] transition-colors"
                      >
                        <span>{entry.externalLinks.factoriopediaLabel ?? 'Factoriopedia'}</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      </a>
                    )}
                    {entry.externalLinks.factorioDataUrl && (
                      <a
                        href={entry.externalLinks.factorioDataUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="capypedia-entry-factorio-data-link"
                        title={`Open ${entry.title} Lua source (${entry.externalLinks.factorioDataUrl.replace(
                          `${WUBE_FACTORIO_DATA_REPO_URL}/blob/${WUBE_FACTORIO_DATA_TAG}/`,
                          ''
                        )}) on wube/factorio-data v${WUBE_FACTORIO_DATA_TAG}`}
                        onClick={() => AudioService.playUiClick('tap')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] bg-[#13251a] hover:bg-[#1a3324] border border-[#3c8f53]/70 text-[10px] font-mono text-[#86ef92] transition-colors"
                      >
                        <span>{entry.externalLinks.factorioDataLabel ?? 'wube/factorio-data'}</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      </a>
                    )}
                  </div>
                )}

                {entry.stats.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {entry.stats.map((st) => (
                      <div
                        key={st.label}
                        className="p-1.5 rounded-[2px] bg-[#121418] border border-[#2a2e38]"
                      >
                        <div className="text-[9px] font-mono uppercase text-[#8e95a2]">
                          {st.label}
                        </div>
                        <div className="text-[10.5px] font-mono font-semibold text-[#eef1f5] truncate">
                          {st.value}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Structured Reference Guide Sections (e.g. Capytorio Performance) */}
              {entry.guideSections && entry.guideSections.length > 0 && (
                <div className="space-y-2.5" data-testid="pedia-guide-sections">
                  {entry.guideSections.map((sec) => (
                    <div
                      key={sec.title}
                      className="p-2.5 rounded-[2px] bg-[#121418] border border-[#2b303a] space-y-2"
                    >
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                          {sec.title}
                        </div>
                        {sec.summary && (
                          <p className="text-[10.5px] text-[#9ea6b5] mt-0.5 leading-snug">
                            {sec.summary}
                          </p>
                        )}
                      </div>
                      <div className="space-y-1.5 border-t border-white/8 pt-2">
                        {sec.items.map((item) => (
                          <div key={item.label} className="text-[10.5px] leading-relaxed">
                            <span className="font-semibold text-[#eef1f5]">{item.label}:</span>{' '}
                            <span className="text-[#c5cbd6]">{item.detail}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* How to Use & Tips */}
              {entry.tips.length > 0 && (
                <div className="p-2 rounded-[2px] bg-[#121418] border border-[#2b303a] space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#f4b054] flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    <span>How To Use & Controls</span>
                  </div>
                  <ul className="space-y-1 text-[10.5px] text-[#c8cdd8] list-disc pl-4">
                    {entry.tips.map((tip, i) => (
                      <li key={i}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Related Entries (Planets, Resources, Quality Tiers, Sausage Dog Factions) */}
              {entry.relatedEntryIds && entry.relatedEntryIds.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#93c5fd]">
                    Related Entries
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {entry.relatedEntryIds.map((rel) => (
                      <button
                        key={rel.id}
                        type="button"
                        onClick={() => jumpTo(rel.id)}
                        className="px-2 py-1 rounded-[2px] bg-[#151c27] hover:bg-[#1f2a3b] border border-[#2f4561] text-[10px] font-mono text-[#bae6fd] cursor-pointer"
                      >
                        {rel.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Build / Research Cost */}
              {entry.buildCost.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#f4b054]">
                    {entry.kind === 'tech' ? 'Science Pack Cost' : 'Build / Craft Cost'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {entry.buildCost.map((c) => {
                      const cMeta = getCapytorioItemMeta(c.item);
                      const cShape = cMeta.shape ?? resolveCapytorioItemShape(cMeta.id, cMeta.category);
                      const have = snap?.pocketItems[c.item] ?? 0;
                      return (
                        <button
                          key={c.item}
                          type="button"
                          onClick={() => jumpTo(c.item)}
                          className="px-2 py-1 rounded-[2px] bg-[#121418] hover:bg-[#1d2129] border border-[#323642] flex items-center gap-1.5 text-[10px] font-mono cursor-pointer"
                        >
                          <CapytorioItemIcon itemId={cMeta.id} shape={cShape} color={cMeta.cssColor} size={16} />
                          <span className="text-[#eef1f5]">
                            {c.count}× {cMeta.name}
                          </span>
                          {snap && entry.kind !== 'tech' && (
                            <span className={have >= c.count ? 'text-[#7ce680]' : 'text-[#f2857c]'}>
                              ({have})
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Unlocked By Techs */}
              {entry.unlockedByTechs.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#d8b4fe]">
                    Unlocked By Technology
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {entry.unlockedByTechs.map((t) => {
                      const done = Boolean(snap?.unlockedTechs.includes(t.id));
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => jumpTo(`tech:${t.id}`)}
                          className={`px-2 py-1 rounded-[2px] border text-[10px] font-mono cursor-pointer flex items-center gap-1 ${
                            done
                              ? 'bg-[#17281a] border-[#45b649]/65 text-[#86ef92]'
                              : 'bg-[#211929] hover:bg-[#2c2038] border-[#a855f7]/60 text-[#e9d5ff]'
                          }`}
                        >
                          <FlaskConical className="w-3 h-3 shrink-0" />
                          <span>
                            {t.name} {done ? '(Researched)' : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Tech Prerequisites & Unlocked Recipes */}
              {entry.techPrerequisites.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#93c5fd]">
                    Prerequisites
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {entry.techPrerequisites.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => jumpTo(`tech:${p.id}`)}
                        className="px-2 py-1 rounded-[2px] bg-[#161c26] hover:bg-[#1f2938] border border-[#34465e] text-[10px] font-mono text-[#bae6fd] cursor-pointer"
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {entry.unlockedRecipesForTech.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#7ce680]">
                    Unlocks Recipes ({entry.unlockedRecipesForTech.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {entry.unlockedRecipesForTech.map((r) => renderRecipeCard(r, 'unlock'))}
                  </div>
                </div>
              )}

              {/* Produced By Recipes */}
              {entry.producedByRecipes.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#f4b054]">
                    Produced By ({entry.producedByRecipes.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {entry.producedByRecipes.map((r) => renderRecipeCard(r, 'prod'))}
                  </div>
                </div>
              )}

              {/* Used In Recipes */}
              {entry.usedInRecipes.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#7dd3fc]">
                    Used In Recipes ({entry.usedInRecipes.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {entry.usedInRecipes.slice(0, 16).map((r) => renderRecipeCard(r, 'used'))}
                  </div>
                </div>
              )}

              {/* Used As Science Pack For Techs */}
              {entry.usedAsTechCostIn.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#d8b4fe]">
                    Researches Technologies ({entry.usedAsTechCostIn.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {entry.usedAsTechCostIn.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => jumpTo(`tech:${t.id}`)}
                        className="px-2 py-1 rounded-[2px] bg-[#1a1622] hover:bg-[#272033] border border-[#44355a] text-[10px] font-mono text-[#e9d5ff] cursor-pointer"
                      >
                        {t.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Station Recipes (for Furnace / Assembling machine) */}
              {entry.stationRecipes.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#c4c9d4] flex items-center gap-1">
                    <Cpu className="w-3 h-3 text-[#f4b054]" />
                    <span>Crafts In This Machine ({entry.stationRecipes.length}+ recipes)</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {entry.stationRecipes.map((rec) => {
                      const rMeta = getCapytorioItemMeta(rec.result);
                      const rShape =
                        rMeta.shape ?? resolveCapytorioItemShape(rMeta.id, rMeta.category);
                      return (
                        <button
                          key={rec.id}
                          type="button"
                          onClick={() => jumpTo(rec.result)}
                          className="px-1.5 py-1 rounded-[2px] bg-[#121418] hover:bg-[#1e2229] border border-[#2f333d] flex items-center gap-1 text-[10px] cursor-pointer"
                        >
                          <CapytorioItemIcon itemId={rMeta.id} shape={rShape} color={rMeta.cssColor} size={14} />
                          <span className="text-[#dce0e8]">{rec.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="text-xs text-[#9aa0ac] p-6 text-center">
              Select any entry from the Capypedia index.
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
