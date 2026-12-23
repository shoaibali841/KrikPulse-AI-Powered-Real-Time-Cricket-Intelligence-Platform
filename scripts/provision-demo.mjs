import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { parseDatabaseEnv } from '../packages/config/dist/index.js';
import { createDatabase, provisionMatch } from '../packages/database/dist/index.js';
import { demoMetadata } from './demo-data.mjs';

if (process.env.NODE_ENV !== 'production' && existsSync('.env')) loadEnvFile('.env');
const db = createDatabase(parseDatabaseEnv(process.env));
try {
  await provisionMatch(db, demoMetadata);
  console.log('Demo participants provisioned; existing match progress preserved.');
} catch {
  console.error(
    'Demo provisioning failed; verify configuration, migrations and existing metadata.',
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
