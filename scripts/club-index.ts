/**
 * The club's results index pages — the source of the event names, the
 * listed dates and the sponsors, and of every results link.
 *
 * `kyc.ie/results-{year}/` is a WordPress page holding one table: start
 * date, end date, event, class(es), sponsor, and a "View" link. The
 * Sovereign's Cup is listed there too, but in 2023 and 2025 the row links a
 * page of its own (`/sovereigns-cup-{year}-results/`) that lists the
 * division pages. Both are read here; nothing else about the site is.
 */

import { readFileSync } from 'node:fs';

import { JSDOM } from 'jsdom';

import { captureFile } from './series';

export const SEASONS = ['2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026'];

export const indexUrl = (season: string) => `https://www.kyc.ie/results-${season}/`;

/** The Sovereign's Cup pages a season's index links instead of results. */
export const SOVEREIGNS_PAGES: Record<string, string> = {
  '2023': 'https://www.kyc.ie/sovereigns-cup-2023-results/',
  '2025': 'https://www.kyc.ie/sovereigns-cup-2025-results/',
};

export interface IndexRow {
  /** The index page the row is on. */
  season: string;
  /** The two date cells as published: "26-Dec" (2019–20) or "26/12/2021". */
  start: string;
  end: string;
  event: string;
  classes: string;
  sponsor: string;
  /** The results links, normalised to https (the index mixes schemes). */
  urls: string[];
}

const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** One results URL, with the scheme fixed and any fragment dropped — the
 *  index has `22Gunsmoke22.html#`. */
export function normaliseUrl(href: string): string {
  const url = new URL(href);
  url.protocol = 'https:';
  url.hash = '';
  return url.href;
}

export function readIndex(season: string): IndexRow[] {
  const html = readFileSync(captureFile(indexUrl(season)), 'utf8');
  const doc = new JSDOM(html).window.document;
  const rows: IndexRow[] = [];
  for (const tr of doc.querySelectorAll('table.tablepress tbody tr')) {
    const cells = [...tr.querySelectorAll('td')];
    const urls = [...tr.querySelectorAll('a[href]')].map((a) => normaliseUrl(a.getAttribute('href')!));
    const [start, end, event, classes, sponsor] = cells.map((c) => text(c));
    if (!event && urls.length === 0) continue;
    rows.push({ season, start, end, event, classes, sponsor: sponsor ?? '', urls });
  }
  return rows;
}

/** The division pages a Sovereign's Cup page links: [label, url]. */
export function readSovereignsPage(url: string): Array<{ label: string; url: string }> {
  const html = readFileSync(captureFile(url), 'utf8');
  const doc = new JSDOM(html).window.document;
  const out: Array<{ label: string; url: string }> = [];
  for (const a of doc.querySelectorAll('a[href*="results.kyc.ie"]')) {
    const row = a.closest('tr');
    const cells = row ? [...row.querySelectorAll('td')].map((c) => text(c)) : [];
    out.push({ label: cells.slice(0, -1).join(' '), url: normaliseUrl(a.getAttribute('href')!) });
  }
  return out;
}

/** Every results link the club publishes, with the row that lists it. A
 *  Sovereign's Cup page's division links carry its row from the index. */
export function allLinks(): Array<{ url: string; row: IndexRow; label?: string }> {
  const out: Array<{ url: string; row: IndexRow; label?: string }> = [];
  for (const season of SEASONS) {
    let sovereigns = false;
    for (const row of readIndex(season)) {
      for (const url of row.urls) {
        if (url === SOVEREIGNS_PAGES[season]) {
          sovereigns = true;
          for (const link of readSovereignsPage(url)) out.push({ url: link.url, row, label: link.label });
        } else {
          out.push({ url, row });
        }
      }
    }
    // The 2025 Sovereign's Cup page is linked from nowhere on the season's
    // index; its row is what the page itself states, which is no dates and
    // no sponsor.
    const page = SOVEREIGNS_PAGES[season];
    if (page && !sovereigns) {
      const row: IndexRow = { season, start: '', end: '', event: "Sovereign's Cup", classes: '', sponsor: '', urls: [page] };
      for (const link of readSovereignsPage(page)) out.push({ url: link.url, row, label: link.label });
    }
  }
  return out;
}

/** A listed date as ISO, where it states a day, a month and a year that
 *  falls in the season; null otherwise. The 2019–20 pages give "26-Dec",
 *  with the year left to the page. */
export function listedDate(cell: string, season: string): string | null {
  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  let m = /^(\d{1,2})-([A-Za-z]{3})$/.exec(cell);
  if (m && months.includes(m[2].toLowerCase())) {
    return `${season}-${String(months.indexOf(m[2].toLowerCase()) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(cell);
  if (m && m[3] === season) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}
