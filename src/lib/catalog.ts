// src/lib/catalog.ts
//
// Single source of truth for the storefront's categories, the price model and
// the shape of a product card. Imported by the navbar, home, category, search
// and product pages so they can never drift apart.

export type Category = {
  slug: string; // URL segment, e.g. "home-kitchen"
  name: string; // EXACT category_name in the database
  label: string; // what the UI shows
  blurb: string; // one line for the category tile
  banner: string; // /banners/*.webp
};

// Order here is the order shown in the nav and on the home page.
export const CATEGORIES: Category[] = [
  { slug: 'electronics', name: 'Electronics', label: 'Electronics', blurb: 'Phones, laptops, audio & more', banner: '/banners/cat-electronics.webp' },
  { slug: 'fashion', name: 'Fashion', label: 'Fashion', blurb: 'Clothing for every season', banner: '/banners/cat-fashion.webp' },
  { slug: 'shoes', name: 'Shoes', label: 'Shoes', blurb: 'Sneakers, heels & cleats', banner: '/banners/cat-shoes.webp' },
  { slug: 'accessories', name: 'Accessories', label: 'Accessories', blurb: 'Bags, watches & jewellery', banner: '/banners/cat-accessories.webp' },
  { slug: 'beauty', name: 'Beauty', label: 'Beauty', blurb: 'Makeup, skincare & fragrance', banner: '/banners/cat-beauty.webp' },
  { slug: 'home-kitchen', name: 'Home & Kitchen', label: 'Home & Kitchen', blurb: 'Cookware, furniture & decor', banner: '/banners/cat-home-kitchen.webp' },
  { slug: 'sports-outdoors', name: 'Sports & Outdoors', label: 'Sports & Outdoors', blurb: 'Gear for play & training', banner: '/banners/cat-sports.webp' },
  { slug: 'books', name: 'Books', label: 'Books', blurb: 'Fiction, tech & non-fiction', banner: '/banners/cat-books.webp' },
];

export const categoryBySlug = (slug: string) =>
  CATEGORIES.find((c) => c.slug === decodeURIComponent(slug).toLowerCase());

// Map an exact DB category_name back to its slug (for links from a product row).
export const slugForName = (name: string) =>
  CATEGORIES.find((c) => c.name === name)?.slug ?? encodeURIComponent(name.toLowerCase());

// ---------------------------------------------------------------------------
// Price model: a variant's `price` is the FINAL selling price. A non-zero
// discount_percent is shown as a struck-through "was" price, derived so that
// (was − discount%) === the selling price. The discount is never subtracted
// from `price` again (the old product page did, and charged a different amount
// at checkout).
// ---------------------------------------------------------------------------
export function priceInfo(price: number | null, discountPercent: number | null | undefined) {
  const d = Number(discountPercent) || 0;
  if (price == null) return { price: null as number | null, was: null as number | null, discount: 0 };
  const was = d > 0 && d < 100 ? price / (1 - d / 100) : null;
  return { price, was, discount: d };
}

export const formatPrice = (n: number) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

// ---------------------------------------------------------------------------
// Card shaping — turn a product row (with its variants) into the exact props a
// ProductCard needs. Accepts rows selected as:
//   id, name, image_url, stock, bestseller, rating, review_count,
//   discount_percent, product_variants(id, price)
// ---------------------------------------------------------------------------
export type CardProduct = {
  id: number | string;
  name: string;
  image_url: string | null;
  stock: number;
  bestseller: boolean;
  rating: number | null;
  review_count: number | null;
  price: number | null;
  was: number | null;
  discount: number;
  fromPrice: boolean;
  defaultVariantId: number | null;
  variantCount: number;
};

type VariantLite = { id?: number; price: number | string };
type ProductRow = {
  id: number | string;
  name: string;
  image_url: string | null;
  stock: number;
  bestseller?: boolean | null;
  rating?: number | null;
  review_count?: number | null;
  discount_percent?: number | null;
  product_variants?: VariantLite[] | null;
};

export function toCardProduct(row: ProductRow): CardProduct {
  const variants = (row.product_variants ?? []).map((v) => ({ id: v.id, price: Number(v.price) }))
    .filter((v) => !Number.isNaN(v.price));
  const prices = variants.map((v) => v.price);
  const min = prices.length ? Math.min(...prices) : null;
  const cheapest = variants.find((v) => v.price === min);
  const { price, was, discount } = priceInfo(min, row.discount_percent);
  return {
    id: row.id,
    name: row.name,
    image_url: row.image_url,
    stock: row.stock,
    bestseller: !!row.bestseller,
    rating: row.rating ?? null,
    review_count: row.review_count ?? null,
    price,
    was,
    discount,
    fromPrice: new Set(prices).size > 1,
    defaultVariantId: cheapest?.id ?? null,
    variantCount: variants.length, // quick-add only when there is exactly one
  };
}

// The explicit column list for card queries (never '*': products carries two
// embedding vectors that must not be shipped to the browser — see AGENTS.md).
export const CARD_SELECT =
  'id, name, image_url, stock, bestseller, rating, review_count, discount_percent, product_variants(id, price)';
