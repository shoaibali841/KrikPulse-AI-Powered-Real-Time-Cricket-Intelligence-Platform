# Database boundary

Prisma 7 targets PostgreSQL through its official driver adapter. The User model and
initial authentication migration are implemented. Each process owner creates one
client, connects before serving and disconnects on shutdown. Never create a client
per request. Generated TypeScript under src/generated is ignored and compiled into dist.

From the root: `pnpm db:generate`, `pnpm db:validate`, `pnpm db:deploy`, `pnpm db:status`.
New development migrations use `pnpm db:migrate --name description`. See
[authentication](../../docs/authentication.md) for schema, isolation and production
considerations. Never reset or migrate an unspecified database.
