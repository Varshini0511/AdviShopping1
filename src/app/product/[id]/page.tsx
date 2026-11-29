// src/app/product/[id]/page.tsx

import { createServerComponentClient } from '@supabase/auth-helpers-nextjs';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import type { Metadata } from 'next';
import ProductDetails from '@/components/ProductDetails';
import ProductCard from '@/components/ProductCard';
import { CARD_SELECT, toCardProduct, slugForName } from '@/lib/catalog';

export async function generateStaticParams() {
  const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_KEY!
  );
  const { data: products } = await supabaseAdmin.from('products').select('id');
  return products?.map(({ id }) => ({ id: id.toString() })) || [];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const supabase = createServerComponentClient({ cookies });
  const { data } = await supabase
    .from('products')
    .select('name, description')
    .eq('id', parseInt(id))
    .single();
  if (!data) return { title: 'Product not found' };
  return { title: data.name, description: data.description?.slice(0, 160) };
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const supabase = createServerComponentClient({ cookies });
  const { id } = await params;

  // Explicit product columns, NOT '*': the row also holds embedding vectors a
  // client component would otherwise ship to the browser.
  const { data: product } = await supabase
    .from('products')
    .select(`
      id, name, description, rating, review_count, category_id,
      category(category_name),
      product_variants(*),
      product_spec(*)
    `)
    .eq('id', parseInt(id))
    .single();

  if (!product) notFound();

  const cat = product.category as { category_name: string } | { category_name: string }[] | null;
  const categoryName = (Array.isArray(cat) ? cat[0] : cat)?.category_name;

  // Related products from the same category.
  const { data: relatedRows } = product.category_id
    ? await supabase
        .from('products')
        .select(CARD_SELECT)
        .eq('category_id', product.category_id)
        .neq('id', product.id)
        .limit(6)
    : { data: [] };
  const related = (relatedRows ?? []).map(toCardProduct);

  return (
    <div className="container mx-auto px-4 py-6">
      {/* Breadcrumb */}
      <nav className="mb-4 text-xs text-slate-400">
        <Link href="/" className="hover:text-slate-200">Home</Link>
        {categoryName && (
          <>
            <span className="mx-1.5">/</span>
            <Link href={`/category/${slugForName(categoryName)}`} className="hover:text-slate-200">{categoryName}</Link>
          </>
        )}
        <span className="mx-1.5">/</span>
        <span className="text-slate-300">{product.name}</span>
      </nav>

      <ProductDetails product={product} rating={product.rating} reviewCount={product.review_count} />

      {related.length > 0 && (
        <section className="mt-14">
          <h2 className="mb-4 text-xl font-bold tracking-tight text-slate-100">You might also like</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
