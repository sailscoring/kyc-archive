# kyc-archive

Kinsale Yacht Club's published results, 2019–2026, ingested **as published**
into the `kyc` workspace of [Sail Scoring](https://app.sailscoring.ie) (app
ADR-010): shown exactly as the club published them and never re-scored.

The club scores in Sailwave and publishes every result as a page on
`results.kyc.ie`, listed season by season on its website, with the sponsor of
each event. Those pages are captured verbatim here, grouped into one series
per event, and emitted as the ingest config.

## What's here

| Path | What it is |
|------|------------|
| `sources/series.json` | The curated series list, and the pages the archive skips — the only hand-written input. |
| `sources/www.kyc.ie/` | The club's results index for each season, and its 2023 and 2025 Sovereign's Cup pages, verbatim. |
| `sources/results.kyc.ie/` | Every Sailwave results page those link to, verbatim. |
| `as-published.config.json` | Emitted from the two above; the input to the app's `archive-generate`. Committed, and CI checks it is current. |
| `scripts/` | Capture, catalog and config emission. |
| `CLARIFICATIONS.md` | Every judgement call made about the published data, and the questions for the club. |
| `SOURCES.md` | Where the club publishes, and how the pages are laid out. |

## Commands

```
pnpm install
pnpm capture              # fetch the index pages and every page in sources/series.json
pnpm capture --refresh    # re-fetch everything
pnpm catalog              # every results link the club publishes, archived ones marked
pnpm catalog --new        # only the links the series list doesn't carry yet
pnpm emit-as-published    # series list + captures → as-published.config.json
pnpm typecheck
```

## The pipeline

1. `sources/series.json` lists each as-published series and the pages it is
   made of, by the URL the club's index links, with the event's sponsors as
   the index names them.
2. `pnpm capture` fetches the index pages, then each results page.
3. `pnpm emit-as-published` reads every capture through the app's decoder and
   Sailwave parser. It checks each page still carries the heading recorded
   for it, that every standings section and race table of every file lands on
   some page, and dates each series (CLARIFICATIONS §4). Then it writes
   `as-published.config.json`.
4. In the app checkout, `pnpm archive-generate ../kyc-archive/as-published.config.json`
   builds one ingest document per series into `as-published/` (not
   committed).
5. CI pushes those documents to the `kyc` workspace with
   `pnpm cli as-published push` on every push to `main` — see
   `.github/workflows/as-published.yml`.

The published pages land at `/p/kyc/<season>/<event>[/<page>]`, e.g.
`/p/kyc/2024/mid-week-series-2/class-1` or `/p/kyc/2025/spalpeen-trophy`.

## Adding a result

1. `pnpm capture --refresh` re-fetches the index pages; `pnpm catalog --new`
   lists any link the series list doesn't carry.
2. Add the page to its series in `sources/series.json` — or a new series: a
   permanent `key`, the `season` and `slug` its URL is built from (a
   recurring event keeps the slug it has in other years), a display `name`,
   the `sponsors` from the index row, and its pages. A page's `title` is its
   Sailwave heading; run `pnpm emit-as-published` with a guess and it will
   tell you the real one. A page drawn from a file with several standings
   sections lists them as `sections`; a race-only file with several race
   tables lists them as `raceSections`.
3. `pnpm capture`, then `pnpm emit-as-published`, and commit the series list,
   the captures and the config together.

A series still being sailed changes under its capture: re-run
`pnpm capture --refresh` and review the diff before committing it.

## Status

Every result the club's index pages link, 2019–2026: **193 series, 405
pages**, 5,047 competitor rows. Six linked pages are not carried, each for a
stated reason (CLARIFICATIONS §5).

| Season | Series | Pages |
|--------|-------:|------:|
| 2019 | 28 | 55 |
| 2020 | 11 | 20 |
| 2021 | 22 | 46 |
| 2022 | 25 | 49 |
| 2023 | 27 | 68 |
| 2024 | 28 | 57 |
| 2025 | 27 | 63 |
| 2026 | 25 | 47 |

- ⬜ **Provision the `kyc` workspace** and set the repo's CI secrets
  (`APP_REPO_TOKEN`, `SAILSCORING_ARCHIVIST_TOKEN`). Until then the workflow
  succeeds having done nothing.
- ⬜ **Refresh 2026** when the KYC Mini Winter Series (15–29 November) is
  finished.
- ⬜ **The competitor-identity manifest** — not started.
- ⬜ **The questions for the club** in CLARIFICATIONS §11.

## Relationship to the app repo

This repo assumes the sibling app checkout exists at `../sailscoring`. It
reuses the app's Sailwave parser, capture decoder and id derivation by
relative import (`../sailscoring/lib/archive-kit/…`) rather than forking
them. The as-published toolkit (parsers, generator, ingest client) stays in
the app; this repo contributes config and captures, not code, to the ingest.

## Mirror of what's published on Sail Scoring

`.github/workflows/mirror-published.yml` copies what the `kyc` workspace
publishes on Sail Scoring into `published/` once a day: each page as stored,
and its `.sailscoring.json` data file, laid out as below `/p/kyc/`, with a
`manifest.json` of every publication. It leaves out the as-published series,
whose source is already here, and keeps the files of anything later taken down.
Nothing in `published/` is edited by hand or ingested. The app's
`docs/design/as-published-archives.md` describes the job.

## Licensing

- **Code** — `scripts/`: [MIT](LICENSE).
- **Normalised data & docs** — `sources/series.json`,
  `as-published.config.json`, `README.md`, `SOURCES.md`,
  `CLARIFICATIONS.md`: [CC0 1.0](LICENSE-DATA). These are extractions of
  published facts (series names, dates, sponsors, structure), and facts are
  not copyrightable.
- **Mirrored results** — `published/`: **not covered by either license**, for
  the same reason as the source pages.
- **Source pages** — the verbatim captures under `sources/www.kyc.ie/` and
  `sources/results.kyc.ie/`: **not covered by either license.** These are
  results and pages published by Kinsale Yacht Club, included only for
  reproducibility. All rights remain with their owners.
