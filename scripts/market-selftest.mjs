// Self-test for the Market Margin puzzles in market-app/engine.ts: `npm run test:market`.
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const out = join(mkdtempSync(join(tmpdir(), 'market-')), 'engine.mjs');
await build({ entryPoints: ['market-app/engine.ts'], bundle: true, format: 'esm', outfile: out, logLevel: 'silent' });
const M = await import(pathToFileURL(out).href);

// 1. Everyone gets the same trades on a day, and different ones the next day.
assert.deepEqual(M.makeRounds('2026-12-23'), M.makeRounds('2026-12-23'));
assert.notDeepEqual(M.makeRounds('2026-12-23'), M.makeRounds('2026-12-24'));

// 2. Ten years of dailies are playable, with one clear answer in every round.
const start = Date.UTC(2026, 0, 1);
const DAYS = 3650;
for (let i = 0; i < DAYS; i++) {
  const day = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
  const rounds = M.makeRounds(day);
  assert.deepEqual(rounds.map(r => r.objective), ['cash', 'profit', 'cash']);
  for (const r of rounds) {
    const totals = r.deals.map(d => M.settle(d)[r.objective]);
    assert.equal(r.deals.length, 3);
    assert.equal(new Set(totals).size, 3, `${day}: two deals tie`);
    for (const d of r.deals) assert.ok(d.sold >= 1 && d.sold <= d.bought, `${day}: impossible sale`);
  }
  // 3. In the profit round, the deal with the most cash is never the answer.
  assert.notEqual(M.bestDeal(rounds[1]), M.bestDeal({ ...rounds[1], objective: 'cash' }), `${day}: cash gives the same answer`);
}

console.log(`market self-test: ${DAYS} dailies OK`);
