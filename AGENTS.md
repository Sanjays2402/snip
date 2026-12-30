# AGENTS.md

Instructions for AI coding agents, and a quick start for people.

A URL shortener API with link analytics: TypeScript, Express, PostgreSQL, Redis and ClickHouse. [CONTRIBUTING.md](CONTRIBUTING.md) applies too.

## Set up and check

```bash
npm install
npm run typecheck
npm run lint
npm test
```

Use Node 22 or newer. To run the API as well:

```bash
cp .env.example .env
docker compose up -d
npm run db:push
npm run dev
```

The tests cover input checks and helpers, and need no database. For changes to the API, also describe in the pull request how you checked the change, with the requests you sent and the answers you got.

`npm install` may update `package-lock.json`. Leave that out unless you changed dependencies.

## Where things are

- `src/routes/`: endpoints and their OpenAPI notes
- `src/controllers/`: the HTTP layer
- `src/services/`: the business logic
- `src/models/schema.ts`: the database schema
- `src/jobs/`: background jobs
- `src/utils/validators.ts`: input checks, with Zod
- `src/cli/index.ts`: the `snip` command
- `tests/`: the tests

## Rules for this project

- Business logic goes in services, not in controllers.
- Check all input with Zod, and use the `AppError` helpers for errors.
- No `any` types.
- Redirects are the busiest path. Keep slow work out of it and use a background job.
- When a link changes, the cached copy in Redis must change or be removed too.
- After a schema change, run `npm run db:generate` and commit the migration.

## Pull requests

- Use conventional commit messages, such as `fix:` or `feat:`.
- Fix one issue per pull request, and keep the change small.
- Start with a test that fails, then fix the code. The test should pass afterwards.
- Run every check above and say in the pull request what you ran and what happened. If something fails, say so.
- Link the issue, for example `Fixes #1`, and explain in plain words what was wrong and why the change fixes it.
- Don't reformat code you didn't change, add dependencies without a reason, or weaken a test to make it pass.
- Never commit keys, tokens or personal data. Use made-up values in tests.

Good places to start: [issues labelled `agent-friendly`](https://github.com/Sanjays2402/snip/issues?q=is%3Aissue+is%3Aopen+label%3Aagent-friendly). Each one says when the work counts as done.
