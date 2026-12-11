import process from 'node:process';
import { runAction, escapeCommandValue } from './index.mjs';

try {
  const outcome = runAction();
  if (!outcome.passed) {
    process.exitCode = 1;
  }
} catch (err) {
  process.stdout.write(`::error::${escapeCommandValue(err instanceof Error ? err.message : String(err))}\n`);
  process.exitCode = 1;
}
