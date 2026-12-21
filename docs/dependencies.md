# Dependency decisions

Node is pinned to the supplied supported environment: >=22.18.0 <23.
pnpm remains 10.34.10; no global tools are changed.

Registry engine/peer metadata was inspected before installation. TypeScript 5.9.3
satisfies Next ESLint and typescript-eslint's <6.1 constraint; newer TypeScript
major versions are deliberately avoided. ESLint 9 was initially selected but its
registry deprecation prompted replacement with the supported 10 major.

Next 16.5.3 accepts React 19 and Node >=20.9. Prisma 7.10.1 supports Node ^22.12;
its datasource URL belongs in prisma.config.ts, not schema.prisma. Prisma 7 remains
supported according to the release policy. No generated client exists while
the schema has no business models. Vitest 5.1.2 supports Node ^22.12.

References:

- [Next installation requirements](https://nextjs.org/docs/app/getting-started/installation)
- [Prisma 7 requirements](https://www.prisma.io/docs/orm/v7/reference/system-requirements)
- [Prisma release policy](https://www.prisma.io/docs/orm/release-status)

Manifest ranges are resolved by the lockfile; pnpm-lock.yaml pins the
complete graph. See foundation-report.md for installed versions and actual checks.
Native ws, BullMQ, Redis client, AI SDK, auth libraries and Prisma Client/adapter
are deferred until their features are implemented. PostgreSQL 17.7 Alpine and
Redis 7.4.7 Alpine use explicit tags, local bindings and persistent volumes;
deployment hardening and image maintenance remain ongoing responsibilities.
