# KrikPulse engineering policy

Apply throughout this repository in every phase. More local instructions supplement these rules. Keep the Next.js managed guidance in apps/web/AGENTS.md intact. Follow the approved phase and record unresolved competition rules without guessing.

## Runtime truth

Never hardcode runtime business data. This includes scores, runs, wickets, overs, player statistics, deliveries, outcomes, sequences, credentials, authentication or authorization decisions, predictions, leaderboard entries, chat, AI commentary, moderation decisions, answers and summaries. Never fake API responses or performance measurements.

Use PostgreSQL records, actual user actions, simulation events, validated requests and responses, WebSocket events, real provider responses or deterministic calculations from verified inputs. PostgreSQL owns persistent truth. Redis supports caching, pub/sub, coordination, rate limiting and jobs. Create demo teams, players and initial match metadata only with documented idempotent seeds. Keep seed records out of production UI and handlers.

Centralize domain constants and avoid magic numbers. The required demo match ID `demo`, official cricket rules, prediction buckets and scoring rules, API paths, event identifiers, HTTP statuses, validation schemas, branding and design tokens are legitimate constants. Keep mandatory competition rules fixed. Keep synthetic fixtures isolated in tests.

## Configuration and security

Externalize database and Redis URLs, JWT secrets, AI credentials and model, API and WebSocket endpoints, ports, CORS origins, simulation intervals, timeouts, retries, rate limits, queue concurrency and log levels when used. Validate centrally with Zod at each trust boundary. Document safe local defaults. Reject insecure production settings. Never commit credentials, log secrets or expose server secrets to frontend code.

## User experience and AI

Use actual APIs and WebSocket events for runtime UI. Implement genuine loading, empty, error, offline and reconnecting states where applicable. Never substitute invented data or present planned features as operational.

Ground AI responses in persisted match facts. Never invent statistics. Say when information is unavailable. Keep commentary generation off the live delivery path. Derive deterministic fallback commentary from actual delivery events and label it distinctly. Never count it as successful AI generation.

## Engineering and evidence

Use tool-independent PHASE-XX identifiers for development milestones, including
letter suffixes, and lowercase phase-xx filenames. Preserve REVIEW-XX, GIT-XX,
CI-XX, ADR identifiers and official competition requirement IDs. Keep genuine
OpenAI Codex attribution and AI-assisted development disclosures accurate.

Use strict TypeScript, clear module boundaries, reusable components, centralized validation, secure defaults, consistent errors, meaningful automated tests, minimal justified dependencies and accurate documentation. Avoid unjustified any types, compiler suppression, dead code, unnecessary abstractions, duplicated business logic and fake implementations. Report only measured results, distinguish skipped checks and keep the AI usage log accurate. Human review requires actual human review.
