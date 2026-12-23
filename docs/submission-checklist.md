# Submission evidence checklist

All boxes await verification against the final candidate. Participant owns sign-off. Keep evidence with date and release SHA, excluding secrets.

## Eligibility and timing

- [ ] Verify public GitHub visibility while signed out and inspect remote creation metadata. Repository must be created after 21 December 2026, 12:00 AM. Confirm cutoff timezone. Local clone dates are insufficient.
- [ ] Verify genuine commits across the 5 days using Git history and remote activity. Confirm which days count. No local commits at PHASE-01B inspection. Start reviewed commits promptly with human authorization.
- [ ] Inspect current files and full Git history across branches and tags for secrets. Resolve findings before publication. Verify local environments excluded.
- [ ] Submit by Sunday, 27 December 2026, 11:59 PM IST. Links lock once submitted. Verify exact repository and deployment links before final human action.

## Release checks

- [ ] Hosted CI green on the exact public commit. Review known advisories and test evidence.
- [ ] Open deployed frontend in a fresh incognito window without developer intervention. Verify mobile use, API health exact 200 JSON, live WebSocket connection, always-live demo looping at least once per 3 seconds and network recovery.
- [ ] Verify all required endpoint, field, query, event and tool names unchanged. No separate list of tool names supplied. Compare any additional evaluator instructions before release.
- [ ] Verify M1-M7 and 50-client deployed evidence. Document actual status of G1, G2 and each optional bonus. Claim only working live features.
- [ ] Test documented logins in clean sessions. Use approved disposable demo access without publishing operational secrets. Verify both role boundaries.
- [ ] Confirm README.md includes setup, .env.example, test logins, feature status and AI usage log. Check the example exists, instructions work and log reflects actual assistance.
- [ ] Confirm ARCHITECTURE.md includes architecture diagram, actual data model and trade-offs. Reconcile proposals against shipped behavior.
- [ ] Keep live link operational until 31 January. Plan through 31 January 2027 inclusive pending confirmation of year and timezone. Verify hosting renewals, no sleep, monitoring, restart recovery, backups, database capacity, quota and budget alerts. Retain evidence through the end date.

## Human walkthrough

- [ ] Demonstrate last applied seq, database replay, buffered handoff and deduplication during reconnect.
- [ ] Demonstrate verified fact calculations, restricted AI output and an unsupported-question refusal.
- [ ] Explain likely first constraints at 100,000 fans using the [performance plan](performance-plan.md). Distinguish measured evidence from estimates.
- [ ] Write the final description using at most 3 lines and 600 characters total. Cover what works, how it was built and what comes next. Count characters including line breaks. Recheck claims against the live build.
- [ ] Participant personally verifies the declaration that the repository is public and contains README.md and ARCHITECTURE.md, and that they built the project and understand every line. AI assistance and automated checks cannot establish this declaration.
