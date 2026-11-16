/**
 * `pnpm emit-as-published` — emit `as-published.config.json` from the curated
 * series list and the captures (app ADR-010). It is the input to the app
 * repo's `pnpm archive-generate`.
 *
 * One as-published series per entry in `sources/series.json`, one fleet per
 * page — or, for a page published as several `sections` or `raceSections`,
 * one combined page with a member fleet per section. The captures are read
 * through the app's own decoder and Sailwave parser — the same ones
 * `archive-generate` uses — to check that each page still carries the title
 * recorded for it, that every standings section and race table a file
 * publishes lands on some page, and to date each series.
 *
 * URLs: the season is the published slug and the event sits under it —
 * `/p/kyc/2024/mid-week-series-2/class-1`, `/p/kyc/2024/bertoletti-trophy`.
 * Slugs are data, minted once in `series.json` and never derived at ingest;
 * series ids are UUIDv5 over `kyc-archive/series/<key>`, so regeneration
 * updates rows in place and can never mint duplicates. **Never change an
 * emitted key or slug** — one re-mints the series id, the other orphans a
 * public URL.
 */

import { readFileSync, writeFileSync } from 'node:fs';

import { decodeCapture } from '../../sailscoring/lib/archive-kit/capture-encoding';
import { seriesIdForKey } from '../../sailscoring/lib/archive-kit/ids';
import { parseSailwaveHtml, type SailwavePage } from '../../sailscoring/lib/archive-kit/sailwave-html';

import { allLinks, listedDate, type IndexRow } from './club-index';
import { captureFile, readSeriesFile, type ArchivePage, type ArchiveSeries } from './series';

const OUT = 'as-published.config.json';
const REPO_KEY = 'kyc-archive';

const VENUE = {
  venue: 'Kinsale',
  venueUrl: 'https://www.kyc.ie',
  venueLogoUrl: 'https://logos.sailscoring.ie/kinsale-yc.svg',
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** The app's derived folder label (humanizeSlug): title-cased words. */
function humanizeSegment(segment: string): string {
  return segment
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function isoDate(year: number, month: number, day: number): string | null {
  if (year < 100) year += 2000;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * A race's date, read from the label the club typed for it — only where the
 * label states a day, a month and a year: "07/04/2019", "2/5/2024",
 * "25th May 2019", "26th Aug 2026". A label with no year ("R1") dates
 * nothing, and neither does a mistyped one ("06/0625").
 */
function dateIn(label: string): string | null {
  let m = /\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*\.?\s+(\d{4})\b/i.exec(label);
  if (m && MONTHS.includes(m[2].toLowerCase())) {
    return isoDate(Number(m[3]), MONTHS.indexOf(m[2].toLowerCase()) + 1, Number(m[1]));
  }
  m = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(label);
  if (m) return isoDate(Number(m[3]), Number(m[2]), Number(m[1]));
  return null;
}

function checkTitle(file: string, captured: string | null, page: ArchivePage): void {
  // The curated name is a display decision; the title is the evidence it was
  // made from. A re-capture that moves it means the club re-published
  // something different, and that is a review, not a silent re-emit.
  if ((captured ?? '') !== page.title) {
    throw new Error(
      `${file}: the page's title is now "${captured ?? ''}", but series.json ` +
        `records "${page.title}". Check what changed, then update series.json.`,
    );
  }
}

const parsed = new Map<string, SailwavePage>();
function parse(page: ArchivePage): { file: string; page: SailwavePage } {
  const file = captureFile(page.url);
  if (!parsed.has(file)) {
    const { text } = decodeCapture(readFileSync(file), { encoding: page.encoding });
    parsed.set(file, parseSailwaveHtml(text));
  }
  return { file, page: parsed.get(file)! };
}

/** What each file's pages publish, so a section or race table no page
 *  claims is caught rather than dropped. */
const claimed = new Map<string, Set<string>>();
function claim(file: string, titles: string[]): void {
  const set = claimed.get(file) ?? new Set<string>();
  for (const title of titles) {
    if (set.has(title)) throw new Error(`${file}: "${title}" is published by two pages`);
    set.add(title);
  }
  claimed.set(file, set);
}

/** A page: its fleet, and the labels that may date it. */
function buildFleet(page: ArchivePage, subPath: string) {
  const { file, page: sw } = parse(page);
  checkTitle(file, sw.title, page);
  const encoding = page.encoding ? { encoding: page.encoding } : {};
  const displayOnly = page.displayOnly ? { displayOnly: true as const } : {};
  const labels = [...sw.races.map((r) => r.title), ...sw.summaries.flatMap((s) => s.raceHeaders)];

  if (sw.summaries.length > 0) {
    if (page.raceSections) throw new Error(`${file}: raceSections are for pages with no standings`);
    for (const s of sw.summaries) {
      if (s.rows.length === 0) throw new Error(`${file}: "${s.title}" has no rows — a placeholder; skip it`);
    }
    const includeRaces = sw.races.length > 0 ? { includeRaces: true } : {};
    if (!page.sections) {
      if (sw.summaries.length > 1) {
        throw new Error(`${file}: ${sw.summaries.length} standings sections — list the page's sections`);
      }
      claim(file, [sw.summaries[0].title ?? '']);
      return { fleet: { name: page.name, subPath, file, ...encoding, ...includeRaces, ...displayOnly }, labels };
    }
    for (const title of page.sections) {
      if (!sw.summaries.some((s) => s.title === title)) {
        throw new Error(`${file}: no standings section headed "${title}"`);
      }
    }
    claim(file, page.sections);
    // Always the sections form, even for one: a fleet given a sectionTitle
    // alone carries every race table in the file, where sections divides
    // them by the section each race names.
    return {
      fleet: {
        name: page.name,
        subPath,
        file,
        ...encoding,
        sections: page.sections.map((sectionTitle) => ({ sectionTitle, ...includeRaces })),
        ...displayOnly,
      },
      labels,
    };
  }

  if (page.sections) throw new Error(`${file}: publishes no standings — use raceSections, not sections`);
  if (sw.races.length === 0) throw new Error(`${file}: neither standings nor a race table`);
  if (!page.raceSections) {
    if (sw.races.length > 1) throw new Error(`${file}: ${sw.races.length} race tables — list the page's raceSections`);
    claim(file, [sw.races[0].title]);
    return { fleet: { name: page.name, subPath, file, ...encoding, ...displayOnly }, labels };
  }
  for (const { raceTitle } of page.raceSections) {
    if (!sw.races.some((r) => r.title === raceTitle)) throw new Error(`${file}: no race table titled "${raceTitle}"`);
  }
  claim(file, page.raceSections.map((r) => r.raceTitle));
  return {
    fleet: { name: page.name, subPath, file, ...encoding, raceSections: page.raceSections, ...displayOnly },
    labels,
  };
}

/** The club's index rows, by the results URL they link. */
const rowByUrl = new Map<string, IndexRow>();
for (const { url, row } of allLinks()) if (!rowByUrl.has(url)) rowByUrl.set(url, row);

/**
 * A series' dates. In order of trust: dates pinned in `series.json` (each
 * with the evidence it was read from); the first and last race the pages'
 * labels date, when every dated label falls in the season; the dates the
 * club's index lists for the event, when they do; the season alone.
 *
 * A label outside the season discredits the rest — a page re-used from the
 * previous year keeps that year's dates, and its in-season labels, if any,
 * are the ones that were retyped, so they are not the whole series.
 */
function datesFor(series: ArchiveSeries, labels: string[]): { startDate: string; endDate?: string } {
  const range = (dates: string[]) => {
    dates.sort();
    return { startDate: dates[0], ...(dates.at(-1) !== dates[0] ? { endDate: dates.at(-1) } : {}) };
  };
  if (series.startDate) {
    if (!series.datesFrom) throw new Error(`${series.key}: pinned dates need a datesFrom`);
    return { startDate: series.startDate, ...(series.endDate ? { endDate: series.endDate } : {}) };
  }
  const dated = labels.flatMap((label) => {
    const date = dateIn(label);
    return date ? [{ label, date }] : [];
  });
  const stray = dated.filter(({ date }) => !date.startsWith(series.season));
  if (dated.length > 0 && stray.length === 0) return range(dated.map((d) => d.date));

  const listed = series.pages.flatMap((page) => {
    const row = rowByUrl.get(page.url);
    if (!row) return [];
    return [listedDate(row.start, series.season), listedDate(row.end, series.season)].filter(
      (d): d is string => d !== null,
    );
  });
  const why = stray.length > 0 ? `race label "${stray[0].label}" is outside the season` : 'no race label is dated';
  if (listed.length > 0) {
    if (stray.length > 0) console.warn(`  ~ ${series.key}: ${why}; dated from the club's index`);
    return range(listed);
  }
  console.warn(`  ~ ${series.key}: ${why}, nor is the index row; dated by the season alone`);
  return { startDate: series.season };
}

function buildSeries(series: ArchiveSeries) {
  const multi = series.pages.length > 1;
  const labels: string[] = [];
  const slugs = new Set<string>();
  const pageNotes: Array<{ page: string; text: string }> = [];
  const fleets = series.pages.map((page) => {
    if (multi && !page.slug) throw new Error(`${series.key}: page ${page.url} needs a slug`);
    if (page.slug && slugs.has(page.slug)) throw new Error(`${series.key}: two pages slugged ${page.slug}`);
    if (page.slug) slugs.add(page.slug);
    const subPath = multi ? `${series.slug}/${page.slug}` : series.slug;
    if (page.note) pageNotes.push({ page: subPath, text: page.note });
    const built = buildFleet(page, subPath);
    labels.push(...built.labels);
    return built.fleet;
  });

  return {
    key: series.key,
    id: seriesIdForKey(REPO_KEY, series.key),
    publishedSlug: series.season,
    name: series.name,
    ...VENUE,
    ...datesFor(series, labels),
    ...(series.sponsors?.length ? { sponsors: series.sponsors } : {}),
    ...(series.seriesNote ? { seriesNote: series.seriesNote } : {}),
    ...(pageNotes.length ? { pageNotes } : {}),
    source: 'sailwave' as const,
    // KYC's cruiser standings list boats and owners, never a helm; a row
    // that names a helm keeps it.
    ownerNames: true as const,
    ...(series.detail ? { detail: series.detail } : {}),
    fleets,
    // A multi-page event's pages sit in an interior folder; pin its display
    // label where title-casing the segment would mangle it.
    ...(multi && humanizeSegment(series.slug) !== series.name
      ? { folders: [{ path: series.slug, label: series.name }] }
      : {}),
  };
}

function main(): void {
  const { series: all, skipped } = readSeriesFile();

  const keys = new Set<string>();
  const paths = new Set<string>();
  const skippedUrls = new Set(skipped.map((s) => s.url));
  for (const series of all) {
    if (keys.has(series.key)) throw new Error(`duplicate series key: ${series.key}`);
    keys.add(series.key);
    if (series.key !== `kyc-${series.season}-${series.slug}`) {
      // Not a rule the ids need, only a convention that keeps the two from
      // drifting apart unnoticed; a key minted otherwise must stay as it is.
      console.warn(`  ~ ${series.key}: key does not match its season and slug`);
    }
    const path = `${series.season}/${series.slug}`;
    if (paths.has(path)) throw new Error(`duplicate published path: ${path}`);
    paths.add(path);
    // A file split into several class pages is listed once per page, so a
    // URL may repeat; it may not be both published and skipped.
    for (const page of series.pages) {
      if (skippedUrls.has(page.url)) throw new Error(`${page.url} is both listed and skipped`);
    }
  }

  const series = all
    .slice()
    .sort((a, b) => a.season.localeCompare(b.season) || a.slug.localeCompare(b.slug))
    .map(buildSeries);

  // Every section and race table of every file reaches some page.
  for (const [file, titles] of claimed) {
    const sw = parsed.get(file)!;
    const published = sw.summaries.length > 0 ? sw.summaries.map((s) => s.title ?? '') : sw.races.map((r) => r.title);
    const missing = published.filter((t) => !titles.has(t));
    if (missing.length > 0) throw new Error(`${file}: no page publishes ${missing.map((t) => `"${t}"`).join(', ')}`);
  }

  writeFileSync(OUT, `${JSON.stringify({ version: 1, out: 'as-published', series }, null, 2)}\n`);
  const pages = series.reduce((n, s) => n + s.fleets.length, 0);
  console.log(`${series.length} series, ${pages} pages → ${OUT}`);
  console.log('\nNext: pnpm --dir ../sailscoring archive-generate ../kyc-archive/as-published.config.json');
}

main();
