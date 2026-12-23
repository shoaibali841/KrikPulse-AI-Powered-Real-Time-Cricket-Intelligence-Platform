import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { spawnSync } from 'node:child_process';
import { parseTestDatabaseEnv } from '../packages/config/dist/index.js';

if (existsSync('.env')) loadEnvFile('.env');
const config = parseTestDatabaseEnv({ ...process.env, NODE_ENV: 'test' });
// pnpm's JS entry avoids shell interpolation of URLs/credentials on all platforms.
const cli = process.env.npm_execpath;
if (!cli) throw new Error('Run through pnpm test:prepare');
const result = spawnSync(
  process.execPath,
  [cli, '--filter', '@krikpulse/database', 'migrate:deploy'],
  {
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'test', DATABASE_URL: config.DATABASE_URL },
  },
);
process.exitCode = result.status ?? 1;
