// Read CHANGELOG.md into editions for the changelog page and its feed.
// Each edition is a "## [x.y.z] - YYYY-MM-DD" heading and the text under it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The build runs from the project root, where CHANGELOG.md lives.
const FILE = join(process.cwd(), 'CHANGELOG.md');
const HEADING = /^## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})\s*$/;

export function editions() {
  const lines = readFileSync(FILE, 'utf8').split('\n');
  const out = [];
  let current = null;
  for (const line of lines) {
    const m = line.match(HEADING);
    if (m) {
      current = { version: m[1], date: m[2], body: [] };
      out.push(current);
    } else if (current) {
      current.body.push(line);
    }
  }
  return out.map((e) => ({ ...e, body: e.body.join('\n').trim() }));
}
