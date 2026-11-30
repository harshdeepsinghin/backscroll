# BackScroll

**Your Instagram export, actually understood.**

Most tools tell you *how much* you did. BackScroll tries to work out *what it means* — locally, in your browser, with evidence behind every claim.

- **Local-first, no account.** The export is read on your device. Nothing is uploaded, ever.
- **Semantic, not just counting.** Creators, searches, link domains and your own words become topics, with an interest timeline over time.
- **Statistical, not vibes.** Change detection, concentration measures, rhythm analysis and false-discovery control on top of raw counts.
- **Evidence for every finding.** Each claim is tagged **Fact**, **Pattern** or **Inference**, and carries a button that lists the exact records behind it.
- **Honest about limits.** The export records *who* and *when*, not *what*. Where a metric cannot be derived, BackScroll says so instead of showing a zero.
- **Speaks your language.** Devanagari, Tamil, Arabic, CJK and code-mixed Hinglish/Tanglish are repaired and handled, not mangled.

> Not affiliated with, endorsed by, or sponsored by Instagram or Meta.

## What it does

BackScroll reads the official JSON export from Accounts Center and builds:

| Area | Examples |
| --- | --- |
| Coverage | Which datasets exist, their first/last record, parse failures, export window |
| Attention | Who actually gets your attention, concentration over time, creators that faded |
| Relationships | Conversation balance, initiation share, reply latency, relationship timelines |
| Interests | Search clusters, creator-to-topic mapping, interest growth and decline |
| Algorithmic mirror | Meta's own interest labels vs what your activity actually supports |
| Language | Script mix, code-mixing, style drift across years and per person |
| Ads & tracking | Advertisers holding your contact info, off-Meta apps reporting activity, ad exposure |
| Discovery | Findings generated from your data, ranked, controlled for false positives |
| Memory | Firsts, anniversaries, yearly chapters, private annual report |

Deliberately **not** built: profile viewers, "who blocked you", screen time, friendship verdicts, personality diagnosis.

## Getting your export

Accounts Center → *Your information and permissions* → *Export your information* → *Create export*.

- **Format: JSON** (HTML carries a fraction of the data)
- **Date range: All time** (the default is roughly one year)
- **Media quality: Low** unless you want the gallery
- Choose **Export to device**, then download the ZIP promptly — the link expires.

## Development

Requires Node 20+ and pnpm 10+.

```bash
pnpm install
pnpm dev        # web app on http://localhost:5173
pnpm test
pnpm typecheck
```

Generate synthetic exports to develop against:

```bash
pnpm fixtures --out ./fixtures/generated
```

Real exports must never be committed. `fixtures/real/` is git-ignored.

## Architecture

```
apps/web                 React PWA — import, analyse, explore
packages/ingest          ZIP access, path normalisation, mojibake repair, import pipeline
packages/adapters-ig     One versioned adapter per Instagram dataset
packages/schema          Canonical row model + DuckDB DDL
packages/engine          Deterministic analytics and statistics
packages/semantic        Embeddings, clustering, topic labelling, domain taxonomy
packages/discover        Finding generators, scoring, FDR control
packages/ai              Optional local narration providers
packages/sdk             Public adapter / analysis plugin API
tools/fixture-gen        Synthetic export generator
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Schema drift in Meta's exports is the main source of bugs — the app can produce a value-free "shape report" you can paste into an issue, and new keys become new adapter tests.

## License

[AGPL-3.0-or-later](LICENSE). Contributions require agreeing to the [CLA](CLA.md) so the project can be dual-licensed later.
