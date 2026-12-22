import { resetCoverage } from './coverage.mjs';

// Start each run with no engine coverage from an earlier run.
export default function globalSetup() {
  resetCoverage();
}
