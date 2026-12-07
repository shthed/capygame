/**
 * Pure deterministic Kahn topological layered DAG layout solver for all 275
 * Factorio 2.1.26 technologies.
 *
 * Chunk target: `feature-capytorio-dag-graphs` (lazy-loaded on demand when opening
 * the Visual Tech Tree DAG view).
 */

import type { CapytorioTechId, CapytorioTechSpec } from './CapytorioData';
import {
  classifyTechPlanet,
  type CapytorioTechPlanetGroup,
} from './CapytorioTechModifiers';

export const TECH_DAG_NODE_W = 168;
export const TECH_DAG_NODE_H = 56;
export const TECH_DAG_COL_GAP = 56;
export const TECH_DAG_ROW_GAP = 16;
export const TECH_DAG_PADDING = 32;

export interface CapytorioTechDagNode {
  id: CapytorioTechId;
  spec: CapytorioTechSpec;
  planet: CapytorioTechPlanetGroup;
  layer: number;
  row: number;
  x: number;
  y: number;
}

export interface CapytorioTechDagEdge {
  fromId: CapytorioTechId;
  toId: CapytorioTechId;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface CapytorioTechDagLayout {
  nodes: CapytorioTechDagNode[];
  nodeById: Map<CapytorioTechId, CapytorioTechDagNode>;
  edges: CapytorioTechDagEdge[];
  hasCycles: boolean;
  layerCount: number;
  width: number;
  height: number;
}

const PLANET_SORT_ORDER: Readonly<Record<CapytorioTechPlanetGroup, number>> = {
  capys_world: 0,
  space: 1,
  lava_world: 2,
  zappy_world: 3,
  swamp_world: 4,
  penguin_world: 5,
};

/**
 * Computes a deterministic, overlap-free, left-to-right layered DAG layout for any
 * list of Factorio technologies (full 275-node tree or planet-filtered subgraph).
 */
export function computeTechDagLayout(
  techs: readonly CapytorioTechSpec[]
): CapytorioTechDagLayout {
  const byId = new Map<CapytorioTechId, CapytorioTechSpec>();
  for (let i = 0; i < techs.length; i++) {
    byId.set(techs[i].id, techs[i]);
  }

  const indegree = new Map<CapytorioTechId, number>();
  const children = new Map<CapytorioTechId, CapytorioTechId[]>();
  const layerMap = new Map<CapytorioTechId, number>();

  for (let i = 0; i < techs.length; i++) {
    const t = techs[i];
    children.set(t.id, []);
    let deg = 0;
    for (let p = 0; p < t.prerequisites.length; p++) {
      if (byId.has(t.prerequisites[p])) deg++;
    }
    indegree.set(t.id, deg);
    layerMap.set(t.id, 0);
  }

  for (let i = 0; i < techs.length; i++) {
    const t = techs[i];
    for (let p = 0; p < t.prerequisites.length; p++) {
      const pre = t.prerequisites[p];
      if (byId.has(pre)) {
        children.get(pre)!.push(t.id);
      }
    }
  }

  // Kahn's topological sort assigning longest-path layer depth
  const queue: CapytorioTechId[] = [];
  for (let i = 0; i < techs.length; i++) {
    if ((indegree.get(techs[i].id) ?? 0) === 0) {
      queue.push(techs[i].id);
    }
  }

  let visitedCount = 0;
  let head = 0;
  while (head < queue.length) {
    const u = queue[head++];
    visitedCount++;
    const uLayer = layerMap.get(u) ?? 0;
    const ch = children.get(u)!;
    for (let i = 0; i < ch.length; i++) {
      const v = ch[i];
      const nextLayer = Math.max(layerMap.get(v) ?? 0, uLayer + 1);
      layerMap.set(v, nextLayer);
      const nextDeg = (indegree.get(v) ?? 1) - 1;
      indegree.set(v, nextDeg);
      if (nextDeg === 0) {
        queue.push(v);
      }
    }
  }

  const hasCycles = visitedCount !== techs.length;

  // Group into columns by layer, ordered by planet group then average parent row for low edge crossings
  let maxLayer = 0;
  for (const l of layerMap.values()) {
    if (l > maxLayer) maxLayer = l;
  }
  const columns: CapytorioTechSpec[][] = Array.from({ length: maxLayer + 1 }, () => []);
  for (let i = 0; i < techs.length; i++) {
    const l = layerMap.get(techs[i].id) ?? 0;
    columns[l].push(techs[i]);
  }

  const rowOfId = new Map<CapytorioTechId, number>();
  const nodes: CapytorioTechDagNode[] = [];
  const nodeById = new Map<CapytorioTechId, CapytorioTechDagNode>();
  let maxRows = 1;

  for (let layer = 0; layer < columns.length; layer++) {
    const col = columns[layer];
    col.sort((a, b) => {
      const pa = PLANET_SORT_ORDER[classifyTechPlanet(a)];
      const pb = PLANET_SORT_ORDER[classifyTechPlanet(b)];
      if (pa !== pb) return pa - pb;
      // Barycenter heuristic using parent rows in previous layers
      let sumA = 0, cntA = 0;
      for (let i = 0; i < a.prerequisites.length; i++) {
        const r = rowOfId.get(a.prerequisites[i]);
        if (r !== undefined) { sumA += r; cntA++; }
      }
      let sumB = 0, cntB = 0;
      for (let i = 0; i < b.prerequisites.length; i++) {
        const r = rowOfId.get(b.prerequisites[i]);
        if (r !== undefined) { sumB += r; cntB++; }
      }
      const avgA = cntA > 0 ? sumA / cntA : 0;
      const avgB = cntB > 0 ? sumB / cntB : 0;
      if (Math.abs(avgA - avgB) > 0.01) return avgA - avgB;
      return a.name.localeCompare(b.name);
    });

    if (col.length > maxRows) maxRows = col.length;
    const x = TECH_DAG_PADDING + layer * (TECH_DAG_NODE_W + TECH_DAG_COL_GAP);
    for (let row = 0; row < col.length; row++) {
      const spec = col[row];
      const y = TECH_DAG_PADDING + row * (TECH_DAG_NODE_H + TECH_DAG_ROW_GAP);
      rowOfId.set(spec.id, row);
      const node: CapytorioTechDagNode = {
        id: spec.id,
        spec,
        planet: classifyTechPlanet(spec),
        layer,
        row,
        x,
        y,
      };
      nodes.push(node);
      nodeById.set(spec.id, node);
    }
  }

  const edges: CapytorioTechDagEdge[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const to = nodes[i];
    for (let p = 0; p < to.spec.prerequisites.length; p++) {
      const from = nodeById.get(to.spec.prerequisites[p]);
      if (!from) continue;
      edges.push({
        fromId: from.id,
        toId: to.id,
        x1: from.x + TECH_DAG_NODE_W,
        y1: from.y + TECH_DAG_NODE_H * 0.5,
        x2: to.x,
        y2: to.y + TECH_DAG_NODE_H * 0.5,
      });
    }
  }

  const width =
    TECH_DAG_PADDING * 2 +
    columns.length * TECH_DAG_NODE_W +
    Math.max(0, columns.length - 1) * TECH_DAG_COL_GAP;
  const height =
    TECH_DAG_PADDING * 2 +
    maxRows * TECH_DAG_NODE_H +
    Math.max(0, maxRows - 1) * TECH_DAG_ROW_GAP;

  return {
    nodes,
    nodeById,
    edges,
    hasCycles,
    layerCount: columns.length,
    width,
    height,
  };
}
