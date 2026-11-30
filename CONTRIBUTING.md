# Contributing to BackScroll

Thanks for helping. This project handles the most private data people have, so the bar is high on three things: **honesty about what the data can support**, **keeping data on-device**, and **reversibility of every claim**.

## Getting started

```bash
pnpm install
pnpm test
pnpm dev
```

Requires Node 20+ and pnpm 10+.

## What we need most

1. **Real-world shapes.** Meta changes the export without notice. If a dataset fails to import, use *Coverage & data → Shape report* in the app (it contains paths, keys and types — no values) and open an issue with it.
2. **New adapters.** One file per dataset under `packages/adapters-ig/src`. Each adapter needs a fixture.
3. **Interface copy.** English only for now; strings live in `apps/web/src/i18n`. Analysis still handles any language in the data.
4. **Language handling.** Hinglish, Tanglish and other code-mixed patterns from real conversation — with consent, and stripped of personal content.
5. **Statistics review.** Changepoint, FDR and effect-size code is where quiet bugs do the most damage.

## Rules that are not negotiable

- No network calls with user data. Ever. The CSP blocks them by default; do not widen it.
- Never show a zero where the answer is "not measured". Use the `absent | empty | unreadable | unsupported | ok` states.
- No claim without evidence. If you add a finding generator, it must return an evidence query and a caveat list.
- No motive words about people ("ghosting", "toxic", "fake friend"). Describe behaviour, not character.
- Never commit a real export, real names, or real message content — not even in tests. Fixtures are synthetic.
- Face recognition on other people is out of scope.

## Adding an adapter

```ts
export const myAdapter: Adapter = {
  id: "ig.my_dataset",
  version: "1",
  dataset: "my_dataset",
  title: "My dataset",
  description: "What this file contains, in one plain sentence.",
  formats: ["json"],
  match: (path) => /my_dataset\.json$/.test(path),
  parse: (raw, ctx) => ({ records: 0 }),
  emptyShape: () => ({ records: 0 }),
  fixtures: ["my-dataset-en"],
};
```

- `parse` must be pure, must not throw on unexpected shapes (return partial data plus `notes`), and must never invent timestamps.
- Register it in `packages/adapters-ig/src/registry.ts`.
- Add fixtures (English + one non-English locale) in `tools/fixture-gen`.

## AI tasks

- A prompt may only quote numbers returned by a tool result. Never let a model compute, estimate or recall a figure.
- Every AI action must show a payload preview and go through the guarded fetch and network log.
- Add a test with a fake provider for any new task; do not call a real API in CI.

## Commits and PRs

- Small, focused commits with a clear message. Conventional prefixes (`feat:`, `fix:`, `docs:`) are welcome but not enforced.
- Run `pnpm test && pnpm typecheck` before pushing.
- By opening a pull request you agree to the [CLA](CLA.md).

## Security

Please report vulnerabilities privately — see [SECURITY.md](SECURITY.md), not a public issue.
