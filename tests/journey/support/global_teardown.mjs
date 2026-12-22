import { writeFileSync } from 'node:fs';
import { COVERAGE_DIR, ENGINES, mergeCoverage } from './coverage.mjs';

// Write coverage/journey.json, print one line per engine, and fail the run
// when an engine falls under the floor. JOURNEY_COVERAGE_MIN changes the
// floor for a partial run, such as one spec file.
export default function globalTeardown() {
  const floor = Number(process.env.JOURNEY_COVERAGE_MIN ?? 80);
  const result = mergeCoverage();
  if (!result) {
    console.log('Engine coverage: not measured (the desktop project did not run).');
    return;
  }
  writeFileSync(`${COVERAGE_DIR}journey.json`, `${JSON.stringify({ floor, ...result }, null, 2)}\n`);
  const low = [];
  for (const name of Object.keys(ENGINES)) {
    const { percent, executed, bytes } = result.engines[name];
    console.log(`Engine coverage: ${name} ${percent}% of bytes executed (${executed} of ${bytes}).`);
    if (percent < floor) low.push(`${name} ${percent}%`);
  }
  if (low.length) throw new Error(`Engine coverage is under ${floor}%: ${low.join(', ')}. See coverage/journey.json for the lines whose code never ran.`);
}
