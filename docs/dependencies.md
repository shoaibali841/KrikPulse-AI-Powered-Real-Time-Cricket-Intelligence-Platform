# Dependency decisions

Node is pinned to the supplied supported environment: >=22.18.0 <23.
pnpm remains 10.34.10; no global tools are changed.

Registry engine/peer metadata was inspected before installation. TypeScript 5.9.3
satisfies Next ESLint and typescript-eslint's <6.1 constraint; newer TypeScript
major versions are deliberately avoided. ESLint 9 was initially selected but its
registry deprecation prompted replacement with the supported 10 major.

Next 16.5.3 accepts React 19 and Node >=20.9. Prisma 7.10.1 supports Node ^22.12;
its datasource URL belongs in prisma.config.ts, not schema.prisma. Prisma 7 remains
supported according to the release policy. The generated client now supports the
User model. Vitest 5.1.2 supports Node ^22.12.

References:

- [Next installation requirements](https://nextjs.org/docs/app/getting-started/installation)
- [Prisma 7 requirements](https://www.prisma.io/docs/orm/v7/reference/system-requirements)
- [Prisma release policy](https://www.prisma.io/docs/orm/release-status)

Manifest ranges are resolved by the lockfile; pnpm-lock.yaml pins the
complete graph. See foundation-report.md for installed versions and actual checks.
BullMQ and AI SDKs remain deferred. PostgreSQL 17.7 Alpine and
Redis 7.4.7 Alpine use explicit tags, local bindings and persistent volumes;
deployment hardening and image maintenance remain ongoing responsibilities.

PHASE-02 adds @prisma/client and @prisma/adapter-pg 7.10.1, matching the installed
CLI; bcryptjs 3.0.3 for portable asynchronous password hashing; jose 6.3.1 for
explicit JWT signing/verification; and redis 6.4.0 for shared atomic rate limiting.
Root development dependencies reuse bcryptjs/jose/Express for integration tests.
No unrelated top-level dependency was upgraded.

The initial phase audit reproduced [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw)
and found [GHSA-f763-mv98-7rv9](https://github.com/advisories/GHSA-f763-mv98-7rv9)
under Prisma. Scoped overrides pin @prisma/config's Effect to 3.22.1 and Prisma's
mysql2 to 3.25.0. Both production and full audits then reported no known
vulnerabilities. This updates, rather than erases, the historical foundation report.
Prisma validation, generation, migrations and tests were rerun with these overrides.
Review/remove them when an approved Prisma update includes patched dependencies.

PHASE-04 pins `ws` 8.23.4 in the API and root test tooling, and `@types/ws` 8.18.2
as development declarations. Registry versions were checked before installation.
Existing Redis 6.4.0, Prisma, Zod, Vitest and logger are reused; no broker or Socket.IO
was added. Frozen installation and full/production pnpm audits were executed
locally with no known vulnerabilities. Existing narrowly scoped Prisma overrides
remain unchanged; this is a point-in-time audit, not a future security guarantee.
