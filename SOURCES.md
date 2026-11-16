# Sources

Everything under `sources/` except `series.json` is captured by
`pnpm capture` and written as received — verbatim, third-party, never edited
by hand.

## Where Kinsale Yacht Club publishes

The club's website lists its results on one page per season, from 2019:

| URL | Captured as |
|-----|-------------|
| `https://www.kyc.ie/results-{year}/` | `sources/www.kyc.ie/results-{year}/index.html` |
| `https://www.kyc.ie/sovereigns-cup-2023-results/` | `sources/www.kyc.ie/sovereigns-cup-2023-results/index.html` |
| `https://www.kyc.ie/sovereigns-cup-2025-results/` | `sources/www.kyc.ie/sovereigns-cup-2025-results/index.html` |

Each season page is a WordPress page holding one TablePress table, newest
event first: start date, end date, event, class(es), sponsor, and a "View"
link to the results. In 2019 and 2020 the dates are given as "26-Dec", with
the year left to the page; from 2021, as "26/12/2021". Some rows were copied
from the previous year's and keep its dates (CLARIFICATIONS §4).

The Sovereign's Cup is listed the same way in 2019 and 2021. In 2023 its row
links a page of its own, which lists each division's results (fleet colour,
class, link); in 2025 that page exists but no row on the season page links it.
`scripts/club-index.ts` reads both kinds of page; nothing else of the site is
read.

## The results pages

| URL | Captured as |
|-----|-------------|
| `http(s)://results.kyc.ie/{year}/{page}.html` | `sources/results.kyc.ie/{year}/{page}.html` |

Every result is a Sailwave HTML page, uploaded by the club to its results
site in a folder per season. The index links them by `http` in some years and
`https` in others; the capture path drops the scheme, and `series.json` holds
the `https` form. The file names follow no single scheme from year to year
(`19C041Aos.html`, `sovs21_irc_1.html`, `24ODS_S02.html`, `CWed1.html`), so
nothing is inferred from them.

A page publishes some or all of:

- **Standings sections** (`summarytitle`), one per fleet the file scores —
  typically a class's IRC and ECHO standings side by side.
- **Race tables** (`racetitle`), one per race per fleet, titled by hand
  ("Race 1 - IRC 1 Fleet - 07/04/2019"). Many pages publish standings only.
- A one-off race is often published as **race tables alone**, with no
  standings: one table per fleet of the race.

Each page carries Sailwave's "Results are provisional as of {time} on {date}"
stamp, which records when it was last generated (CLARIFICATIONS §6). 35 pages
are windows-1252 and the rest UTF-8; both are read by what the page declares.
