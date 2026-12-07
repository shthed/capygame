import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function capytorioCatalogManifestPlugin(): Plugin {
  let built = false;
  return {
    name: 'capy:build-capytorio-catalog-manifest',
    apply: 'build',
    buildStart() {
      if (built) return;
      built = true;
      const tsxCli = path.resolve(process.cwd(), 'node_modules/tsx/dist/cli.mjs');
      const scriptPath = path.resolve(process.cwd(), 'scripts/build-capytorio-catalog-manifest.mjs');
      if (fs.existsSync(tsxCli) && fs.existsSync(scriptPath)) {
        execFileSync(process.execPath, [tsxCli, scriptPath], { stdio: 'inherit' });
      }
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

const PACKAGE_VERSION = (() => {
  try {
    const pkgPath = path.resolve(process.cwd(), 'package.json');
    const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
    return typeof parsed.version === 'string' && parsed.version.trim()
      ? parsed.version.trim()
      : '1.87.1';
  } catch {
    return '1.87.1';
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
    define: {
      __CAPYGAME_VERSION__: JSON.stringify(PACKAGE_VERSION),
      __CAPYGAME_BUILD_CODE__: JSON.stringify(BUILD_VERSION_CODE),
      __CAPYGAME_BUILD_SHA__: JSON.stringify(BUILD_COMMIT_SHA),
      __CAPYGAME_BUILD_TIME__: JSON.stringify(command === 'build' ? new Date().toISOString() : ''),
    },
  plugins: [react(), tailwindcss(), disableViteHmrWebSocketPlugin(), capytorioCatalogManifestPlugin()],
  worker: {
    format: 'es',
    rollupOptions: {
      output: {
        manualChunks(id) {
          const norm = id.replace(/\\/g, '/');
          if (norm.includes('/src/capygame/engine/capytorio/factorioMapgen/spaceAgeNoiseData')) {
            return 'worker-capytorio-mapgen-data';
          }
          if (
            norm.includes('/src/capygame/engine/capytorio/factorioMapgen/') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioTerrainGen') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioMacroTerrainKernel') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioOrbitalLodMath') ||
            norm.includes('/src/capygame/engine/capytorio/FactorioMapExchangeCodec')
          ) {
            return 'worker-capytorio-mapgen';
          }
          if (
            norm.includes('/src/capygame/engine/FactorioBlueprintCodec') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioBlueprintService') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioBlueprintContracts')
          ) {
            return 'worker-capytorio-blueprints';
          }
          if (
            norm.includes('/src/capygame/engine/CapytorioData') ||
            norm.includes('/src/capygame/engine/CapytorioLuaParser') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioTriggerTechs') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioTechModifiers')
          ) {
            return 'worker-capytorio-catalog';
          }
          if (
            norm.includes('/src/capygame/engine/capytorio/CapytorioElectricNetwork') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioFluidNetwork') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioHeatNetwork') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioQualitySystem') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioCircuitNetwork') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioBotNetwork') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioEquipmentGrid') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioSurfaceTileLayer') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioCraftingQueue') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioLogisticsMath') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioSmartDragPlanner')
          ) {
            return 'worker-capytorio-networks';
          }
          if (norm.includes('/src/capygame/engine/capytorio/CapytorioSerializer')) {
            return 'worker-capytorio-save';
          }
          if (
            norm.includes('/src/capygame/engine/capytorio/CapytorioSausageDogSystem') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioCombatProjectilePool') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioDogPhysicsKernel') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioDogPhysicsBridge') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioTurretCombatMath') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioFallenTreeSystem')
          ) {
            return 'worker-capytorio-dogs';
          }
          if (
            norm.includes('/src/capygame/engine/capytorio/CapytorioRailGeometry') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioRailNetwork') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioRailPlanner') ||
            norm.includes('/src/capygame/engine/capytorio/CapytorioVehicleSystem')
          ) {
            return 'worker-capytorio-rails';
          }
          if (norm.includes('/src/capygame/engine/capytorio/planets/vulcanus/')) {
            return 'worker-capytorio-planet-vulcanus';
          }
          if (norm.includes('/src/capygame/engine/capytorio/planets/fulgora/')) {
            return 'worker-capytorio-planet-fulgora';
          }
          if (norm.includes('/src/capygame/engine/capytorio/planets/gleba/')) {
            return 'worker-capytorio-planet-gleba';
          }
          if (norm.includes('/src/capygame/engine/capytorio/planets/aquilo/')) {
            return 'worker-capytorio-planet-aquilo';
          }
          if (norm.includes('/src/capygame/engine/CapytorioFactoryEngine')) {
            return 'worker-capytorio-sim';
          }
          return undefined;
        },
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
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
            norm.includes('/src/capygame/engine/forestMicroSpecimens.ts') ||
            norm.includes('/src/capygame/engine/controllers/ForestPlacementMath.ts') ||
            norm.includes('/src/capygame/services/AudioSynthesisMath.ts') ||
            norm.includes('/src/capygame/services/AudioService.ts') ||
            norm.includes('/src/capygame/services/FactoryIdbConstants.ts') ||
            norm.includes('/src/capygame/services/FactoryIndexedDbStore.ts') ||
            norm.includes('/src/capygame/services/GameAnalyticsService.ts') ||
            norm.includes('/src/capygame/services/ProgressionService.ts') ||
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
            norm.includes('/src/capygame/engine/capytorio/CapytorioStateGuard.ts')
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
            norm.includes('/src/capygame/engine/SeamlessUniverseSimulator.ts') ||
            norm.includes('/src/capygame/engine/UniverseShaders.ts') ||
            norm.includes('/src/capygame/engine/universe/')
          ) {
            return 'feature-universe';
          }
          if (
            norm.includes('/src/capygame/engine/CapytorioPedia.ts') ||
            norm.includes('/src/capygame/engine/ProjectDocsCatalog.ts') ||
            norm.includes('/src/capygame/engine/ProjectDocsLoader.ts') ||
            norm.includes('/src/capygame/engine/PrPreviewService.ts') ||
            norm.includes('/src/capygame/engine/capytorio/FactorioDataSourceIndex.ts') ||
            norm.includes('/src/capygame/components/CapytorioPediaView.tsx') ||
            norm.includes('/src/capygame/components/CapypediaDocView.tsx') ||
            norm.includes('/src/capygame/components/CapypediaPrPreviewView.tsx')
          ) {
            return 'feature-capytorio-pedia';
          }
          if (
            !norm.includes('/src/capygame/engine/capytorio/CapytorioStateGuard.ts') &&
            !norm.includes('/src/capygame/engine/capytorio/CapytorioModuleLoader.ts') &&
            !norm.includes('/src/capygame/components/CapytorioEntityInfoPanel.tsx') &&
            !norm.includes('/src/capygame/components/CapytorioPediaView.tsx') &&
            !norm.includes('/src/capygame/components/capytorio/CapytorioWorldGenDrawer.tsx') &&
            !norm.includes('/src/capygame/components/capytorio/CapytorioWorldGenSync.ts') &&
            !norm.includes('/src/capygame/components/CapytorioTutorialDirectorBar.tsx') &&
            !norm.includes('/src/capygame/components/capytorio/CapytorioRemoteViewBar.tsx') &&
            !norm.includes('/src/capygame/components/capytorio/CapytorioMapSearchPanel.tsx') &&
            !norm.includes('/src/capygame/components/capytorio/CapytorioVictoryBanner.tsx')
          ) {
            if (
              norm.includes('/src/capygame/engine/CapytorioData.ts') ||
              norm.includes('/src/capygame/engine/CapytorioLuaParser.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioPediaResolver.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioTriggerTechs.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioTechModifiers.ts')
            ) {
              return 'feature-capytorio-catalog';
            }
            if (
              norm.includes('/src/capygame/engine/capytorio/CapytorioElectricNetwork.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioFluidNetwork.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioSurfaceTileLayer.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioSmartDragPlanner.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioLogisticsMath.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioCraftingQueue.ts')
            ) {
              return 'feature-capytorio-networks';
            }
            if (norm.includes('/src/capygame/engine/capytorio/CapytorioSerializer.ts')) {
              return 'feature-capytorio-save';
            }
            if (
              norm.includes('/src/capygame/engine/capytorio/CapytorioTechDagLayout.ts') ||
              norm.includes('/src/capygame/components/capytorio/CapytorioTechTreeDag.tsx')
            ) {
              return 'feature-capytorio-dag-graphs';
            }
            if (
              norm.includes('/src/capygame/components/CapytorioSlotIcon.tsx') ||
              norm.includes('/src/capygame/components/capytorio/CapytorioLongPress.ts')
            ) {
              return 'feature-capytorio-icons';
            }
            if (
              norm.includes('/src/capygame/engine/capytorio/CapytorioSausageDogSystem.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioCombatProjectilePool.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioDogPhysicsKernel.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioDogPhysicsBridge.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioTurretCombatMath.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioSausageDogRenderer.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioFallenTreeSystem.ts')
            ) {
              return 'feature-capytorio-dogs';
            }
            if (
              norm.includes('/src/capygame/engine/CapytorioMeshBuilder.ts') ||
              norm.includes('/src/capygame/engine/CapytorioAltIconRenderer.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioPlanetarySurfaceLayer.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioVariantModels.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioPowerWireRenderer.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioFluidPipeRenderer.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioAdaptiveLod.ts')
            ) {
              return 'feature-capytorio-3d';
            }
            if (norm.includes('/src/capygame/engine/capytorio/factorioMapgen/spaceAgeNoiseData')) {
              return 'feature-capytorio-mapgen-data';
            }
            if (
              norm.includes('/src/capygame/engine/capytorio/factorioMapgen/') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioTerrainGen.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioMacroTerrainKernel.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioOrbitalLodMath.ts') ||
              norm.includes('/src/capygame/engine/capytorio/FactorioMapExchangeCodec.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioMapSearch.ts')
            ) {
              return 'feature-capytorio-mapgen';
            }
            if (
              norm.includes('/src/capygame/engine/capytorio/CapytorioTutorialSpatialCore') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioTutorialZonePlanner') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioTutorialRouters') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioTutorialPowerRouter') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioTutorialStampEngine') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioTutorialRunnerCore') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioRecipeDagSolver')
            ) {
              return 'feature-capytorio-tutorial-core';
            }
            if (norm.includes('/src/capygame/engine/capytorio/CapytorioStarterTutorial')) {
              return 'feature-capytorio-tutorial-starter';
            }
            if (norm.includes('/src/capygame/engine/capytorio/CapytorioCoalPowerTutorial')) {
              return 'feature-capytorio-tutorial-coal';
            }
            if (norm.includes('/src/capygame/engine/capytorio/CapytorioTutorialScience')) {
              return 'feature-capytorio-tutorial-science';
            }
            if (
              norm.includes('/src/capygame/engine/capytorio/CapytorioPlayController.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioUniverseManager.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioSurfaceState.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioUpsScheduler.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioBackgroundSimBridge.ts')
            ) {
              return 'feature-capytorio-controller';
            }
            if (
              norm.includes('/src/capygame/engine/capytorio/CapytorioHeatNetwork.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioQualitySystem.ts')
            ) {
              return 'feature-capytorio-thermal-quality';
            }
            if (
              norm.includes('/src/capygame/engine/capytorio/CapytorioCircuitNetwork.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioBotNetwork.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioEquipmentGrid.ts')
            ) {
              return 'feature-capytorio-circuits-bots';
            }
            if (
              norm.includes('/src/capygame/engine/capytorio/CapytorioRailGeometry.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioRailNetwork.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioRailPlanner.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioVehicleSystem.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioRailRenderer.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioRailVehicleModels.ts') ||
              norm.includes('/src/capygame/components/capytorio/CapytorioTrainInspectorModal.tsx') ||
              norm.includes('/src/capygame/components/capytorio/CapytorioVehicleHudBar.tsx')
            ) {
              return 'feature-capytorio-rails';
            }
            if (
              norm.includes('/src/capygame/engine/capytorio/CapytorioSpaceContracts.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioSpacePlatformEngine.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioSpacePlatformRenderer.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioOrbitalLogistics.ts')
            ) {
              return 'feature-capytorio-space';
            }
            if (norm.includes('/src/capygame/engine/capytorio/planets/vulcanus/')) {
              return 'feature-capytorio-planet-vulcanus';
            }
            if (norm.includes('/src/capygame/engine/capytorio/planets/fulgora/')) {
              return 'feature-capytorio-planet-fulgora';
            }
            if (norm.includes('/src/capygame/engine/capytorio/planets/gleba/')) {
              return 'feature-capytorio-planet-gleba';
            }
            if (norm.includes('/src/capygame/engine/capytorio/planets/aquilo/')) {
              return 'feature-capytorio-planet-aquilo';
            }
            if (
              norm.includes('/src/capygame/engine/FactorioBlueprintCodec.ts') ||
              norm.includes('/src/capygame/engine/capytorio/CapytorioBlueprintService.ts') ||
              norm.includes('/src/capygame/components/capytorio/CapytorioBlueprintParamModal.tsx')
            ) {
              return 'feature-capytorio-blueprints';
            }
            if (
              norm.includes('/src/capygame/engine/Capytorio') ||
              norm.includes('/src/capygame/engine/capytorio/')
            ) {
              return 'feature-capytorio-sim';
            }
            if (
              norm.includes('/src/capygame/components/Capytorio') ||
              norm.includes('/src/capygame/components/capytorio/')
            ) {
              return 'feature-capytorio-hud';
            }
          }
          return undefined;
        },
      },
    },
  },
  optimizeDeps: {
    entries: ['index.html'],
    noDiscovery: true,
    holdUntilCrawlEnd: false,
    esbuildOptions: {
      sourcemap: false,
    },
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

