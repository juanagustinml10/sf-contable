import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

/** The full harness builds once and serves immutable production chunks across suites.
 * Standalone suites get their own dev directory instead of sharing a webpack cache. */
export function startBrowserFrontend(frontend) {
  const compiled = process.env.TEST_FRONTEND_DIST;
  return spawn(process.execPath, [resolve(frontend, 'node_modules/next/dist/bin/next'), compiled ? 'start' : 'dev', '--port', '3003'], {
    cwd: frontend,
    env: { ...process.env, NODE_ENV: compiled ? 'production' : 'development', NEXT_DIST_DIR: compiled || `.next-e2e/standalone-${process.pid}`, BACKEND_API_URL: process.env.TEST_API_BASE.replace(/\/api$/, '') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}
