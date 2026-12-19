import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function isCatalogManifestFresh(manifestPath: string, dataDir: string, scriptPath: string): boolean {
  if (process.env.CAPY_FORCE_CATALOG_MANIFEST === '1') return false;
  if (!fs.existsSync(manifestPath)) return false;
  try {
    const outMtime = fs.statSync(manifestPath).mtimeMs;
    const parserPath = path.resolve(process.cwd(), 'src/capygame/capytorio/core/CapytorioLuaParser.ts');
    const fixedInputs = [scriptPath, parserPath];
    for (const p of fixedInputs) {
      if (fs.existsSync(p) && fs.statSync(p).mtimeMs > outMtime) return false;
    }
    for (const entry of fs.readdirSync(dataDir)) {
      if (!entry.endsWith('.lua')) continue;
      if (fs.statSync(path.join(dataDir, entry)).mtimeMs > outMtime) return false;
    }
    return true;
  } catch {
    return false;
  }
}

function capytorioCatalogManifestPlugin(): Plugin {
  let built = false;
  return {
    name: 'capy:build-capytorio-catalog-manifest',
    apply: 'build',
    buildStart() {
      if (built) return;
      built = true;
      const dataDir = path.resolve(process.cwd(), 'public/data/capytorio');
      const manifestPath = path.join(dataDir, 'catalog-manifest.json');
      if (process.env.CAPY_SKIP_CATALOG_MANIFEST === '1' && fs.existsSync(manifestPath)) {
        return;
      }
      const tsxCli = path.resolve(process.cwd(), 'node_modules/tsx/dist/cli.mjs');
      const scriptPath = path.resolve(process.cwd(), 'scripts/build-capytorio-catalog-manifest.mjs');
      if (isCatalogManifestFresh(manifestPath, dataDir, scriptPath)) {
        return;
      }
      if (fs.existsSync(tsxCli) && fs.existsSync(scriptPath)) {
        execFileSync(process.execPath, [tsxCli, scriptPath], { stdio: 'inherit' });
      }
    },
  };
}

function buildLucideExportMap(): Map<string, { target: string; imported: string }> {
  const map = new Map<string, { target: string; imported: string }>();
  const entry = path.resolve(process.cwd(), 'node_modules/lucide-react/dist/esm/lucide-react.mjs');
  if (!fs.existsSync(entry)) return map;
  const src = fs.readFileSync(entry, 'utf8');
  const lineRe = /^export\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"];?$/gm;
  let m: RegExpExecArray | null;
  while ((m = lineRe.exec(src))) {
    const specList = m[1];
    const absTarget = path.resolve(path.dirname(entry), m[2]);
    for (const rawSpec of specList.split(',')) {
      const spec = rawSpec.trim();
      if (!spec) continue;
      const asMatch = /^(\w+)\s+as\s+(\w+)$/.exec(spec);
      if (asMatch) {
        map.set(asMatch[2], { target: absTarget, imported: asMatch[1] });
      } else {
        map.set(spec, { target: absTarget, imported: spec });
      }
    }
  }
  return map;
}

function lucideDirectImportsPlugin(): Plugin {
  const exportMap = buildLucideExportMap();
  const importRe = /import\s*\{([^}]+)\}\s*from\s*['"]lucide-react['"]\s*;?/g;
  return {
    name: 'capy:lucide-direct-imports',
    enforce: 'pre',
    apply: 'build',
    transform(code, id) {
      if (exportMap.size === 0 || !code.includes('lucide-react') || id.includes('/node_modules/')) {
        return null;
      }
      let changed = false;
      const next = code.replace(importRe, (full, specBlock: string) => {
        const specs = specBlock
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const lines: string[] = [];
        for (const spec of specs) {
          if (spec.startsWith('type ')) return full;
          const asMatch = /^(\w+)\s+as\s+(\w+)$/.exec(spec);
          const origName = asMatch ? asMatch[1] : spec;
          const localName = asMatch ? asMatch[2] : spec;
          const entry = exportMap.get(origName);
          if (!entry) return full;
          if (entry.imported === 'default') {
            lines.push(`import ${localName} from ${JSON.stringify(entry.target)};`);
          } else if (entry.imported === localName) {
            lines.push(`import { ${entry.imported} } from ${JSON.stringify(entry.target)};`);
          } else {
            lines.push(
              `import { ${entry.imported} as ${localName} } from ${JSON.stringify(entry.target)};`
            );
          }
        }
        changed = true;
        return lines.join('\n');
      });
      return changed ? { code: next, map: null } : null;
    },
  };
}

function skipNestedDogWorkerPlugin(): Plugin {
  const stubPath = path.resolve(
    process.cwd(),
    'src/capygame/capytorio/dogs/CapytorioDogPhysicsBridgeWorkerStub.ts'
  );
  return {
    name: 'capy:skip-nested-dog-worker',
    enforce: 'pre',
    resolveId(source) {
      if (
        source.endsWith('/CapytorioDogPhysicsBridge') ||
        source.endsWith('/CapytorioDogPhysicsBridge.ts') ||
        source === './CapytorioDogPhysicsBridge' ||
        source === './CapytorioDogPhysicsBridge.ts'
      ) {
        return stubPath;
      }
      return null;
    },
  };
}

function disableViteHmrWebSocketPlugin(): Plugin {
  return {
    name: 'capy:disable-vite-hmr-websocket',
    enforce: 'post',
    transform(code, id) {
      if (id.includes('vite/dist/client/client.mjs')) {
        return {
          code: code
            .replace(
              /console\.debug\("\[vite\] connecting\.\.\."\);?/g,
              '/* [vite] hmr websocket disabled */'
            )
            .replace(
              /transport\.connect\(createHMRHandler\(handleMessage\)\);?/g,
              '/* transport.connect disabled when hmr is false */'
            ),
          map: null,
        };
      }
      return null;
    },
  };
}

function simLabNodeShimsPlugin(): Plugin {
  const shims: Record<string, string> = {
    'node:test': path.resolve(process.cwd(), 'src/capygame/capytorio/simlab/shims/nodeTestShim.ts'),
    'node:assert': path.resolve(
      process.cwd(),
      'src/capygame/capytorio/simlab/shims/nodeAssertShim.ts'
    ),
    'node:assert/strict': path.resolve(
      process.cwd(),
      'src/capygame/capytorio/simlab/shims/nodeAssertShim.ts'
    ),
    'node:fs': path.resolve(
      process.cwd(),
      'src/capygame/capytorio/simlab/shims/nodeUnavailableShim.ts'
    ),
    'node:path': path.resolve(
      process.cwd(),
      'src/capygame/capytorio/simlab/shims/nodeUnavailableShim.ts'
    ),
    'node:zlib': path.resolve(
      process.cwd(),
      'src/capygame/capytorio/simlab/shims/nodeUnavailableShim.ts'
    ),
  };
  return {
    name: 'capy:simlab-node-shims',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!Object.prototype.hasOwnProperty.call(shims, source)) return null;
      const normImporter = (importer ?? '').replace(/\\/g, '/');
      if (normImporter.endsWith('.test.ts') || normImporter.includes('/capytorio/simlab/')) {
        return shims[source];
      }
      return null;
    },
  };
}

const PACKAGE_VERSION = (() => {
  try {
    const pkgPath = path.resolve(process.cwd(), 'package.json');
    const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
    return typeof parsed.version === 'string' && parsed.version.trim()
      ? parsed.version.trim()
      : '1.155.2';
  } catch {
    return '1.155.2';
  }
})();

// Android/TWA build number (twa-manifest.json appVersionCode), surfaced in telemetry reports.
const BUILD_VERSION_CODE = (() => {
  try {
    const twaPath = path.resolve(process.cwd(), 'twa-manifest.json');
    const parsed = JSON.parse(fs.readFileSync(twaPath, 'utf8')) as { appVersionCode?: number };
    return typeof parsed.appVersionCode === 'number' && Number.isFinite(parsed.appVersionCode)
      ? String(parsed.appVersionCode)
      : '';
  } catch {
    return '';
  }
})();

// Commit SHA of the checked-out tree (falls back to GITHUB_SHA in CI, then empty).
const BUILD_COMMIT_SHA = (() => {
  try {
    const gitDir = path.resolve(process.cwd(), '.git');
    const headPath = fs.statSync(gitDir).isDirectory() ? path.join(gitDir, 'HEAD') : '';
    if (headPath) {
      const head = fs.readFileSync(headPath, 'utf8').trim();
      if (/^[0-9a-f]{40}$/i.test(head)) return head.toLowerCase();
      const ref = /^ref:\s*(.+)$/.exec(head)?.[1];
      if (ref) {
        const refPath = path.join(gitDir, ref);
        if (fs.existsSync(refPath)) {
          const sha = fs.readFileSync(refPath, 'utf8').trim();
          if (/^[0-9a-f]{40}$/i.test(sha)) return sha.toLowerCase();
        }
        const packed = path.join(gitDir, 'packed-refs');
        if (fs.existsSync(packed)) {
          const line = fs
            .readFileSync(packed, 'utf8')
            .split('\n')
            .find((l) => l.trim().endsWith(` ${ref}`));
          const sha = line?.split(' ')[0]?.trim();
          if (sha && /^[0-9a-f]{40}$/i.test(sha)) return sha.toLowerCase();
        }
      }
    }
  } catch {
    // Fall through to CI env
  }
  const envSha = (process.env.GITHUB_SHA || '').trim();
  return /^[0-9a-f]{40}$/i.test(envSha) ? envSha.toLowerCase() : '';
})();

export default defineConfig(({ command }) => {
  if (command === 'build') {
    process.env.NODE_ENV = 'production';
  }
  return {
    base: './',
    resolve: {
      alias: {
        '@capytorio': path.resolve(process.cwd(), 'src/capygame/capytorio'),
        '@universe': path.resolve(process.cwd(), 'src/capygame/universe'),
        '@forest': path.resolve(process.cwd(), 'src/capygame/forest'),
      },
    },
    define: {
      __CAPYGAME_VERSION__: JSON.stringify(PACKAGE_VERSION),
      __CAPYGAME_BUILD_CODE__: JSON.stringify(BUILD_VERSION_CODE),
      __CAPYGAME_BUILD_SHA__: JSON.stringify(BUILD_COMMIT_SHA),
      __CAPYGAME_BUILD_TIME__: JSON.stringify(command === 'build' ? new Date().toISOString() : ''),
    },
  plugins: [
    lucideDirectImportsPlugin(),
    simLabNodeShimsPlugin(),
    react(),
    tailwindcss(),
    disableViteHmrWebSocketPlugin(),
    capytorioCatalogManifestPlugin(),
  ],
  worker: {
    format: 'es',
    plugins: () => [skipNestedDogWorkerPlugin()],
    rolldownOptions: {
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            {
              debugName: 'worker-chunks',
              name(id) {
                const norm = id.replace(/\\/g, '/');
          if (norm.includes('/src/capygame/capytorio/mapgen/noiseWasm/spaceAgeNoiseData')) {
            return 'worker-capytorio-mapgen-data';
          }
          if (
            norm.includes('/src/capygame/capytorio/mapgen/') ||
            norm.includes('/src/capygame/capytorio/render/CapytorioAdaptiveLod') ||
            norm.includes('/src/capygame/capytorio/core/CapytorioMapExchangeCodec')
          ) {
            return 'worker-capytorio-mapgen';
          }
          if (
            norm.includes('/src/capygame/capytorio/core/CapytorioBlueprintCodec') ||
            norm.includes('/src/capygame/capytorio/core/CapytorioBlueprintService') ||
            norm.includes('/src/capygame/capytorio/core/CapytorioBlueprintContracts')
          ) {
            return 'worker-capytorio-blueprints';
          }
          if (
            norm.includes('/src/capygame/engine/SpatialHashGrid2D') ||
            norm.includes('/src/capygame/engine/SurfaceCollisionMath') ||
            norm.includes('/src/capygame/engine/OrbitalFlightPhysics') ||
            norm.includes('/src/capygame/engine/UniverseScaleMath') ||
            norm.includes('/src/capygame/engine/GameplayFunMath') ||
            norm.includes('/src/capygame/engine/physics/QuadrupedGaitSolver') ||
            norm.includes('/src/capygame/engine/gpu/ProfilerHooks') ||
            norm.includes('/src/capygame/universe/forestMicroSpecimens') ||
            norm.includes('/src/capygame/config/appVersion') ||
            norm.includes('/src/capygame/types.ts') ||
            norm.includes('/src/capygame/capytorio/simlab/SimLabObserver')
          ) {
            return 'worker-capytorio-shared';
          }
          if (
            norm.includes('/src/capygame/capytorio/core/CapytorioExternalIdCodec') ||
            norm.includes('/src/capygame/capytorio/core/CapytorioData') ||
            norm.includes('/src/capygame/capytorio/core/CapytorioSimConstants') ||
            norm.includes('/src/capygame/capytorio/core/CapytorioLuaParser') ||
            norm.includes('/src/capygame/capytorio/core/CapytorioTriggerTechs') ||
            norm.includes('/src/capygame/capytorio/core/CapytorioTechModifiers') ||
            norm.includes('/src/capygame/capytorio/core/CapytorioTechListModel') ||
            norm.includes('/src/capygame/capytorio/sim/CapytorioSurfaceState')
          ) {
            return 'worker-capytorio-catalog';
          }
          if (
            norm.includes('/src/capygame/capytorio/networks/') ||
            norm.includes('/src/capygame/capytorio/belt/') ||
            norm.includes('/src/capygame/capytorio/sim/CapytorioBeltTransportLine') ||
            norm.includes('/src/capygame/capytorio/sim/CapytorioPollutionGrid') ||
            norm.includes('/src/capygame/capytorio/sim/CapytorioSpoilageSystem') ||
            norm.includes('/src/capygame/capytorio/sim/CapytorioHeroPathfinder') ||
            norm.includes('/src/capygame/capytorio/core/CapytorioCraftingQueue') ||
            norm.includes('/src/capygame/capytorio/core/CapytorioLogisticsMath') ||
            norm.includes('/src/capygame/capytorio/core/CapytorioBeltConnectivity') ||
            norm.includes('/src/capygame/capytorio/core/CapytorioMinHeap') ||
            norm.includes('/src/capygame/capytorio/core/CapytorioBeltTiers') ||
            norm.includes('/src/capygame/capytorio/core/CapytorioSmartDragPlanner') ||
            norm.includes('/src/capygame/capytorio/core/CapytorioSmartDragController')
          ) {
            return 'worker-capytorio-networks';
          }
          if (
            norm.includes('/src/capygame/capytorio/core/CapytorioSerializer') ||
            norm.includes('/src/capygame/capytorio/core/CapytorioSaveEnvelope')
          ) {
            return 'worker-capytorio-save';
          }
          if (norm.includes('/src/capygame/capytorio/dogs/')) {
            return 'worker-capytorio-dogs';
          }
          if (norm.includes('/src/capygame/capytorio/rail/')) {
            return 'worker-capytorio-rails';
          }
          if (norm.includes('/src/capygame/capytorio/planets/lava/')) {
            return 'worker-capytorio-planet-lava';
          }
          if (norm.includes('/src/capygame/capytorio/planets/zappy/')) {
            return 'worker-capytorio-planet-zappy';
          }
          if (norm.includes('/src/capygame/capytorio/planets/swamp/')) {
            return 'worker-capytorio-planet-swamp';
          }
          if (norm.includes('/src/capygame/capytorio/planets/penguin/')) {
            return 'worker-capytorio-planet-penguin';
          }
          if (norm.includes('/src/capygame/capytorio/bio/')) {
            return 'worker-capytorio-bio-sim';
          }
          if (norm.includes('/src/capygame/capytorio/space/')) {
            return 'worker-capytorio-space';
          }
          if (
            norm.includes('/src/capygame/capytorio/sim/CapytorioSpoilageSystem') ||
            norm.includes('/src/capygame/capytorio/sim/CapytorioPollutionGrid') ||
            norm.includes('/src/capygame/capytorio/sim/CapytorioSpacePlatform') ||
            norm.includes('/src/capygame/capytorio/sim/CapytorioPlanetSurfaceManager') ||
            norm.includes('/src/capygame/capytorio/sim/CapytorioThermal') ||
            norm.includes('/src/capygame/capytorio/sim/CapytorioQuality')
          ) {
            return 'worker-capytorio-sim-subsystems';
          }
          if (
            norm.includes('/src/capygame/capytorio/sim/CapytorioInserterStep') ||
            norm.includes('/src/capygame/capytorio/sim/CapytorioProductionSteps') ||
            norm.includes('/src/capygame/capytorio/sim/CapytorioBeltTopologyManager')
          ) {
            return 'worker-capytorio-sim-steps';
          }
          if (norm.includes('/src/capygame/capytorio/sim/CapytorioFactoryEngine')) {
            return 'worker-capytorio-sim';
          }
          return undefined;
              },
            },
          ],
        },
      },
    },
  },
  build: {
    reportCompressedSize: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            {
              debugName: 'main-chunks',
              name(id) {
                const norm = id.replace(/\\/g, '/');
          if (
            norm.includes('/node_modules/react/') ||
            norm.includes('/node_modules/react-dom/') ||
            norm.includes('/node_modules/scheduler/') ||
            norm.includes('/node_modules/lucide-react/') ||
            norm.includes('vite/preload-helper')
          ) {
            return 'vendor-react';
          }
          if (
            norm.includes('/src/capygame/types.ts') ||
            norm.includes('/src/capygame/engine/UniverseScaleMath.ts') ||
            norm.includes('/src/capygame/engine/GameplayFunMath.ts') ||
            norm.includes('/src/capygame/universe/forestMicroSpecimens.ts') ||
            norm.includes('/src/capygame/forest/ForestPlacementMath.ts') ||
            norm.includes('/src/capygame/services/AudioSynthesisMath.ts') ||
            norm.includes('/src/capygame/services/AudioService.ts') ||
            norm.includes('/src/capygame/services/FactoryIdbConstants.ts') ||
            norm.includes('/src/capygame/services/FactoryIdbV2Codec.ts') ||
            norm.includes('/src/capygame/services/FactoryIndexedDbStore.ts') ||
            norm.includes('/src/capygame/services/GameAnalyticsService.ts') ||
            norm.includes('/src/capygame/services/ProgressionService.ts') ||
            norm.includes('/src/capygame/services/SaveCompressionCodec.ts') ||
            norm.includes('/src/capygame/services/SaveSyncMath.ts') ||
            norm.includes('/src/capygame/engine/physics/YuzuGhostRecorder.ts') ||
            norm.includes('/src/capygame/engine/physics/CapyAnatomyExplorerMath.ts') ||
            norm.includes('/src/capygame/engine/physics/QuadrupedGaitSolver.ts') ||
            norm.includes('/src/capygame/config/ProceduralGameConfig.ts') ||
            norm.includes('/src/capygame/config/appVersion.ts') ||
            norm.includes('/src/capygame/engine/SurfaceCollisionMath.ts') ||
            norm.includes('/src/capygame/engine/SpatialHashGrid2D.ts') ||
            norm.includes('/src/capygame/engine/UfoFlightSequence.ts') ||
            norm.includes('/src/capygame/engine/OrbitalFlightPhysics.ts') ||
            norm.includes('/src/capygame/engine/UrlHashRoute.ts') ||
            norm.includes('/src/capygame/engine/WindowUiState.ts') ||
            norm.includes('/src/capygame/capytorio/CapytorioStateGuard.ts') ||
            norm.includes('/src/capygame/capytorio/ui/CapytorioLongPress.ts') ||
            norm.includes('/src/capygame/capytorio/simlab/SimLabObserver.ts')
          ) {
            return 'capy-shared-core';
          }
          if (norm.includes('/src/capygame/engine/gpu/GpuEngineTypes.ts')) {
            return 'capy-gpu-types';
          }
          if (norm.includes('/src/capygame/engine/FocusGuard.ts')) {
            return 'capy-focus-guard';
          }
          if (norm.includes('/src/capygame/engine/TutorialCatalog.ts')) {
            return 'capy-tutorial-catalog';
          }
          if (norm.includes('/node_modules/three/')) {
            return 'vendor-three';
          }
          if (norm.includes('/src/capygame/engine/CapyAnatomyRig.ts')) {
            return 'feature-capy-anatomy';
          }
          if (
            norm.includes('/src/capygame/engine/CapyModelGenerator.ts') ||
            norm.includes('/src/capygame/engine/RealisticWorldEnvironment.ts') ||
            norm.includes('/src/capygame/engine/ChronoVesselRig.ts') ||
            (norm.includes('/src/capygame/engine/gpu/') &&
              !norm.includes('/GpuEngineTypes.ts')) ||
            (norm.includes('/src/capygame/engine/physics/') &&
              !norm.includes('/YuzuGhostRecorder.ts') &&
              !norm.includes('/CapyAnatomyExplorerMath.ts') &&
              !norm.includes('/QuadrupedGaitSolver.ts'))
          ) {
            return 'capy-world-renderer';
          }
          if (
            norm.includes('/src/capygame/universe/SeamlessUniverseSimulator.ts') ||
            norm.includes('/src/capygame/universe/UniverseShaders.ts')
          ) {
            return 'feature-universe';
          }
          if (norm.includes('/src/capygame/capytorio/CapytorioModuleLoader.ts')) {
            return 'CapytorioModuleLoader';
          }
          if (norm.includes('/src/capygame/capytorio/') && norm.endsWith('.test.ts')) {
            const base = path
              .basename(norm, '.test.ts')
              .replace(/^Capytorio/, '')
              .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
              .toLowerCase();
            return `simlab-suite-${base}`;
          }
          if (norm.includes('/src/capygame/capytorio/simlab/ui/')) {
            return 'feature-capytorio-simlab-ui';
          }
          if (norm.includes('/src/capygame/capytorio/simlab/')) {
            return 'feature-capytorio-simlab';
          }
          if (
            norm.includes('/src/capygame/capytorio/core/CapytorioPedia.ts') ||
            norm.includes('/src/capygame/engine/ProjectDocsCatalog.ts') ||
            norm.includes('/src/capygame/engine/ProjectDocsLoader.ts') ||
            norm.includes('/src/capygame/engine/PrPreviewService.ts') ||
            norm.includes('/src/capygame/capytorio/core/CapytorioDataSourceIndex.ts') ||
            norm.includes('/src/capygame/capytorio/ui/CapytorioPediaView.tsx') ||
            norm.includes('/src/capygame/components/CapypediaDocView.tsx') ||
            norm.includes('/src/capygame/components/CapypediaPrPreviewView.tsx')
          ) {
            return 'feature-capytorio-pedia';
          }
          if (
            !norm.includes('/src/capygame/capytorio/CapytorioStateGuard.ts') &&
            !norm.includes('/src/capygame/capytorio/CapytorioModuleLoader.ts') &&
            !norm.includes('/src/capygame/capytorio/ui/CapytorioEntityInfoPanel.tsx') &&
            !norm.includes('/src/capygame/capytorio/ui/CapytorioEntityInfoBeltSection.tsx') &&
            !norm.includes('/src/capygame/capytorio/ui/CapytorioEntityInfoFluidChestSection.tsx') &&
            !norm.includes('/src/capygame/capytorio/ui/CapytorioMachineInspectorModal.tsx') &&
            !norm.includes('/src/capygame/capytorio/ui/CapytorioCircuitConfigSection.tsx') &&
            !norm.includes('/src/capygame/capytorio/ui/CapytorioPediaView.tsx') &&
            !norm.includes('/src/capygame/capytorio/ui/CapytorioWorldGenDrawer.tsx') &&
            !norm.includes('/src/capygame/capytorio/ui/CapytorioWorldGenSync.ts') &&
            !norm.includes('/src/capygame/capytorio/ui/CapytorioTutorialDirectorBar.tsx') &&
            !norm.includes('/src/capygame/capytorio/ui/CapytorioRemoteViewBar.tsx') &&
            !norm.includes('/src/capygame/capytorio/ui/CapytorioMapSearchPanel.tsx') &&
            !norm.includes('/src/capygame/capytorio/ui/CapytorioVictoryBanner.tsx') &&
            !norm.includes('/src/capygame/capytorio/ui/CapytorioBlueprintParamModal.tsx')
          ) {
            if (
              norm.includes('/src/capygame/capytorio/core/CapytorioExternalIdCodec.ts') ||
              norm.includes('/src/capygame/capytorio/core/CapytorioData.ts') ||
              norm.includes('/src/capygame/capytorio/core/CapytorioSimConstants.ts') ||
              norm.includes('/src/capygame/capytorio/core/CapytorioLuaParser.ts') ||
              norm.includes('/src/capygame/capytorio/core/CapytorioPediaResolver.ts') ||
              norm.includes('/src/capygame/capytorio/core/CapytorioTriggerTechs.ts') ||
              norm.includes('/src/capygame/capytorio/core/CapytorioTechModifiers.ts') ||
              norm.includes('/src/capygame/capytorio/core/CapytorioTechListModel.ts') ||
              norm.includes('/src/capygame/capytorio/sim/CapytorioSurfaceState.ts')
            ) {
              return 'feature-capytorio-catalog';
            }
            if (
              norm.includes('/src/capygame/capytorio/networks/CapytorioElectricNetwork.ts') ||
              norm.includes('/src/capygame/capytorio/networks/CapytorioFluidNetwork.ts') ||
              norm.includes('/src/capygame/capytorio/networks/CapytorioSurfaceTileLayer.ts') ||
              norm.includes('/src/capygame/capytorio/networks/CapytorioStatsHistory.ts') ||
              norm.includes('/src/capygame/capytorio/sim/CapytorioBeltTransportLine.ts') ||
              norm.includes('/src/capygame/capytorio/sim/CapytorioPollutionGrid.ts') ||
              norm.includes('/src/capygame/capytorio/sim/CapytorioSpoilageSystem.ts') ||
              norm.includes('/src/capygame/capytorio/core/CapytorioSmartDragPlanner.ts') ||
              norm.includes('/src/capygame/capytorio/core/CapytorioSmartDragController.ts') ||
              norm.includes('/src/capygame/capytorio/core/CapytorioLogisticsMath.ts') ||
              norm.includes('/src/capygame/capytorio/core/CapytorioBeltConnectivity.ts') ||
              norm.includes('/src/capygame/capytorio/core/CapytorioMinHeap.ts') ||
              norm.includes('/src/capygame/capytorio/core/CapytorioBeltTiers.ts') ||
              norm.includes('/src/capygame/capytorio/core/CapytorioCraftingQueue.ts')
            ) {
              return 'feature-capytorio-networks';
            }
            if (
              norm.includes('/src/capygame/capytorio/core/CapytorioSerializer.ts') ||
              norm.includes('/src/capygame/capytorio/core/CapytorioSaveEnvelope.ts')
            ) {
              return 'feature-capytorio-save';
            }
            if (
              norm.includes('/src/capygame/capytorio/core/CapytorioTechDagLayout.ts') ||
              norm.includes('/src/capygame/capytorio/ui/CapytorioTechTreeDag.tsx') ||
              norm.includes('/src/capygame/capytorio/ui/CapytorioGraphsModal.tsx')
            ) {
              return 'feature-capytorio-dag-graphs';
            }
            if (
              norm.includes('/src/capygame/capytorio/ui/CapytorioSlotIcon.tsx') ||
              norm.includes('/src/capygame/capytorio/icons/')
            ) {
              return 'feature-capytorio-icons';
            }
            if (norm.includes('/src/capygame/capytorio/dogs/')) {
              return 'feature-capytorio-dogs';
            }
            if (norm.includes('/src/capygame/capytorio/bio/render/CapytorioBioExtendedModels')) {
              return 'feature-capytorio-bio-extended-models';
            }
            if (norm.includes('/src/capygame/capytorio/bio/render/CapytorioBioIndustryModels')) {
              return 'feature-capytorio-bio-industry-models';
            }
            if (norm.includes('/src/capygame/capytorio/bio/render/CapytorioBioFrontierModels')) {
              return 'feature-capytorio-bio-frontier-models';
            }
            if (norm.includes('/src/capygame/capytorio/bio/render/CapytorioBioModels')) {
              return 'feature-capytorio-bio-models';
            }
            if (norm.includes('/src/capygame/capytorio/bio/render/')) {
              return 'feature-capytorio-bio-3d';
            }
            if (norm.includes('/src/capygame/capytorio/bio/')) {
              return 'feature-capytorio-bio-sim';
            }
            if (
              (norm.includes('/src/capygame/capytorio/render/') &&
                !norm.includes('/src/capygame/capytorio/render/CapytorioAdaptiveLod.ts')) ||
              norm.includes('/src/capygame/capytorio/mapgen/CapytorioPlanetarySurfaceLayer.ts')
            ) {
              return 'feature-capytorio-3d';
            }
            if (norm.includes('/src/capygame/capytorio/mapgen/noiseWasm/spaceAgeNoiseData')) {
              return 'feature-capytorio-mapgen-data';
            }
            if (
              norm.includes('/src/capygame/capytorio/mapgen/') ||
              norm.includes('/src/capygame/capytorio/render/CapytorioAdaptiveLod.ts') ||
              norm.includes('/src/capygame/capytorio/core/CapytorioMapExchangeCodec.ts')
            ) {
              return 'feature-capytorio-mapgen';
            }
            if (
              norm.includes('/src/capygame/capytorio/tutorial/CapytorioTutorialSpatialCore') ||
              norm.includes('/src/capygame/capytorio/tutorial/CapytorioMiningArrayPlanner') ||
              norm.includes('/src/capygame/capytorio/tutorial/CapytorioTutorialZonePlanner') ||
              norm.includes('/src/capygame/capytorio/tutorial/CapytorioTutorialRouters') ||
              norm.includes('/src/capygame/capytorio/tutorial/CapytorioTutorialPowerRouter') ||
              norm.includes('/src/capygame/capytorio/tutorial/CapytorioTutorialStampEngine') ||
              norm.includes('/src/capygame/capytorio/tutorial/CapytorioTutorialRunnerCore') ||
              norm.includes('/src/capygame/capytorio/tutorial/CapytorioTutorialTestHelpers') ||
              norm.includes('/src/capygame/capytorio/tutorial/CapytorioRecipeDagSolver') ||
              norm.includes('/src/capygame/capytorio/tutorial/planets/CapytorioPlanetTutorialBase') ||
              norm.includes('/src/capygame/capytorio/tutorial/planets/CapytorioPlanetBuildHelpers')
            ) {
              return 'feature-capytorio-tutorial-core';
            }
            if (norm.includes('/src/capygame/capytorio/tutorial/CapytorioStarterTutorial')) {
              return 'feature-capytorio-tutorial-starter';
            }
            if (norm.includes('/src/capygame/capytorio/tutorial/CapytorioCoalPowerTutorial')) {
              return 'feature-capytorio-tutorial-coal';
            }
            if (
              norm.includes('/src/capygame/capytorio/tutorial/CapytorioTutorialBayGenerator') ||
              norm.includes('/src/capygame/capytorio/tutorial/CapytorioTutorialSpinePlanner') ||
              norm.includes('/src/capygame/capytorio/tutorial/CapytorioTutorialCorridorRouter') ||
              norm.includes('/src/capygame/capytorio/tutorial/CapytorioFactorySupplyRegistry') ||
              norm.includes('/src/capygame/capytorio/tutorial/CapytorioFactoryLibrary')
            ) {
              return 'feature-capytorio-tutorial-layout';
            }
            if (norm.includes('/src/capygame/capytorio/tutorial/systems/')) {
              return 'feature-capytorio-tutorial-systems';
            }
            if (norm.includes('/src/capygame/capytorio/tutorial/advanced/')) {
              return 'feature-capytorio-tutorial-advanced';
            }
            if (norm.includes('/src/capygame/capytorio/tutorial/planets/lava/')) {
              return 'feature-capytorio-tutorial-planet-lava';
            }
            if (norm.includes('/src/capygame/capytorio/tutorial/planets/zappy/')) {
              return 'feature-capytorio-tutorial-planet-zappy';
            }
            if (norm.includes('/src/capygame/capytorio/tutorial/planets/swamp/')) {
              return 'feature-capytorio-tutorial-planet-swamp';
            }
            if (norm.includes('/src/capygame/capytorio/tutorial/planets/penguin/')) {
              return 'feature-capytorio-tutorial-planet-penguin';
            }
            if (norm.includes('/src/capygame/capytorio/tutorial/space/')) {
              return 'feature-capytorio-tutorial-spaceship';
            }
            if (norm.includes('/src/capygame/capytorio/tutorial/endgame/')) {
              return 'feature-capytorio-tutorial-endgame';
            }
            if (norm.includes('/src/capygame/capytorio/tutorial/bio/')) {
              return 'feature-capytorio-tutorial-bio';
            }
            if (
              norm.includes('/src/capygame/capytorio/tutorial/CapytorioTutorialScience') ||
              norm.includes('/src/capygame/capytorio/tutorial/CapytorioTutorialSpaceScience')
            ) {
              return 'feature-capytorio-tutorial-science';
            }
            if (
              norm.includes('/src/capygame/capytorio/sim/CapytorioPlayController.ts') ||
              norm.includes('/src/capygame/capytorio/sim/CapytorioRailAndBeltPlannerController.ts') ||
              norm.includes('/src/capygame/capytorio/sim/CapytorioBlueprintClipboardController.ts') ||
              norm.includes('/src/capygame/capytorio/sim/CapytorioTutorialDriver.ts') ||
              norm.includes('/src/capygame/capytorio/sim/CapytorioHeroMovementController.ts') ||
              norm.includes('/src/capygame/capytorio/sim/CapytorioHeroPathfinder.ts') ||
              norm.includes('/src/capygame/capytorio/sim/CapytorioUniverseManager.ts') ||
              norm.includes('/src/capygame/capytorio/sim/CapytorioUpsScheduler.ts') ||
              norm.includes('/src/capygame/capytorio/sim/CapytorioBackgroundSimBridge.ts')
            ) {
              return 'feature-capytorio-controller';
            }
            if (
              norm.includes('/src/capygame/capytorio/networks/CapytorioHeatNetwork.ts') ||
              norm.includes('/src/capygame/capytorio/networks/CapytorioQualitySystem.ts')
            ) {
              return 'feature-capytorio-thermal-quality';
            }
            if (
              norm.includes('/src/capygame/capytorio/networks/CapytorioCircuitNetwork.ts') ||
              norm.includes('/src/capygame/capytorio/networks/CapytorioCircuitReadHelpers.ts') ||
              norm.includes('/src/capygame/capytorio/networks/CapytorioBotNetwork.ts') ||
              norm.includes('/src/capygame/capytorio/networks/CapytorioEquipmentGrid.ts')
            ) {
              return 'feature-capytorio-circuits-bots';
            }
            if (
              norm.includes('/src/capygame/capytorio/rail/') ||
              norm.includes('/src/capygame/capytorio/ui/CapytorioTrainInspectorModal.tsx') ||
              norm.includes('/src/capygame/capytorio/ui/CapytorioVehicleHudBar.tsx')
            ) {
              return 'feature-capytorio-rails';
            }
            if (
              norm.includes('/src/capygame/capytorio/belt/') ||
              norm.includes('/src/capygame/capytorio/ui/CapytorioBeltPlannerBar.tsx')
            ) {
              return 'feature-capytorio-belt-planner';
            }
            if (norm.includes('/src/capygame/capytorio/space/')) {
              return 'feature-capytorio-space';
            }
            if (norm.includes('/src/capygame/capytorio/planets/lava/')) {
              return 'feature-capytorio-planet-lava';
            }
            if (norm.includes('/src/capygame/capytorio/planets/zappy/')) {
              return 'feature-capytorio-planet-zappy';
            }
            if (norm.includes('/src/capygame/capytorio/planets/swamp/')) {
              return 'feature-capytorio-planet-swamp';
            }
            if (norm.includes('/src/capygame/capytorio/planets/penguin/')) {
              return 'feature-capytorio-planet-penguin';
            }
            if (
              norm.includes('/src/capygame/capytorio/core/CapytorioBlueprintCodec.ts') ||
              norm.includes('/src/capygame/capytorio/core/CapytorioBlueprintService.ts')
            ) {
              return 'feature-capytorio-blueprints';
            }
            if (norm.includes('/src/capygame/capytorio/ui/')) {
              return 'feature-capytorio-hud';
            }
            if (
              norm.includes('/src/capygame/capytorio/sim/CapytorioInserterStep.ts') ||
              norm.includes('/src/capygame/capytorio/sim/CapytorioProductionSteps.ts') ||
              norm.includes('/src/capygame/capytorio/sim/CapytorioBeltTopologyManager.ts')
            ) {
              return 'feature-capytorio-sim-steps';
            }
            if (norm.includes('/src/capygame/capytorio/')) {
              return 'feature-capytorio-sim';
            }
          }
          return undefined;
              },
            },
          ],
        },
      },
    },
  },
  optimizeDeps: {
    entries: ['index.html'],
    noDiscovery: true,
    holdUntilCrawlEnd: false,
    exclude: ['@dimforge/rapier3d-compat'],
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'lucide-react',
      'three',
      'three/examples/jsm/environments/RoomEnvironment.js',
      'three/examples/jsm/lights/RectAreaLightUniformsLib.js',
      'three/examples/jsm/postprocessing/EffectComposer.js',
      'three/examples/jsm/postprocessing/OutputPass.js',
      'three/examples/jsm/postprocessing/Pass.js',
      'three/examples/jsm/postprocessing/ShaderPass.js',
      'three/examples/jsm/postprocessing/UnrealBloomPass.js',
      'three/examples/jsm/shaders/CopyShader.js',
      'three/examples/jsm/shaders/FXAAShader.js',
    ],
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts: true,
    hmr: false,
    watch: {
      ignored: [
        '**/node_modules/**',
        '**/.playwright-cli/**',
        '**/.aistudio/**',
        '**/dist/**',
        '**/docs/**',
        '**/scripts/**',
        '**/public/assets/**',
      ],
    },
  },
  };
});

