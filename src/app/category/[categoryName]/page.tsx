// src/app/category/[categoryName]/page.tsx

import { createServerComponentClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import ProductCard from '@/components/ProductCard';
import SortSelect from '@/components/SortSelect';
import { CARD_SELECT, toCardProduct, categoryBySlug, type CardProduct } from '@/lib/catalog';

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ categoryName: string }>;
}): Promise<Metadata> {
  const { categoryName } = await params;
  const cat = categoryBySlug(categoryName);
  return { title: cat ? cat.label : 'Category' };
}

function sortProducts(items: CardProduct[], sort?: string): CardProduct[] {
  const arr = [...items];
  switch (sort) {
    case 'price-asc':
      return arr.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
    case 'price-desc':
      return arr.sort((a, b) => (b.price ?? -Infinity) - (a.price ?? -Infinity));
    case 'rating':
      return arr.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    case 'name':
      return arr.sort((a, b) => a.name.localeCompare(b.name));
    default:
      // Featured: bestsellers first, then by review volume.
      return arr.sort(
        (a, b) => Number(b.bestseller) - Number(a.bestseller) || (b.review_count ?? 0) - (a.review_count ?? 0)
      );
  }
}

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ categoryName: string }>;
  searchParams?: Promise<{ sort?: string }>;
}) {
  const { categoryName } = await params;
  const cat = categoryBySlug(categoryName);
  if (!cat) notFound();

  const sort = (await searchParams)?.sort;
  const supabase = createServerComponentClient({ cookies });

  const { data: products } = await supabase
    .from('products')
    .select(`${CARD_SELECT}, category!inner(category_name)`)
    .eq('category.category_name', cat.name);

  const cards = sortProducts((products ?? []).map(toCardProduct), sort);

  return (
    <div className="container mx-auto px-4 py-6">
      {/* Banner header */}
      <section className="relative mb-6 overflow-hidden rounded-2xl border border-white/10">
        <Image src={cat.banner} alt="" fill sizes="100vw" className="object-cover" />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 to-slate-950/50" />
        <div className="relative px-5 py-8 sm:px-8 sm:py-10">
          <nav className="mb-2 text-xs text-slate-400">
            <Link href="/" className="hover:text-slate-200">Home</Link>
            <span className="mx-1.5">/</span>
            <span className="text-slate-300">{cat.label}</span>
          </nav>
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">{cat.label}</h1>
          <p className="mt-1 text-sm text-slate-300">{cat.blurb}</p>
        </div>
      </section>

      {/* Toolbar */}
      <div className="mb-5 flex items-center justify-between gap-3">
        <span className="text-sm text-slate-400">
          {cards.length} {cards.length === 1 ? 'item' : 'items'}
        </span>
        <SortSelect value={sort ?? 'featured'} />
      </div>

      {cards.length === 0 ? (
        <p className="py-12 text-center text-slate-400">No products found in this category yet.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
          {cards.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
}
