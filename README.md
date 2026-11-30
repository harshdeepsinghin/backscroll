# BackScroll

**Your Instagram export, actually understood.**

Most tools tell you *how much* you did. BackScroll works out *what the records mean* — locally, in the browser, with evidence behind every claim.

- **Local-first, no account.** The export is read on your device. Nothing is uploaded.
- **Semantic, not just counting.** Searches, creators, link domains and your own words become signals and clusters you can inspect.
- **Statistical, not vibes.** Change detection, concentration measures, rhythm analysis and Benjamini–Hochberg control on top of raw counts.
- **Evidence for every finding.** Each claim is tagged **Fact**, **Pattern** or **Inference**, and carries the records it rests on.
- **Honest about limits.** The export records *who* and *when*, not *what*. Where a metric cannot be derived, BackScroll says so instead of showing a zero.
- **Speaks your language.** Devanagari, Tamil, Arabic, CJK and code-mixed Hinglish/Tanglish are repaired and handled, not mangled.

> Not affiliated with, endorsed by, or sponsored by Instagram or Meta.

<p align="center">
  <img src="docs/screenshots/overview.png" width="49%" alt="Overview of an imported archive" />
  <img src="docs/screenshots/mirror.png" width="49%" alt="Meta's interest labels checked against your records" />
</p>

## What it does

| Area | What you get |
| --- | --- |
| Coverage | Every dataset the importer looked for, its status, record count, first/last date, parse errors and caveats |
| Attention | Weighted creator ranking, concentration (Gini/HHI), lifecycles, quiet creators, recorded activity bursts |
| Relationships | Followers/following/mutuals, follow timeline, conversation balance, initiation share, reply latency, distinctive vocabulary per person, shares |
| Interests | Search terms and volume, link domains categorised locally, signal ladder per creator, own-text vocabulary, optional local clustering |
| The mirror | Meta's interest and ad labels checked against your own records; supported vs unexplained; overlap with inferred topics |
| Language | Language and script mix, non-Latin share over time, style by year and by person |
| Rhythm | Week × hour heatmap per activity kind, peak hours, late-night share, yearly drift |
| Ads & tracking | Ad impressions, advertisers, custom-audience matches, off-Meta senders |
| Discovery | Generated findings with tiers, effect sizes, q-values and an evidence drawer |
| Memory | Firsts, anniversaries and the busiest recorded day |
| Export | Analysis JSON, findings CSV, events CSV, value-free shape report, print/PDF |

Deliberately **not** built: profile viewers, "who blocked you", screen time, friendship verdicts, personality or mental-health diagnosis, face recognition, post scraping.

## Privacy model

- Parsing, statistics and clustering run in the tab.
- The Content Security Policy blocks outbound connections by default. The only permitted target is a local Ollama server on `127.0.0.1`, and only if you enable narration.
- No analytics, no accounts, no telemetry.
- Message bodies and other people's text are excluded from the analysis export.
- Closing the tab discards the import. There is no on-disk archive to leak.
- The **shape report** contains paths, statuses and counts only — no values — and is safe to paste into an issue.

## Getting your export

Accounts Center → *Your information and permissions* → *Export your information* → *Create export*.

- **Format: JSON** (HTML carries a fraction of the data; BackScroll accepts it but marks most datasets unreadable)
- **Date range: All time** (the default is roughly one year)
- **Media quality: Low** unless you want the gallery; media is not analysed
- Download the ZIP promptly — the link expires in about four days

## Run it

Requires Node 20+ and pnpm 10+.

```bash
pnpm install
pnpm dev          # http://localhost:5173
pnpm test
pnpm typecheck
pnpm build
```

### Synthetic export

No real data needed for development:

```bash
pnpm fixtures --out ./fixtures/generated --locale en
(cd fixtures/generated && zip -qr ../sample-export.zip .)
```

`--locale hi` produces Devanagari and mojibake. `--days 1825` produces a longer history. Real exports must never be committed; `fixtures/real/` is git-ignored.

## Architecture

```
apps/web                 React + Vite application, all analysis in the tab
packages/ingest          ZIP access, path normalisation, mojibake repair, import pipeline
packages/adapters-ig     One versioned adapter per Instagram dataset
packages/schema          Canonical row model + DuckDB DDL for future export
packages/engine          Deterministic derivation: attention, graph, messages, interests,
                         mirror, ads, security, rhythm, creation, language, memories
packages/semantic        Local embeddings (hashing default, Transformers.js optional),
                         spherical k-means, c-TF-IDF labels, creator label propagation
packages/discover        Finding generators, scoring, FDR control, evidence specs
packages/ai              Optional narration providers and a whitelisted tool API
packages/sdk             Adapter contract for plugins
tools/fixture-gen        Synthetic export generator
```

Data flow: **ZIP → adapters → canonical rows → deterministic analysis → discovery → UI**. Every event keeps `source_path` and `source_pointer`, so a finding can be traced back to the file and record that produced it.

## Limits worth knowing

- The whole import is held in memory while the tab is open. Very large exports with long message histories will need the planned streaming store.
- Views, watches and searches are retention-window limited; counts are floors, not totals.
- DM senders are display names, not usernames. Entity resolution is conservative and leaves ambiguous cases unmerged.
- Link categories come from a bundled domain list. No page is fetched, so article topics are not known.
- Language detection is a script and code-mixing heuristic, not a classifier.
- No media, EXIF or visual analysis yet.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The most useful contribution is a **shape report** from an export that fails to import: Meta changes the format without notice, and each new shape becomes an adapter test.

## License

[AGPL-3.0-or-later](LICENSE). Contributions require agreeing to the [CLA](CLA.md) so the project can be dual-licensed later.
