# Database boundary

Prisma 7 configuration targets PostgreSQL. The schema deliberately has no models or generator. Run `pnpm db:validate` from the root. DATABASE_URL is read from the root environment when supplied; validation does not connect. Add reviewed models, migrations, Prisma Client and the PostgreSQL driver adapter together in the persistence phase. Do not run migrations against an unspecified database.
