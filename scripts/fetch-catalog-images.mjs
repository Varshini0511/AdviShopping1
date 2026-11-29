// scripts/fetch-catalog-images.mjs
//
// Downloads every image referenced by scripts/catalog-data.mjs, normalises it
// to a square 800×800 WebP and writes it under public/products/ (products) and
// public/banners/ (storefront photography). Resumable: existing files are
// skipped, so a rerun only fetches what's missing. No API keys.
//
//   node scripts/fetch-catalog-images.mjs            # products + variants + banners
//   node scripts/fetch-catalog-images.mjs --force    # re-download everything
//
// Sources (see catalog-data.mjs): dj DummyJSON · fs FakeStoreAPI · us Unsplash
// · ol Open Library covers · wm Wikimedia Commons.

import sharp from 'sharp';
import { mkdir, writeFile, access } from 'node:fs/promises';
import path from 'node:path';
import { LEGACY, PRODUCTS, BANNERS } from './catalog-data.mjs';

const FORCE = process.argv.includes('--force');
const UA =
  'AdviShoppingCatalogBuilder/1.0 (portfolio demo; https://github.com/Varshini0511/AdviShopping1)';
const PROD_DIR = path.join('public', 'products');
const BANNER_DIR = path.join('public', 'banners');
const SIZE = 800;

const slug = (n) =>
  n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const exists = (p) => access(p).then(() => true).catch(() => false);

// Resolve a source token (e.g. "dj:78") to a downloadable URL. DummyJSON and
// FakeStore need a tiny API lookup; the rest are direct.
const djCache = new Map();
async function djImages(id) {
  if (!djCache.has(id)) {
    const r = await fetch(`https://dummyjson.com/products/${id}?select=images,thumbnail`, {
      headers: { 'User-Agent': UA },
    });
    const j = await r.json();
    djCache.set(id, j.images?.length ? j.images : j.thumbnail ? [j.thumbnail] : []);
  }
  return djCache.get(id);
}
const fsCache = new Map();
async function fsImage(id) {
  if (!fsCache.has(id)) {
    const j = await (await fetch(`https://fakestoreapi.com/products/${id}`, { headers: { 'User-Agent': UA } })).json();
    fsCache.set(id, j.image);
  }
  return fsCache.get(id);
}

async function resolve(src) {
  const [kind, ...rest] = src.split(':');
  const arg = rest.join(':');
  switch (kind) {
    case 'dj':
      return { url: (await djImages(arg))[0], fit: 'contain' };
    case 'fs':
      return { url: await fsImage(arg), fit: 'contain' };
    case 'us':
      // Unsplash static CDN — product/lifestyle photos, cropped square.
      return { url: `https://images.unsplash.com/photo-${arg}?w=1000&q=80&fm=jpg&fit=crop`, fit: 'cover' };
    case 'ol': {
      const [by, val] = arg.split(':'); // isbn:<n> | id:<n>
      return { url: `https://covers.openlibrary.org/b/${by}/${val}-L.jpg?default=false`, fit: 'contain' };
    }
    case 'wm':
      return { url: `https://upload.wikimedia.org/wikipedia/commons/${arg}`, fit: 'contain' };
    default:
      throw new Error(`unknown image source: ${src}`);
  }
}

async function fetchOne(src, outPath) {
  if (!FORCE && (await exists(outPath))) return 'skip';
  const { url, fit } = await resolve(src);
  if (!url) throw new Error(`no URL for ${src}`);
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const img = sharp(buf, { failOn: 'none' }).rotate(); // honour EXIF orientation
  const resized =
    fit === 'cover'
      ? img.resize(SIZE, SIZE, { fit: 'cover', position: 'attention' })
      : img.resize(SIZE, SIZE, { fit: 'contain', background: { r: 255, g: 255, b: 255 } }).flatten({ background: '#ffffff' });
  await resized.webp({ quality: 82 }).toFile(outPath);
  return 'ok';
}

await mkdir(PROD_DIR, { recursive: true });
await mkdir(BANNER_DIR, { recursive: true });

// Build the work list: one primary image per product (+ any per-variant image),
// plus the storefront banners.
const jobs = [];
for (const p of PRODUCTS) {
  jobs.push({ src: p.img, out: path.join(PROD_DIR, `${slug(p.name)}.webp`), label: p.name });
}
for (const [name, meta] of Object.entries(LEGACY)) {
  jobs.push({ src: meta.img, out: path.join(PROD_DIR, `${slug(name)}.webp`), label: name });
  for (const [, vsrc] of Object.entries(meta.variantImg ?? {})) {
    jobs.push({ src: vsrc, out: path.join(PROD_DIR, `${slug(name)}-${slug(_vkey(meta, vsrc))}.webp`), label: `${name} (variant)` });
  }
}
for (const [file, src] of BANNERS) {
  jobs.push({ src, out: path.join(BANNER_DIR, `${file}.webp`), label: `banner:${file}`, banner: true });
}

function _vkey(meta, vsrc) {
  return Object.entries(meta.variantImg).find(([, s]) => s === vsrc)[0];
}

let ok = 0, skip = 0, fail = 0;
const failures = [];
const CONCURRENCY = 6;
let i = 0;
async function worker() {
  while (i < jobs.length) {
    const job = jobs[i++];
    try {
      const r = await fetchOne(job.src, job.out);
      if (r === 'ok') { ok++; console.log(`  ✓ ${job.label}`); }
      else { skip++; }
    } catch (e) {
      fail++;
      failures.push(`${job.label} [${job.src}]: ${e.message}`);
      console.error(`  ✗ ${job.label} [${job.src}]: ${e.message}`);
    }
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));

// Record attribution for the licensed Wikimedia Commons image.
const credits = `# Image credits

Most product images come from DummyJSON, FakeStoreAPI (public demo catalog
photos), Unsplash (Unsplash License) and Open Library (book covers). These
require no attribution. The following do:

- **4K Action Camera** — "GoPro Hero 9 Black - Front 2" by Greyfiveys,
  licensed under CC BY-SA 4.0.
  https://commons.wikimedia.org/w/index.php?curid=125307198
`;
await writeFile(path.join('public', 'products', 'IMAGE-CREDITS.md'), credits);

console.log(`\nDONE — ok: ${ok}, skipped: ${skip}, failed: ${fail}, total: ${jobs.length}`);
if (failures.length) {
  console.log('\nFAILURES:');
  for (const f of failures) console.log('  ' + f);
  process.exit(1);
}
