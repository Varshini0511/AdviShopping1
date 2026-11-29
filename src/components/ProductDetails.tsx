// src/components/ProductDetails.tsx
'use client';

import { useState, useEffect, useContext, useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { FiShoppingCart, FiTruck, FiRefreshCw, FiShield } from 'react-icons/fi';
import { CartContext } from '@/context/CartContext';
import { priceInfo, formatPrice } from '@/lib/catalog';

type Product = { id: number; name: string; description: string };
type ProductVariant = {
  id: number;
  color: string;
  size: string;
  price: number;
  stock: number;
  image_url: string;
  discount_percent?: number | null;
  product_id: number;
};
type ProductSpec = { id: number; spec_name: string; spec_value: string };
type DetailedProduct = Product & {
  product_variants: ProductVariant[];
  product_spec: ProductSpec[];
};

type Feedback = { kind: 'success' | 'login' | 'error'; text: string };

function Stars({ rating }: { rating: number }) {
  return (
    <span className="relative inline-block text-base leading-none" aria-hidden>
      <span className="text-slate-700">★★★★★</span>
      <span className="absolute inset-0 overflow-hidden text-amber-400" style={{ width: `${(rating / 5) * 100}%` }}>
        ★★★★★
      </span>
    </span>
  );
}

export default function ProductDetails({ product, rating, reviewCount }: { product: DetailedProduct; rating?: number | null; reviewCount?: number | null }) {
  const { addToCart } = useContext(CartContext);
  const [selectedVariant, setSelectedVariant] = useState(product?.product_variants[0]);
  const [selectedColor, setSelectedColor] = useState(product?.product_variants[0]?.color);
  const [selectedSize, setSelectedSize] = useState(product?.product_variants[0]?.size);
  const [adding, setAdding] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  useEffect(() => {
    if (product?.product_variants) {
      const newVariant = product.product_variants.find(
        (v) => v.color === selectedColor && v.size === selectedSize
      );
      if (newVariant) {
        setSelectedVariant(newVariant);
        setFeedback(null);
      }
    }
  }, [selectedColor, selectedSize, product?.product_variants]);

  // Unique gallery images across variants (most products have one or two).
  const gallery = useMemo(() => {
    const seen = new Set<string>();
    const imgs: string[] = [];
    for (const v of product?.product_variants ?? []) {
      const u = v.image_url || '/placeholder.svg';
      if (!seen.has(u)) { seen.add(u); imgs.push(u); }
    }
    return imgs;
  }, [product?.product_variants]);

  if (!product || !product.product_variants || product.product_variants.length === 0) {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-slate-100">Product not found or currently unavailable.</h1>
        <Link href="/" className="mt-4 inline-block text-sm font-semibold text-indigo-400 hover:text-indigo-300">
          ← Back to the store
        </Link>
      </div>
    );
  }

  const { product_variants, product_spec } = product;
  const uniqueColors = [...new Set(product_variants.map((v) => v.color))];
  const uniqueSizes = [...new Set(product_variants.map((v) => v.size))];
  const brand = product_spec.find((s) => s.spec_name === 'Brand')?.spec_value;
  const specTable = product_spec.filter((s) => s.spec_name !== 'Brand');

  const { price: finalPrice, was } = priceInfo(selectedVariant.price, selectedVariant.discount_percent);
  const mainImage = selectedVariant.image_url || gallery[0] || '/placeholder.svg';

  const handleAddToCart = async () => {
    setAdding(true);
    setFeedback(null);
    const result = await addToCart(selectedVariant.id, selectedVariant.product_id);
    setAdding(false);
    if (result === 'added') {
      setFeedback({ kind: 'success', text: `Added ${product.name} (${selectedVariant.color}, ${selectedVariant.size}) to your cart.` });
    } else if (result === 'login_required') {
      setFeedback({ kind: 'login', text: 'Please log in to add items to your cart.' });
    } else {
      setFeedback({ kind: 'error', text: "Couldn't add that to your cart. Please try again." });
    }
  };

  return (
    <div className="grid grid-cols-1 gap-8 md:grid-cols-2 md:gap-10">
      {/* Gallery */}
      <div>
        <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-white/10 bg-white">
          <Image
            src={mainImage}
            alt={`${product.name} - ${selectedVariant.color}`}
            fill
            sizes="(max-width: 768px) 100vw, 45vw"
            className="object-contain"
            priority
          />
        </div>
        {gallery.length > 1 && (
          <div className="mt-3 flex gap-2">
            {gallery.map((img) => {
              const active = img === mainImage;
              return (
                <button
                  key={img}
                  onClick={() => {
                    const v = product_variants.find((v) => v.image_url === img);
                    if (v) { setSelectedColor(v.color); setSelectedSize(v.size); }
                  }}
                  className={`relative h-16 w-16 overflow-hidden rounded-lg border bg-white transition ${active ? 'border-indigo-400 ring-2 ring-indigo-400/40' : 'border-white/10 hover:border-slate-500'}`}
                >
                  <Image src={img} alt="" fill sizes="64px" className="object-contain" />
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Details */}
      <div>
        {brand && <p className="text-sm font-semibold uppercase tracking-wide text-indigo-400">{brand}</p>}
        <h1 className="mt-1 text-2xl font-bold text-slate-100 sm:text-3xl">{product.name}</h1>

        {rating ? (
          <div className="mt-2 flex items-center gap-2 text-sm">
            <Stars rating={rating} />
            <span className="font-medium text-slate-200">{rating.toFixed(1)}</span>
            {reviewCount != null && <span className="text-slate-500">· {reviewCount.toLocaleString()} reviews</span>}
          </div>
        ) : null}

        {/* Price */}
        <div className="mt-4 flex items-baseline gap-3">
          <p className="text-3xl font-bold text-white">{formatPrice(finalPrice ?? 0)}</p>
          {was != null && (
            <>
              <p className="text-base text-slate-500 line-through">{formatPrice(was)}</p>
              <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">
                Save {Math.round(selectedVariant.discount_percent ?? 0)}%
              </span>
            </>
          )}
        </div>

        <p className="mt-4 leading-relaxed text-slate-300">{product.description}</p>

        {/* Color */}
        {uniqueColors.length > 0 && uniqueColors[0] !== 'Default' && (
          <div className="mt-6">
            <h3 className="mb-2 text-sm font-semibold text-slate-200">
              Color: <span className="font-normal text-slate-400">{selectedColor}</span>
            </h3>
            <div className="flex flex-wrap gap-2">
              {uniqueColors.map((color) => (
                <button
                  key={color}
                  onClick={() => setSelectedColor(color)}
                  className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
                    selectedColor === color
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                  }`}
                  aria-pressed={selectedColor === color}
                >
                  {color}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Size */}
        {uniqueSizes.length > 0 && uniqueSizes[0] !== 'One Size' && (
          <div className="mt-5">
            <h3 className="mb-2 text-sm font-semibold text-slate-200">
              Size: <span className="font-normal text-slate-400">{selectedSize}</span>
            </h3>
            <div className="flex flex-wrap gap-2">
              {uniqueSizes.map((size) => {
                const isAvailable = product_variants.some((v) => v.color === selectedColor && v.size === size);
                return (
                  <button
                    key={size}
                    onClick={() => setSelectedSize(size)}
                    disabled={!isAvailable}
                    aria-pressed={selectedSize === size}
                    className={`rounded-lg border px-4 py-2 text-sm font-medium transition ${
                      selectedSize === size
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                    } ${!isAvailable ? 'cursor-not-allowed opacity-40' : ''}`}
                  >
                    {size}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <p className={`mt-5 text-sm font-semibold ${selectedVariant.stock > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
          {selectedVariant.stock > 0 ? `In stock${selectedVariant.stock <= 10 ? ` · only ${selectedVariant.stock} left` : ''}` : 'Out of stock'}
        </p>

        <button
          onClick={handleAddToCart}
          disabled={selectedVariant.stock === 0 || adding}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3.5 text-base font-semibold text-white shadow-lg shadow-indigo-900/30 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400 sm:w-auto sm:px-10"
        >
          <FiShoppingCart /> {adding ? 'Adding…' : 'Add to cart'}
        </button>

        {feedback && (
          <p
            role="status"
            className={`mt-4 rounded-lg border px-4 py-3 text-sm ${
              feedback.kind === 'success'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
            }`}
          >
            {feedback.text}{' '}
            {feedback.kind === 'success' && (
              <Link href="/cart" className="font-semibold underline underline-offset-4">View cart</Link>
            )}
            {feedback.kind === 'login' && (
              <Link href="/login" className="font-semibold underline underline-offset-4">Log in</Link>
            )}
          </p>
        )}

        {/* Trust row (demo) */}
        <ul className="mt-6 grid grid-cols-1 gap-2 border-t border-slate-800 pt-5 text-xs text-slate-400 sm:grid-cols-3">
          <li className="flex items-center gap-2"><FiTruck className="text-indigo-400" /> Free shipping over $50</li>
          <li className="flex items-center gap-2"><FiRefreshCw className="text-indigo-400" /> 30-day returns</li>
          <li className="flex items-center gap-2"><FiShield className="text-indigo-400" /> Secure checkout</li>
        </ul>

        {/* Specs */}
        {specTable.length > 0 && (
          <div className="mt-8">
            <h2 className="mb-3 text-lg font-bold text-slate-100">Specifications</h2>
            <ul className="overflow-hidden rounded-xl border border-slate-800">
              {specTable.map((spec, i) => (
                <li key={spec.id} className={`flex items-start justify-between gap-4 px-4 py-2.5 text-sm ${i % 2 ? 'bg-slate-900/40' : 'bg-slate-900/20'}`}>
                  <span className="font-semibold text-slate-300">{spec.spec_name}</span>
                  <span className="text-right text-slate-400">{spec.spec_value}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
