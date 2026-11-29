// components/ProductCard.tsx
'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useContext, useState } from 'react';
import { FiShoppingCart, FiCheck, FiSliders } from 'react-icons/fi';
import { CartContext } from '@/context/CartContext';
import { formatPrice, type CardProduct } from '@/lib/catalog';

// Backwards-compatible prop type: the search pipeline builds a slightly
// different object, so accept the fields the card actually reads.
export type Product = Partial<CardProduct> & {
  id: string | number;
  name: string;
  image_url: string | null;
  stock: number;
  price?: number | null;
  discount_percent?: number | null;
};

function Stars({ rating }: { rating: number }) {
  return (
    <span className="relative inline-block text-sm leading-none" aria-hidden>
      <span className="text-slate-700">★★★★★</span>
      <span
        className="absolute inset-0 overflow-hidden text-amber-400"
        style={{ width: `${(Math.max(0, Math.min(5, rating)) / 5) * 100}%` }}
      >
        ★★★★★
      </span>
    </span>
  );
}

export default function ProductCard({ product }: { product: Product }) {
  const { addToCart } = useContext(CartContext);
  const outOfStock = product.stock <= 0;
  const discount = Number(product.discount) || Number(product.discount_percent) || 0;
  const was = product.was ?? null;
  const canQuickAdd = !outOfStock && (product.variantCount ?? 0) <= 1 && product.defaultVariantId != null;

  const [state, setState] = useState<'idle' | 'adding' | 'added' | 'login'>('idle');

  async function quickAdd(e: React.MouseEvent) {
    e.preventDefault(); // the card is a link — don't navigate
    if (!product.defaultVariantId || state === 'adding') return;
    setState('adding');
    const r = await addToCart(product.defaultVariantId, Number(product.id));
    setState(r === 'added' ? 'added' : r === 'login_required' ? 'login' : 'idle');
    if (r === 'added') setTimeout(() => setState('idle'), 1600);
  }

  return (
    <Link href={`/product/${product.id}`} className="group block h-full">
      <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-900/60 shadow-lg shadow-black/20 backdrop-blur-sm transition duration-200 hover:-translate-y-1 hover:border-indigo-400/40 hover:shadow-2xl hover:shadow-indigo-500/15">
        {/* Image */}
        <div className="relative aspect-square w-full overflow-hidden bg-white">
          <Image
            src={product.image_url || '/placeholder.svg'}
            alt={product.name}
            fill
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            className="object-cover transition duration-500 group-hover:scale-105"
          />

          <div className="absolute left-0 top-3 flex flex-col gap-1">
            {discount > 0 && (
              <span className="rounded-r-full bg-rose-600 py-1 pl-2.5 pr-3 text-xs font-bold text-white shadow">
                -{Math.round(discount)}%
              </span>
            )}
            {product.bestseller && (
              <span className="rounded-r-full bg-amber-400 py-1 pl-2.5 pr-3 text-xs font-bold text-slate-900 shadow">
                ★ Bestseller
              </span>
            )}
          </div>

          {outOfStock && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60">
              <span className="rounded-full bg-slate-900/90 px-3 py-1 text-sm font-semibold text-white ring-1 ring-white/15">
                Out of stock
              </span>
            </div>
          )}

          {/* Quick action — appears on hover (and is always visible on touch). */}
          {!outOfStock && (
            <div className="absolute inset-x-3 bottom-3 translate-y-2 opacity-0 transition duration-200 group-hover:translate-y-0 group-hover:opacity-100 max-sm:translate-y-0 max-sm:opacity-100">
              {canQuickAdd ? (
                <button
                  onClick={quickAdd}
                  className={`flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold shadow-lg transition ${
                    state === 'added'
                      ? 'bg-emerald-500 text-white'
                      : state === 'login'
                        ? 'bg-amber-500 text-slate-900'
                        : 'bg-white text-slate-900 hover:bg-indigo-600 hover:text-white'
                  }`}
                >
                  {state === 'added' ? (
                    <><FiCheck /> Added</>
                  ) : state === 'login' ? (
                    'Log in to add'
                  ) : state === 'adding' ? (
                    'Adding…'
                  ) : (
                    <><FiShoppingCart /> Add to cart</>
                  )}
                </button>
              ) : (
                <span className="flex w-full items-center justify-center gap-2 rounded-lg bg-white/90 px-3 py-2 text-xs font-semibold text-slate-900 shadow-lg">
                  <FiSliders /> Choose options
                </span>
              )}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex flex-1 flex-col p-3 sm:p-4">
          <h2 className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-snug text-slate-100 transition group-hover:text-indigo-300">
            {product.name}
          </h2>

          <div className="mt-1.5 flex items-center gap-1.5 text-xs">
            {product.rating ? (
              <>
                <Stars rating={product.rating} />
                <span className="font-medium text-slate-300">{product.rating.toFixed(1)}</span>
                {product.review_count != null && (
                  <span className="text-slate-500">({product.review_count.toLocaleString()})</span>
                )}
              </>
            ) : (
              <span className="text-slate-500">No reviews yet</span>
            )}
          </div>

          {product.price != null && (
            <div className="mt-2 flex items-baseline gap-2">
              {product.fromPrice && <span className="text-xs font-normal text-slate-400">from</span>}
              <span className="text-lg font-bold text-white">{formatPrice(product.price)}</span>
              {was != null && (
                <span className="text-xs text-slate-500 line-through">{formatPrice(was)}</span>
              )}
            </div>
          )}

          <div className="mt-auto pt-2.5">
            {outOfStock ? (
              <span className="text-xs font-semibold text-rose-400">Out of stock</span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                In stock{product.stock <= 10 ? ` · ${product.stock} left` : ''}
              </span>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}
