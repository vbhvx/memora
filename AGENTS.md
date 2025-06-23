<!-- senior-loop -->
# Memora
Memora is a note and task workspace with rich-text notes, folders and tags, search, revisions, sharing/comments, task extraction, and optional AI assistance for titles, summaries, and actions.

## Stack
Next.js, React, Vite, Drizzle, PostgreSQL (`pg`), Tailwind CSS, TypeScript, Zod, Vitest, Playwright

## Run locally
```bash
npm install
cp -n .env.example .env   # then fill it in
npm run db:migrate
npm run dev
```

## Check your work
```bash
npm test
npm run lint
# focused: test:e2e
```
Check which database the tests use before running them, and never point them at data you want to keep.

## Layout
- `scripts/`
- `src/`: app, components, context, db, lib, server
- `tests/`: e2e, helpers, integration, security, unit

## Rules
- Before writing code, explain your plan in plain English and wait for my OK.
- Make small changes: one slice a user can do end to end, readable in about two minutes.
- Never delete or rewrite files I did not mention.
- No new libraries, and no changes to stored data shapes, without asking.
- If the same bug survives two fixes, stop and tell me what you learned so I can restart clean.
- In your summary, point me to every changed line that touches money, deletes or reshapes data, controls access, or sends data outside the app.

## Done means
Tests and typecheck pass where the project has them, and I have opened the page and seen it work.
