import {
  CAPYPEDIA_DOC_ASSETS_LICENSE_ENTRY_ID,
  CAPYPEDIA_DOC_CAPYTORIO_ENTRY_ID,
  CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID,
  CAPYPEDIA_DOC_CONTRIBUTING_ENTRY_ID,
  CAPYPEDIA_DOC_GAME_ENTRY_ID,
  CAPYPEDIA_DOC_LICENSE_ENTRY_ID,
  CAPYPEDIA_DOC_README_ENTRY_ID,
  CAPYPEDIA_DOC_SECURITY_ENTRY_ID,
  CAPYPEDIA_DOC_SUPPORT_ENTRY_ID,
  CAPYPEDIA_DOC_TESTING_ENTRY_ID,
  CAPYPEDIA_DOC_THIRD_PARTY_ENTRY_ID,
  type CapypediaProjectDocId,
} from './ProjectDocsCatalog';

type RawDocImporter = () => Promise<{ default: string }>;

const DOC_IMPORTERS: Readonly<Record<CapypediaProjectDocId, RawDocImporter>> = {
  [CAPYPEDIA_DOC_README_ENTRY_ID]: () => import('../../../README.md?raw'),
  [CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID]: () => import('../../../CHANGELOG.md?raw'),
  [CAPYPEDIA_DOC_GAME_ENTRY_ID]: () => import('../../../GAME.md?raw'),
  [CAPYPEDIA_DOC_CAPYTORIO_ENTRY_ID]: () => import('../../../CAPYTORIO.md?raw'),
  [CAPYPEDIA_DOC_TESTING_ENTRY_ID]: () => import('../../../TESTING.md?raw'),
  [CAPYPEDIA_DOC_CONTRIBUTING_ENTRY_ID]: () => import('../../../CONTRIBUTING.md?raw'),
  [CAPYPEDIA_DOC_SUPPORT_ENTRY_ID]: () => import('../../../SUPPORT.md?raw'),
  [CAPYPEDIA_DOC_SECURITY_ENTRY_ID]: () => import('../../../SECURITY.md?raw'),
  [CAPYPEDIA_DOC_LICENSE_ENTRY_ID]: () => import('../../../LICENSE?raw'),
  [CAPYPEDIA_DOC_ASSETS_LICENSE_ENTRY_ID]: () => import('../../../ASSETS_LICENSE.md?raw'),
  [CAPYPEDIA_DOC_THIRD_PARTY_ENTRY_ID]: () => import('../../../THIRD_PARTY_LICENSES.md?raw'),
};

const loadedDocCache = new Map<CapypediaProjectDocId, string>();

/**
 * Lazily loads a single bundled project documentation file on demand so zero documentation bytes
 * enter the cold-boot bundle or eager Capypedia chunk.
 */
export async function loadProjectDocRawMarkdown(docId: CapypediaProjectDocId): Promise<string> {
  const cached = loadedDocCache.get(docId);
  if (cached !== undefined) return cached;
  const loader = DOC_IMPORTERS[docId];
  const mod = await loader();
  const content = typeof mod.default === 'string' ? mod.default : String(mod.default ?? '');
  loadedDocCache.set(docId, content);
  return content;
}
