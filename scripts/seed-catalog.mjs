// scripts/seed-catalog.mjs
//
// Grows the catalog to a production-sized store (8 categories, ~160 products)
// and repoints every product at the better images fetched by
// scripts/fetch-catalog-images.mjs.
//
//   node scripts/fetch-catalog-images.mjs   # first — writes public/products/*
//   node scripts/seed-catalog.mjs           # then — writes the database
//   npm run embeddings                      # finally — embed the new rows
//   npm run image-embeddings
//
// Idempotent and non-destructive:
//   • categories are ensured (and "Dress" is renamed to "Fashion", which
//     carries the existing apparel products across — no rows are deleted);
//   • the 32 original products keep their names, descriptions and variants,
//     and only have their image_url (and a Brand/Author spec) updated;
//   • new products are inserted once and skipped on reruns (by name).
//
// Price model: product_variants.price is the FINAL selling price (what the
// cart and the agent charge). discount_percent only drives a struck-through
// "was" price in the UI; it is never subtracted again.

import { config } from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import { LEGACY, PRODUCTS, CATEGORIES } from './catalog-data.mjs';

config({ path: '.env.local', quiet: true });
const s = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);

const slug = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const imgPath = (name) => `/products/${slug(name)}.webp`;

// ---------------------------------------------------------------------------
// 1. Categories — rename Dress→Fashion, then ensure the full set exists.
// ---------------------------------------------------------------------------
{
  const { data: existing } = await s.from('category').select('id, category_name');
  const names = new Map((existing ?? []).map((c) => [c.category_name, c.id]));
  if (names.has('Dress') && !names.has('Fashion')) {
    await s.from('category').update({ category_name: 'Fashion' }).eq('id', names.get('Dress'));
    console.log('renamed category Dress → Fashion');
  }
}
{
  const { data: existing } = await s.from('category').select('category_name');
  const have = new Set((existing ?? []).map((c) => c.category_name));
  const missing = CATEGORIES.filter((c) => !have.has(c));
  if (missing.length) {
    await s.from('category').insert(missing.map((category_name) => ({ category_name })));
    console.log('added categories:', missing.join(', '));
  }
}
const { data: cats } = await s.from('category').select('id, category_name');
const catId = Object.fromEntries(cats.map((c) => [c.category_name, c.id]));

// ---------------------------------------------------------------------------
// 2. Legacy products — update images + add a Brand/Author spec.
// ---------------------------------------------------------------------------
let legacyUpdated = 0;
for (const [name, meta] of Object.entries(LEGACY)) {
  const { data: prod } = await s
    .from('products')
    .select('id, product_variants(id, color), product_spec(spec_name)')
    .eq('name', name)
    .maybeSingle();
  if (!prod) {
    console.warn(`  legacy product not found (skipped): ${name}`);
    continue;
  }

  await s.from('products').update({ image_url: imgPath(name) }).eq('id', prod.id);

  // Variant images: the product shot by default; a per-colour override if given.
  for (const v of prod.product_variants ?? []) {
    let url = imgPath(name);
    const override = meta.variantImg?.[v.color];
    if (override) url = `/products/${slug(name)}-${slug(v.color)}.webp`;
    const patch = { image_url: url };
    const newColor = meta.renameColor?.[v.color];
    if (newColor) patch.color = newColor;
    await s.from('product_variants').update(patch).eq('id', v.id);
  }

  // Brand / Author spec (only if not already present).
  const specNames = new Set((prod.product_spec ?? []).map((x) => x.spec_name));
  if (meta.brand && !specNames.has('Brand'))
    await s.from('product_spec').insert({ product_id: prod.id, spec_name: 'Brand', spec_value: meta.brand });
  if (meta.author && !specNames.has('Author'))
    await s.from('product_spec').insert({ product_id: prod.id, spec_name: 'Author', spec_value: meta.author });

  legacyUpdated++;
}
console.log(`legacy products updated: ${legacyUpdated}`);

// ---------------------------------------------------------------------------
// 3. New products — insert once (skip by name on reruns).
// ---------------------------------------------------------------------------
let added = 0, skipped = 0;
for (const p of PRODUCTS) {
  const { data: ex } = await s.from('products').select('id').eq('name', p.name).maybeSingle();
  if (ex) { skipped++; continue; }

  const [rating, reviews, discount, bestseller] = p.stats;
  const variantStock = p.stock === 0 ? 0 : 25;
  const totalStock = p.stock === 0 ? 0 : variantStock * p.variants.length;

  const { data: prod, error: pe } = await s
    .from('products')
    .insert({
      name: p.name,
      description: p.desc,
      image_url: imgPath(p.name),
      stock: totalStock,
      bestseller: !!bestseller,
      rating,
      review_count: reviews,
      discount_percent: discount,
      category_id: catId[p.cat],
    })
    .select('id')
    .single();
  if (pe) { console.error(`  ✗ ${p.name}: ${pe.message}`); continue; }

  const variants = p.variants.map(([color, size, price]) => ({
    product_id: prod.id,
    color,
    size,
    price,
    stock: variantStock,
    image_url: imgPath(p.name),
    discount_percent: discount,
  }));
  const { error: ve } = await s.from('product_variants').insert(variants);
  if (ve) console.error(`    variants for ${p.name}: ${ve.message}`);

  const specs = [...(p.brand ? [['Brand', p.brand]] : []), ...(p.author ? [['Author', p.author]] : []), ...p.specs].map(
    ([spec_name, spec_value]) => ({ product_id: prod.id, spec_name, spec_value })
  );
  if (specs.length) await s.from('product_spec').insert(specs);

  added++;
  console.log(`  ✓ ${p.cat} / ${p.name} (${variants.length} variants)`);
}

const { count } = await s.from('products').select('*', { count: 'exact', head: true });
console.log(`\nDONE — added: ${added}, skipped (already existed): ${skipped}, catalog now: ${count} products`);
console.log('Next: npm run embeddings  &&  npm run image-embeddings');
