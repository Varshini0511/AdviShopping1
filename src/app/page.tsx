// src/app/page.tsx

import { createServerComponentClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import Link from 'next/link';
import Image from 'next/image';
import ProductCard from '@/components/ProductCard';
import { CATEGORIES, CARD_SELECT, toCardProduct } from '@/lib/catalog';

export const revalidate = 60;

// Queries that share no words with the products they find — they only work
// because of semantic search. Shown as clickable chips in the hero.
const EXAMPLE_QUERIES = [
  'device to call someone',
  'something to listen to music',
  'book about building good habits',
  'gift for a home cook',
];

const CAPABILITIES = [
  { icon: '🔎', title: 'Hybrid search', body: 'Keyword + semantic retrieval, rank-fused and reranked — every search shows its 6 stages.', href: '/search?q=device%20to%20call%20someone', cta: 'See it rank' },
  { icon: '💬', title: 'Shopping agent', body: 'Ask the chat to “add a watch to my cart”. It calls real tools and can’t invent products.', href: '/login', cta: 'Try the demo' },
  { icon: '📷', title: 'Visual search', body: 'Upload a photo and CLIP finds visually similar products in the catalog.', href: '/visual-search', cta: 'Upload an image' },
  { icon: '📄', title: 'Document AI', body: 'Extract structured data from invoices, receipts and datasheets — validated and cross-checked.', href: '/extract', cta: 'Try a sample' },
];

function SectionHeader({ title, href, linkLabel }: { title: string; href?: string; linkLabel?: string }) {
  return (
    <div className="mb-4 flex items-end justify-between">
      <h2 className="text-xl font-bold tracking-tight text-slate-100 sm:text-2xl">{title}</h2>
      {href && (
        <Link href={href} className="text-sm font-semibold text-indigo-400 transition hover:text-indigo-300">
          {linkLabel ?? 'View all'} →
        </Link>
      )}
    </div>
  );
}

function Row({ products }: { products: ReturnType<typeof toCardProduct>[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </div>
  );
}

export default async function Home() {
  const visualSearchOff = process.env.DISABLE_VISUAL_SEARCH === 'true';
  const supabase = createServerComponentClient({ cookies });

  const [{ data: bestRows }, { data: dealRows }, { data: newRows }, { count }] = await Promise.all([
    supabase.from('products').select(CARD_SELECT).eq('bestseller', true).order('review_count', { ascending: false }).limit(12),
    supabase.from('products').select(CARD_SELECT).gt('discount_percent', 0).order('discount_percent', { ascending: false }).limit(12),
    supabase.from('products').select(CARD_SELECT).order('created_at', { ascending: false }).limit(12),
    supabase.from('products').select('id', { count: 'exact', head: true }),
  ]);

  const bestsellers = (bestRows ?? []).map(toCardProduct);
  const deals = (dealRows ?? []).map(toCardProduct);
  const newArrivals = (newRows ?? []).map(toCardProduct);

  if (!bestRows && !newRows) {
    return (
      <p className="container mx-auto px-4 py-16 text-center text-slate-400">
        We couldn&apos;t load the catalog right now. Please refresh in a moment.
      </p>
    );
  }

  return (
    <div className="container mx-auto px-4 py-6">
      {/* Hero */}
      <section className="relative mb-10 overflow-hidden rounded-3xl border border-white/10 shadow-2xl shadow-indigo-950/40">
        <Image src="/banners/hero.webp" alt="" fill priority sizes="100vw" className="object-cover" />
        <div className="absolute inset-0 bg-gradient-to-br from-slate-950/95 via-slate-950/80 to-indigo-950/60" />
        <div className="relative px-6 py-12 sm:px-10 sm:py-16 lg:py-20">
          <span className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-indigo-200">
            AI-powered shopping demo
          </span>
          <h1 className="mt-4 max-w-2xl text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl">
            Search that understands what you <span className="text-indigo-400">mean</span>.
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
            Describe what you need — not what it&apos;s called. {count ?? 'Over a hundred'} products across eight
            categories, with keyword + semantic search, a tool-calling shopping agent, visual search and document AI.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/category/electronics" className="rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-900/40 transition hover:bg-indigo-500">
              Start shopping
            </Link>
            <Link href="/search?q=something%20to%20listen%20to%20music" className="rounded-full border border-white/25 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20">
              See hybrid search
            </Link>
          </div>

          <p className="mt-7 text-xs font-semibold uppercase tracking-wide text-slate-400">Try a natural-language search</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {EXAMPLE_QUERIES.map((q) => (
              <Link
                key={q}
                href={`/search?q=${encodeURIComponent(q)}`}
                className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm font-medium text-slate-200 backdrop-blur transition hover:border-indigo-400/50 hover:bg-white/10"
              >
                {q}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Shop by category */}
      <section className="mb-12">
        <SectionHeader title="Shop by category" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {CATEGORIES.map((c) => (
            <Link
              key={c.slug}
              href={`/category/${c.slug}`}
              className="group relative aspect-[4/3] overflow-hidden rounded-2xl border border-white/10"
            >
              <Image src={c.banner} alt={c.label} fill sizes="(max-width: 640px) 50vw, 25vw" className="object-cover transition duration-500 group-hover:scale-105" />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/30 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4">
                <h3 className="text-base font-bold text-white sm:text-lg">{c.label}</h3>
                <p className="text-xs text-slate-300">{c.blurb}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Bestsellers */}
      {bestsellers.length > 0 && (
        <section className="mb-12">
          <SectionHeader title="Bestsellers" href="/search?q=bestseller" linkLabel="Browse" />
          <Row products={bestsellers} />
        </section>
      )}

      {/* Deals */}
      {deals.length > 0 && (
        <section className="mb-12">
          <SectionHeader title="Today’s deals" />
          <Row products={deals} />
        </section>
      )}

      {/* New arrivals */}
      {newArrivals.length > 0 && (
        <section className="mb-12">
          <SectionHeader title="New arrivals" />
          <Row products={newArrivals} />
        </section>
      )}

      {/* AI capabilities */}
      <section className="mb-6 rounded-3xl border border-white/10 bg-slate-900/50 p-5 sm:p-7">
        <div className="mb-4">
          <h2 className="text-xl font-bold tracking-tight text-slate-100 sm:text-2xl">Built to show the AI, not just sell</h2>
          <p className="mt-1 text-sm text-slate-400">This is a portfolio demo — every feature below is real and inspectable.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {CAPABILITIES.map((c) => (
            <div key={c.title} className="rounded-2xl border border-white/10 bg-slate-950/40 p-4">
              <p className="text-sm font-semibold text-slate-100">
                <span aria-hidden className="mr-2">{c.icon}</span>
                {c.title}
                {c.title === 'Visual search' && visualSearchOff && (
                  <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                    off on this demo
                  </span>
                )}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{c.body}</p>
              <Link href={c.href} className="mt-2 inline-block text-xs font-semibold text-indigo-400 hover:text-indigo-300">
                {c.cta} →
              </Link>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
