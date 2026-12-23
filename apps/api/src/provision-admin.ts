import { loadRootEnv, parseAuthEnv, parseDatabaseEnv } from '@krikpulse/config';
import { createDatabase } from '@krikpulse/database';
import { provisionAdmin } from './auth.js';

loadRootEnv();
try {
  const config = parseAuthEnv(process.env);
  const db = createDatabase(parseDatabaseEnv(process.env));
  try {
    const status = await provisionAdmin(
      db,
      {
        name: process.env.ADMIN_NAME,
        email: process.env.ADMIN_EMAIL,
        password: process.env.ADMIN_PASSWORD,
      },
      config.PASSWORD_HASH_COST,
    );
    console.log(`Admin provisioning: ${status}`);
  } finally {
    await db.$disconnect();
  }
} catch {
  console.error(
    'Admin provisioning failed. Check configuration, inputs, connectivity and account collisions. No existing account was overwritten.',
  );
  process.exitCode = 1;
}
