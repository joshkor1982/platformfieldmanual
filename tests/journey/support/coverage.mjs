// Engine coverage. The game engine and the flash card engine are inline
// scripts, so the unit tests cannot load them. Chromium reports which bytes of
// each script ran; every desktop test saves that for the two engines, and the
// global teardown merges the saves across the run.
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const COVERAGE_DIR = fileURLToPath(new URL('../../../coverage/', import.meta.url));
export const RAW_DIR = `${COVERAGE_DIR}raw/`;

// Each engine is the inline script that holds its storage key.
export const ENGINES = {
  'game engine': { page: /^\/games\/[^/]+\/[^/]+\/$/, marker: "var STORE = 'pfm-games-' + data.key" },
  'flash card engine': { page: /^\/flashcards\/[^/]+\/$/, marker: "var STORE = 'pfm-flashcards-' + data.key" },
};

function engineOf(entry) {
  let path;
  try { path = new URL(entry.url).pathname; } catch { return null; }
  for (const [name, engine] of Object.entries(ENGINES)) {
    if (engine.page.test(path) && entry.source.includes(engine.marker)) return name;
  }
  return null;
}

// V8 reports nested ranges with a count each. The innermost range decides
// whether a byte ran, so apply the ranges from the widest to the narrowest.
export function executedIntervals(entry) {
  const length = entry.source.length;
  const ranges = entry.functions.flatMap((fn) => fn.ranges)
    .sort((a, b) => (b.endOffset - b.startOffset) - (a.endOffset - a.startOffset));
  const hit = new Uint8Array(length);
  for (const range of ranges) hit.fill(range.count > 0 ? 1 : 0, range.startOffset, Math.min(range.endOffset, length));
  const out = [];
  for (let i = 0; i < length; i++) {
    if (!hit[i]) continue;
    const start = i;
    while (i < length && hit[i]) i++;
    out.push([start, i]);
  }
  return out;
}

// Save one test's coverage of the engines to its own file.
export function saveTestCoverage(entries) {
  mkdirSync(RAW_DIR, { recursive: true });
  const saved = {};
  for (const entry of entries) {
    const engine = engineOf(entry);
    if (!engine) continue;
    const hash = createHash('sha256').update(entry.source).digest('hex').slice(0, 16);
    const sourceFile = `${RAW_DIR}source-${hash}.js`;
    if (!existsSync(sourceFile)) writeFileSync(sourceFile, entry.source);
    const record = saved[hash] ?? (saved[hash] = { engine, length: entry.source.length, intervals: [] });
    record.intervals.push(...executedIntervals(entry));
  }
  writeFileSync(`${RAW_DIR}test-${randomUUID()}.json`, JSON.stringify(saved));
}

export function resetCoverage() {
  rmSync(RAW_DIR, { recursive: true, force: true });
  mkdirSync(RAW_DIR, { recursive: true });
}

// Merge every save into one figure per engine: the share of its bytes that
// ran at least once in the whole run. Chromium reports the scripts of the
// page a test ends on; a page the test left, by a link or a reload, is not
// counted, so a journey that leaves a page should open the next one in a new
// tab when the page it leaves matters to the figure.
export function mergeCoverage() {
  if (!existsSync(RAW_DIR)) return null;
  const files = readdirSync(RAW_DIR).filter((f) => f.startsWith('test-'));
  if (!files.length) return null;
  const scripts = new Map();
  for (const file of files) {
    for (const [hash, record] of Object.entries(JSON.parse(readFileSync(`${RAW_DIR}${file}`, 'utf8')))) {
      if (!scripts.has(hash)) scripts.set(hash, { engine: record.engine, hit: new Uint8Array(record.length) });
      const { hit } = scripts.get(hash);
      for (const [start, end] of record.intervals) hit.fill(1, start, end);
    }
  }
  const engines = {};
  for (const name of Object.keys(ENGINES)) engines[name] = { bytes: 0, executed: 0, percent: 0, scripts: [] };
  for (const [hash, { engine, hit }] of scripts) {
    const source = readFileSync(`${RAW_DIR}source-${hash}.js`, 'utf8');
    const executed = hit.reduce((sum, b) => sum + b, 0);
    // Lines that hold any code which never ran, whole or in part (a branch
    // not taken, the right side of a || that never ran), to show where a
    // journey is missing.
    const linesWithUnexecutedCode = [];
    let offset = 0;
    source.split('\n').forEach((line, i) => {
      for (let k = 0; k < line.length; k++) {
        if (!hit[offset + k] && line[k].trim()) { linesWithUnexecutedCode.push(i + 1); break; }
      }
      offset += line.length + 1;
    });
    const total = engines[engine];
    total.bytes += hit.length;
    total.executed += executed;
    total.scripts.push({ hash, bytes: hit.length, executed, linesWithUnexecutedCode });
  }
  for (const total of Object.values(engines)) {
    total.percent = total.bytes ? Math.round((total.executed / total.bytes) * 1000) / 10 : 0;
  }
  return { tests: files.length, engines };
}
