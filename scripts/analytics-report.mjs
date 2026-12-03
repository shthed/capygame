#!/usr/bin/env node
/**
 * Cloudflare Workers Analytics Engine SQL Reporter for CapyGame (`capygame_events`).
 *
 * Usage:
 *   CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_ANALYTICS_READ_TOKEN=... npm run analytics:report
 *   CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_ANALYTICS_READ_TOKEN=... node scripts/analytics-report.mjs --days=30
 */

const DATASET = 'capygame_events';

function parseDays(argv) {
  for (const arg of argv) {
    const m = arg.match(/^--days=(\d+)$/);
    if (m) {
      return Math.min(90, Math.max(1, Number.parseInt(m[1], 10)));
    }
  }
  return 7;
}

async function queryWaeSql(accountId, apiToken, sql) {
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/analytics_engine/sql`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'text/plain; charset=utf-8',
    },
    body: sql,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Cloudflare SQL API error (${res.status}): ${text.slice(0, 300)}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

function printSection(title, rows) {
  console.log(`\n=== ${title} ===`);
  if (!Array.isArray(rows) || rows.length === 0) {
    console.log('  (no data)');
    return;
  }
  for (const row of rows) {
    const parts = Object.entries(row).map(([k, v]) => `${k}=${v}`);
    console.log(`  - ${parts.join(' | ')}`);
  }
}

async function main() {
  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const apiToken = (process.env.CLOUDFLARE_ANALYTICS_READ_TOKEN || '').trim();
  const days = parseDays(process.argv.slice(2));

  if (!accountId || !apiToken) {
    console.error(
      'Missing credentials. Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_ANALYTICS_READ_TOKEN (Account Analytics: Read).'
    );
    process.exit(1);
  }

  console.log(`CapyGame Analytics Report — last ${days} day(s) [${DATASET}]`);

  const queries = [
    {
      title: 'Event Volume by Name',
      sql: `SELECT blob1 AS event, SUM(_sample_interval * double1) AS total FROM ${DATASET} WHERE timestamp >= NOW() - INTERVAL '${days}' DAY GROUP BY event ORDER BY total DESC LIMIT 20 FORMAT JSON`,
    },
    {
      title: 'Sessions by Platform & Viewport',
      sql: `SELECT blob3 AS platform, blob8 AS viewport, SUM(_sample_interval) AS sessions FROM ${DATASET} WHERE timestamp >= NOW() - INTERVAL '${days}' DAY AND blob1 = 'session_start' GROUP BY platform, viewport ORDER BY sessions DESC LIMIT 20 FORMAT JSON`,
    },
    {
      title: 'Mode Share (Starts & Switches)',
      sql: `SELECT blob4 AS mode, SUM(_sample_interval) AS entries FROM ${DATASET} WHERE timestamp >= NOW() - INTERVAL '${days}' DAY AND blob1 IN ('session_start', 'mode_switch') GROUP BY mode ORDER BY entries DESC LIMIT 15 FORMAT JSON`,
    },
    {
      title: 'Capytorio Tutorial Funnel',
      sql: `SELECT blob4 AS track, blob1 AS stage, SUM(_sample_interval) AS total FROM ${DATASET} WHERE timestamp >= NOW() - INTERVAL '${days}' DAY AND blob1 IN ('tutorial_start', 'tutorial_complete') GROUP BY track, stage ORDER BY track, stage FORMAT JSON`,
    },
    {
      title: 'Buildings Placed & Demolished',
      sql: `SELECT blob4 AS action, blob5 AS building_type, SUM(_sample_interval * double1) AS total FROM ${DATASET} WHERE timestamp >= NOW() - INTERVAL '${days}' DAY AND blob1 = 'building_action' GROUP BY action, building_type ORDER BY total DESC LIMIT 25 FORMAT JSON`,
    },
    {
      title: 'Top Menu & Drawer Actions',
      sql: `SELECT blob4 AS menu, blob5 AS target, SUM(_sample_interval * double1) AS opens FROM ${DATASET} WHERE timestamp >= NOW() - INTERVAL '${days}' DAY AND blob1 = 'menu_action' GROUP BY menu, target ORDER BY opens DESC LIMIT 25 FORMAT JSON`,
    },
    {
      title: 'Average FPS & Draw Calls by Mode & GPU Preset',
      sql: `SELECT blob4 AS mode, blob5 AS gpu_preset, ROUND(SUM(_sample_interval * double3) / SUM(_sample_interval), 1) AS avg_fps, ROUND(SUM(_sample_interval * double4) / SUM(_sample_interval), 0) AS avg_draw_calls FROM ${DATASET} WHERE timestamp >= NOW() - INTERVAL '${days}' DAY AND blob1 = 'perf_health' AND double3 > 0 GROUP BY mode, gpu_preset ORDER BY avg_fps ASC LIMIT 20 FORMAT JSON`,
    },
    {
      title: 'Boot & Runtime Errors',
      sql: `SELECT blob1 AS kind, blob4 AS scope, blob2 AS version, SUM(_sample_interval * double1) AS hits FROM ${DATASET} WHERE timestamp >= NOW() - INTERVAL '${days}' DAY AND blob1 IN ('boot_error', 'client_error') GROUP BY kind, scope, version ORDER BY hits DESC LIMIT 15 FORMAT JSON`,
    },
  ];

  for (const q of queries) {
    const result = await queryWaeSql(accountId, apiToken, q.sql);
    printSection(q.title, result?.data ?? []);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
