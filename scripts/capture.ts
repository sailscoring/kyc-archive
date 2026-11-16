/**
 * `pnpm capture` — fetch the club's results index pages and every results
 * page listed in `sources/series.json`.
 *
 *   pnpm capture              # skip files already on disk
 *   pnpm capture --refresh    # re-fetch everything
 *
 * The index pages (`kyc.ie/results-{year}/` and the Sovereign's Cup pages)
 * are fetched first: they are what `pnpm catalog` reads to find results the
 * series list does not carry yet, so a refresh of a season still being
 * sailed starts with them. The pages a skip is recorded against are fetched
 * too, as the evidence for the skip.
 *
 * Single-threaded with a delay between requests, never parallelised.
 * Existing files are reused rather than re-fetched: a finished series'
 * results are frozen, so `--refresh` matters only while one is still being
 * sailed. Files are written as received — bytes, not re-encoded.
 */

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import { SEASONS, SOVEREIGNS_PAGES, indexUrl } from './club-index';
import { captureFile, readSeriesFile } from './series';

const DELAY_MS = 750;
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (sailscoring kyc-archive capture)',
  Accept: 'text/html,*/*',
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchTo(url: string, path: string): Promise<boolean> {
  const res = await fetch(url, { headers: HEADERS, redirect: 'follow' });
  if (!res.ok) {
    console.warn(`  ! ${res.status} ${url}`);
    return false;
  }
  const body = Buffer.from(await res.arrayBuffer());
  // An error or placeholder page is short; never write one over good data.
  if (body.length < 1024) {
    console.warn(`  ! suspiciously short (${body.length} bytes) ${url}`);
    return false;
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, body);
  return true;
}

/** Fetch `url` unless it is already on disk; true when fetched. */
async function capture(url: string, refresh: boolean): Promise<boolean> {
  const path = captureFile(url);
  if (!refresh && existsSync(path)) {
    console.log(`  = ${path}`);
    return false;
  }
  const ok = await fetchTo(url, path);
  if (ok) console.log(`  + ${path}`);
  await sleep(DELAY_MS);
  return ok;
}

async function main(): Promise<void> {
  const refresh = process.argv.slice(2).includes('--refresh');
  const { series, skipped } = readSeriesFile();
  const indexes = [...SEASONS.map(indexUrl), ...Object.values(SOVEREIGNS_PAGES)];
  const pages = [...new Set([...series.flatMap((s) => s.pages.map((p) => p.url)), ...skipped.map((s) => s.url)])];
  console.log(`${indexes.length} index pages, ${pages.length} results pages`);

  let fetched = 0;
  for (const url of [...indexes, ...pages]) if (await capture(url, refresh)) fetched++;
  console.log(`${fetched} fetched\n\nNext: pnpm catalog, then pnpm emit-as-published`);
}

void main();
