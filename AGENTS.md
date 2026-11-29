# AGENTS.md — AdviShopping handoff & project context

Read this first. It is written so a coding agent (or a person) can pick the project up cold and continue
without re-asking the owner for context. Last updated: **2026-11-29**.

For the public-facing description see [README.md](README.md). This file is the *working* knowledge:
how it fits together, what must not be broken, what is unfinished, and how the owner likes to work.

---

## 1. What this project is

**AdviShopping** — an AI-heavy e-commerce demo, built as a **portfolio piece to be shared on LinkedIn**.
Its purpose is to demonstrate applied AI engineering, not to be a production store. Three capabilities:

1. **Hybrid search** — 6-stage retrieval pipeline (keyword + semantic → RRF fusion → cross-encoder rerank → LLM summary) with metadata filters and an evaluation harness.
2. **Shopping agent** — chat widget where an LLM performs real actions via tool calling (search, add to cart, wishlist, save for later, view cart/saved), guarded by a code-level grounding check. Voice in/out.
3. **Visual search** — CLIP image embeddings, upload a photo → similar products.
4. **Document AI** (`/extract`) — extract structured data from **invoices, receipts and product datasheets** (PDF text layer or photo) with a vision-capable model, schema validation, arithmetic cross-checks and a confidence score. Built to satisfy the portfolio requirement "voice <800 ms OR extracts data from 3 document types"; the voice path does **not** meet <800 ms (see §7), so this is the claimed route.

Quality bar: it should look professional on a phone and a laptop, work for a stranger clicking a link, and be
honest about its limits (the README has a "Known limitations" section — keep it truthful).

---

## 2. Current status (snapshot)

- Branch `main`, remote `https://github.com/Varshini0511/AdviShopping1.git`. Live site: https://advishopping1.onrender.com (Render free tier, auto-deploys from `main`).
- **Latest work (2026-11-28/29): Catalog + UI + two AI concepts.** Catalog grown to **164 products / 8 categories** with real images and a fixed price model (see §8); storefront UI rebuilt production-grade (`src/lib/catalog.ts` single source of truth, new `ProductCard`/`Navbar`/home/category/`ProductDetails`). Plus two portfolio concepts: **(1) LLM-as-a-judge** — `scripts/evaluate-generation.mjs` / `npm run evaluate:generation` grades the stage-6 summary on faithfulness/relevance/helpfulness with a second Groq call (temp 0, rationale-before-score, `JUDGE_MODEL` overridable for self-preference bias); complements the retrieval-only `npm run evaluate`. **(2) Agent streaming (SSE)** — `src/app/api/chat/route.ts` now returns `text/event-stream`: a `step` event per agent pass then a terminal `done` (reply+trace) or `error`; `ChatWidget` renders steps live. Streams PROGRESS only — the final reply is still grounding-checked server-side, so the guardrail is intact; preflight errors still return real HTTP status + JSON. Also fixed a Supabase auth rate-limit burn: Navbar + CartContext use `getSession()` (local) instead of `getUser()` (network) on mount. All committed + pushed to `main`; tsc/lint/`next build` pass.
- **Earlier work (2026-10-23): Document AI** — `/extract` + `POST /api/extract` extract invoices, receipts and product datasheets (PDF text layer or photo). 72 unit tests pass; **13/13 documents extracted correctly** on the generated eval set (incl. 3 degraded phone photos), the trap invoice with a wrong printed total was flagged for review, 0/12 false alarms; ~0.8 s/doc. Details: README "Document extraction" and §9 "Document extraction invariants". Verified inside the PRODUCTION build (unpdf bundles fine).
- **Security hygiene (2026-10-24):** `next` upgraded to 15.5.28; `npm audit --omit=dev` = 0 critical; both upload routes verify file type from **bytes** via `src/lib/file-sniff.ts` (an SVG/HEIF labelled image/png is rejected).
- **Production-readiness pass (2026-10-24):** added `remove_from_cart`; cart badge refreshes after the agent changes the cart (`CartContext.refreshCart`); wishlist re-save no longer needs an UPDATE policy (`ignoreDuplicates`); `/api/health`; forgot-password flow (`/login?mode=reset` → `/reset-password`); `/privacy`; `.env.example`; visual-search "disabled" banner; lint is at 0 warnings. **Supabase Redirect URLs must now include `<site>/reset-password`** (in addition to `<site>/callback`).
- **CI:** `.github/workflows/ci.yml` runs `tsc`, `lint`, `npm test` on push/PR. **Keep-alive:** `.github/workflows/keepalive.yml` pings the live site daily and FAILS (GitHub emails the owner) if the catalog does not render.
- **Supabase project:** was found DOWN on 2026-10-23 (`swcixbjrvjszbmpwiwwv.supabase.co` NXDOMAIN, the signature of a paused free-tier project; empty live catalog). It was **restored by 2026-10-24** (hostname resolves, live home page renders the catalog). It WILL pause again after ~1 week idle unless the keep-alive workflow keeps running — check the Actions tab. Check with `nslookup <host> 8.8.8.8`.
- **Not live yet:** the **Try the demo** button — `NEXT_PUBLIC_DEMO_EMAIL/PASSWORD` are not set on Render (build-time vars: set, then clear-cache redeploy). The demo user also still has to be created.
- **Done & working:** hybrid search, filters, agent (+voice, ReAct trace, `get_product_details`), visual search, **document extraction**, search evaluation, sign-up / sign-in / demo login, mobile + laptop layouts, OG share card, error/404 pages, rate limiting, upload validation, security headers, unit tests + CI.
- **Local servers:** check ports 3000/3100/3200 before starting another (`Get-NetTCPConnection -LocalPort <p> -State Listen`); see §4 to stop one.

### Outstanding (owner/ops items)

| Item | Detail |
|---|---|
| Confirm keep-alive is running | `keepalive.yml` has a daily schedule; confirm a run appears in the repo's Actions tab (or trigger it once with *Run workflow*). Without it the Supabase free tier pauses again. |
| Create the demo user | `node scripts/create-demo-user.mjs` (needs `NEXT_PUBLIC_DEMO_EMAIL/PASSWORD` in `.env.local`). Not yet run. Demo email is `demo@advishopping.app`; password is in `.env.local` only. |
| Rebuild after env change | `NEXT_PUBLIC_*` values are baked at build time. |
| Render env vars | Add `NEXT_PUBLIC_DEMO_EMAIL`, `NEXT_PUBLIC_DEMO_PASSWORD` (and `DISABLE_RERANKER=true` on the 512 MB tier), then **Manual Deploy → Clear build cache & deploy**. |
| Supabase URL config | Add site URL and `<site>/callback` under Authentication → URL Configuration. |
| Email confirmation | Currently **ON** in Supabase (`email_autoconfirm:false`). For a frictionless demo, turn off "Confirm email". |
| Rotate the Groq key | It was pasted into chat in plaintext. Rotate at console.groq.com, update `.env.local` and Render. |
| README live-demo URL + GIF | Placeholder line near the top; no screenshots/GIF yet. |
| LinkedIn | Run the URL through LinkedIn Post Inspector after deploy (it caches previews). |

---

## 3. Tech stack (verified versions)

- **Next.js ^15.5** (App Router) · **React 19.1** · **TypeScript ^5** · **Tailwind CSS v4** (`@import "tailwindcss"`, no `tailwind.config`)
- **Supabase**: Postgres + `pgvector` + Auth (email/password) + RLS. Client libs: `@supabase/supabase-js ^2.57`, `@supabase/auth-helpers-nextjs ^0.10` (cookie sessions, PKCE).
- **Transformers.js** (`@xenova/transformers ^2.17`, runs in the Node process, no API):
  - `Supabase/gte-small` — text embeddings, 384-dim
  - `Xenova/ms-marco-MiniLM-L-6-v2` — cross-encoder reranker
  - `Xenova/clip-vit-base-patch32` — image embeddings, 512-dim
- **zod 4** (schemas + normalisation), **unpdf** (PDF text layer), **vitest** (unit tests), **pdf-lib** (dev: generates sample PDFs).
- **Groq** (OpenAI-compatible API) for the LLM. `qwen/qwen3.8-27b` is **multimodal**: it reads images directly (verified), so there is no OCR step. Default model `qwen/qwen3.8-27b` (override `GROQ_MODEL`).
- Node 22, npm 10. Path alias `@/*` → `src/*`. Icons: `react-icons`.
- Windows 11 dev machine. Shell tools may be Git Bash or PowerShell — commands below are bash unless noted.

---

## 4. Commands

| Command | Notes |
|---|---|
| `npm run dev` | Dev server, Turbopack, port 3000 |
| `npm run build` | Production build. **Use `next build` (no `--turbopack`)** — Turbopack tolerated errors the real build rejects. Build queries Supabase (`generateStaticParams`), so `.env.local` must be valid. |
| `npx next start -p 3100` | Serve the production build on 3100. **On Windows use this, not `npm run start -- -p 3100`** — npm passes `3100` positionally (`next start 3100`), which Next reads as a project dir and errors. |
| `npx tsc --noEmit` | Typecheck (should be clean) |
| `npm run lint` | ESLint (one known pre-existing warning in `CartContext.tsx`) |
| `npm run embeddings` | Embed products missing a text embedding |
| `npm run image-embeddings` | CLIP-embed product images |
| `npm run evaluate` | P@k / R@k / NDCG@k over 4 retrieval methods |
| `npm run evaluate:generation` | LLM-as-a-judge: grades the stage-6 summary on faithfulness/relevance/helpfulness (needs `GROQ_API_KEY`; set `JUDGE_MODEL` for a stricter, bias-free read) |
| `npm test` | Vitest unit tests (extraction schemas/checks, rate limiter) |
| `npm run extract:samples` | Regenerate `eval/docs/*` (9 labelled docs + expected JSON) and `public/samples/*` |
| `BASE_URL=… npm run eval:extract` | Score `/api/extract` against ground truth (slow on purpose: ~40 s between docs for the free-tier token limits) |
| `node scripts/create-demo-user.mjs` | Create/reset the shared demo user |

Stop a server on a port (PowerShell):

```powershell
Get-NetTCPConnection -LocalPort 3100 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

Rebuilding while a server is running from the same `.next` can fail on Windows — stop it first.

---

## 5. Architecture map

```
src/
  app/
    layout.tsx                 metadata, security-relevant shell, footer, ChatWidget
    page.tsx                   home: hero, example-query chips, capability cards, catalog
    search/page.tsx            runs the pipeline server-side; renders results + stage panel
    product/[id]/page.tsx      detail page (generateStaticParams, notFound, generateMetadata)
    category/[categoryName]/   category listing
    visual-search/page.tsx     server wrapper: reads DISABLE_VISUAL_SEARCH per request → <VisualSearch disabled/> (components/VisualSearch.tsx)
    api/health/route.ts        uptime check; 503 when the DB is down; feature flags (booleans only)
    reset-password/page.tsx    landing page for the password-reset email (exchanges ?code=, then updateUser)
    privacy/page.tsx           plain-language privacy page (keep in sync with real data flows)
    extract/page.tsx           Document AI UI: samples, upload, fields, confidence, raw JSON
    cart/page.tsx              cart (client, from CartContext)
    (auth)/login/page.tsx      sign in / sign up / demo / resend confirmation
    (auth)/callback/route.ts   email-confirmation landing (code exchange + error routing)
    api/chat/route.ts          THE AGENT LOOP + guardrails (see §7)
    api/image-search/route.ts  CLIP similarity endpoint (validation + rate limit)
    api/extract/route.ts       document extraction endpoint (rate limit, 5 MB cap, magic-byte sniffing)
    api/revalidate/route.ts    webhook-protected cache revalidation (REVALIDATION_TOKEN)
    opengraph-image.tsx icon.tsx not-found.tsx error.tsx
  components/                  Navbar (mobile menu), ChatWidget (+voice), ProductCard, ProductDetails
  context/CartContext.tsx      client cart state; addToCart returns 'added'|'login_required'|'error'
  lib/
    search-pipeline.ts         the 6 stages + weights/constants
    embeddings.ts              gte-small query embeddings (lazy singleton)
    reranker.ts                cross-encoder (lazy singleton)
    llm.ts                     stage-6 JSON summary via Groq
    chat-tools.ts              TOOLS schemas + executeTool (ONLY place the agent writes the DB)
    image-embeddings.ts        CLIP
    doc-extract.ts             classify+extract in one call, schema validate, ONE repair retry, checks, confidence
    doc-schemas.ts             zod schemas per doc type (+ number/date/currency normalisation)
    doc-checks.ts              pure arithmetic cross-checks + scoreConfidence (unit-tested)
    pdf-text.ts                unpdf wrapper (10 pages / 12k chars max; scanned PDFs rejected)
    rate-limit.ts              in-memory per-IP limiter
  instrumentation.ts           preloads the text embedding model at server start
supabase/                      schema.sql → pipeline.sql → wishlist.sql → image-search.sql
scripts/                       embeddings, evaluate, seed/enrich catalog, create-demo-user
public/products/               local product images (.webp); public/placeholder.svg fallback
```

---

## 6. Search pipeline (`src/lib/search-pipeline.ts`)

| Stage | Detail |
|---|---|
| 1 keyword | RPC `keyword_search`: `websearch_to_tsquery` (terms are **ANDed**), `ts_rank_cd`, top 20 |
| 2 semantic | RPC `semantic_search`: cosine `<=>` on `embedding vector(384)`, top 20, **no threshold** (always returns N) |
| 3 merge | Map by product id; `kwRank`/`semRank`, `Infinity` = missed |
| 4 sort | Weighted RRF: `weight / (RRF_K + rank)`, `RRF_K=60`, both weights 1.0 |
| 5 rerank | Cross-encoder over top `SHORTLIST=10`; if best score `< RERANK_CONFIDENCE_FLOOR (-8)` keep fused order |
| 6 LLM | `converse()` → strict JSON `{summary, ranking[{id,why}]}`; falls back to keyword-overlap reasons |

- Filters (`category`, `in_stock`, `max_price`) are passed into **both** RPCs (applied before fusion).
- `DISABLE_RERANKER=true` skips stage 5 and never loads that model (saves ~80 MB).
- Descriptions must say what a product **does** ("for making phone calls"), not just specs — retrieval depends on it.
- Query and product embeddings must come from the **same** model; image vectors (512-d) are a separate space.

---

## 7. The agent (`src/app/api/chat/route.ts` + `src/lib/chat-tools.ts`)

Invariants — **do not break these**:

1. **The model never touches the DB.** It emits tool calls; `executeTool` runs them. `userId` comes from the session cookie, never from model output.
2. **Only the last 6 `user`/`assistant` messages** (600 chars each) are accepted; client-supplied `system`/`tool` roles are dropped.
3. **Step 0 uses `tool_choice: 'required'`** (falls back to `'auto'` if the provider 400s). Without it the model answers from memory and invents products.
4. **`max_tokens = 400`, `MAX_STEPS = 6`.** A "best X and add it" request needs 4 passes (search → `get_product_details` ×3 → add → explain, ≈6k tokens of the 8k/min budget).
4b. **ReAct trace + SSE streaming:** the route responds with an **`text/event-stream`** (not one JSON blob). Per agent pass it emits a `step` event `{thought?, action, observation}`; it ends with a terminal **`done`** event `{ reply, steps }` or an **`error`** event. `ChatWidget` reads the stream (`res.body.getReader()`), shows steps live, and renders the final trace as a `<details>` "How I got this". **Streams PROGRESS only, never raw tokens** — the final reply is still assembled and run through `isGrounded()` / short-circuits **server-side before the `done` event**, so streaming does NOT bypass the guardrail. **Preflight errors stay real HTTP:** rate limit (429), bad JSON body (400), missing `GROQ_API_KEY` (503), empty history (400) are returned as `NextResponse.json` with the real status *before* the stream opens. Thoughts are optional and dropped if `isGrounded()` fails. `COMPOUND_INTENT` includes `best|cheapest|compare|recommend|better` so those requests are explained by the model instead of short-circuited.
4c. **Eight tools** now (adds `remove_from_cart`; `view_cart` returns `product_id` so the agent can act on what it sees): `search_products`, `get_product_details` (specs/rating/price range; its prices feed the guardrail), `add_to_cart`, `add_to_wishlist`, `save_for_later`, `view_cart`, `view_saved`.
5. **Grounding guardrail** `isGrounded()`: every `$` amount in a model-written reply must match a price returned by a tool this turn (search results **and** cart unit/line/total prices). Handles `$1,199`. Failure → deterministic fallback; "not in the catalog" wording only if a search actually ran.
6. **Short-circuits (no extra model pass):**
   - Write tools (`add_to_cart`, `add_to_wishlist`, `save_for_later`) → reply built by `describeWrites()` from the tool result, unless `COMPOUND_INTENT` matches the user text.
   - Read tools (`view_cart`, `view_saved`) → `describeReads()`, unless `WRITE_VERB` matches.
   - Mixed/compound requests still go through the model.
7. **Per-IP rate limit** 12 req/min (before any model call). Groq 429s: wait out `retry-after` if ≤ 10 s, else a friendly message.
8. No payments exist: "buy" = add to cart + tell the user to review at checkout. Never claim a purchase.
9. Every step logs: `[chat] step N: tool_calls=… tokens(in/out)=a/b`. Keep it — it is the debugging tool.

Token economics: Groq free tier ≈ **8,000 tokens/min** for the default model. One "add X to cart" ≈ 1.9–2.5k tokens
(system prompt + 6 tool schemas re-sent each pass). Keep the prompt and schemas short. Models available on the
key at last check: `qwen/qwen3.8-27b` (works with tools), `openai/gpt-oss-120b`/`20b` (did **not** emit tool calls
in an earlier test, retest with `tool_choice: required` if switching). Groq retires models without notice
(`llama-3.3-70b-versatile` 404'd) — configure via `GROQ_MODEL`.

Client side (`ChatWidget.tsx`): `send(override?, viaVoice=false)`; replies are spoken only when the message was
spoken. Transcript lives in a ref because `SpeechRecognition.onend` fires outside React's render cycle.

---

## 8. Data model, auth, security

**Tables:** `category`, `products` (`fts tsvector` generated, `embedding vector(384)`, `image_embedding vector(512)`),
`product_variants`, `product_spec`, `cart_items`, `saved_items` (`kind` = `wishlist`|`saved_for_later`).
**SQL order:** `schema.sql` → `pipeline.sql` → `wishlist.sql` → `image-search.sql`. Catalog = **164 products, 8 categories** (Electronics, Fashion, Shoes, Accessories, Beauty, Home & Kitchen, Sports & Outdoors, Books). Built by `scripts/catalog-data.mjs` (data) → `scripts/fetch-catalog-images.mjs` → `scripts/seed-catalog.mjs` (idempotent), then `npm run embeddings` + `npm run image-embeddings`. The old **"Dress" category was renamed "Fashion"**. Price model: `product_variants.price` is the **final** selling price everywhere (card/page/cart/agent agree); `discount_percent` only drives a struck-through "was" price computed in `src/lib/catalog.ts` `priceInfo()`.

**Users** live in Supabase's built-in `auth.users` (Authentication → Users, or Table Editor with schema `auth`).
There is **no** `public.users`/`profiles` table. `cart_items.user_id` and `saved_items.user_id` reference
`auth.users(id) on delete cascade`. Passwords are bcrypt hashes in `auth.users`; the app never sees them.

**RLS:** on for all 6 tables. Catalog = public read. `cart_items` has select/insert/update/delete own-row policies;
`saved_items` has select/insert/delete (**no UPDATE policy** — see TODO).

**Auth flow:** `signUp` with `emailRedirectTo = <origin>/callback`. With email confirmation ON, users must click
the link; links are single-use, ~1 h, and a resend invalidates older links (this caused a real "Email not
confirmed" confusion). `/callback` routes: `?error…` → `/login?authError=…`; code exchange failure →
`/login?confirmed=1` (email confirmed but this browser lacks the PKCE verifier); success → `/`.
Login page offers **Resend confirmation email**. Demo button appears only when both `NEXT_PUBLIC_DEMO_*` are set
at build time; demo sign-in clears that user's cart/wishlist.

**Security measures in place:** RLS; service key server/scripts only; per-IP rate limits (chat 12/min,
image-search 10/min, in-memory); image upload limited to jpg/png/webp ≤ 5 MB with a `Content-Length` pre-check;
security headers + CSP in `next.config.ts` (`'unsafe-inline'` still allowed for scripts/styles; `DISABLE_CSP=true`
at **build** time omits CSP for diagnosis); no `dangerouslySetInnerHTML`; parameterized queries only.

---

## 9. Landmines & conventions

- **Never `select('*')` on `products` for pages that render client components.** The row contains two embedding
  vectors (~6 KB each); `*` shipped ~400 KB of vectors per page and triggered React streaming-segment errors
  (`$RS … parentNode`). Use explicit columns (see `src/app/page.tsx`).
- **Next 15:** `params` / `searchParams` are **Promises** — `await` them.
- **`useSearchParams()` needs a `<Suspense>` boundary** or the production build fails (login page does this).
- **Do not export extra names from `route.ts` files** (Next rejects non-route exports); helpers stay module-private.
- **`NEXT_PUBLIC_*` are build-time.** Changing demo/site vars requires a rebuild/redeploy.
- **Hooks before early returns** (`ProductDetails`): keep all hooks above the "product not found" return.
- **Images:** `images.unoptimized: true` on purpose (avoids `sharp`/libvips GLib warnings and RAM on a 512 MB host). Use `next/image` with `fill` + a sized relative parent.
- **Memory-constrained hosts:** models load lazily; `DISABLE_RERANKER` / `DISABLE_VISUAL_SEARCH` prevent loading.
- **Windows:** CRLF warnings on `git add` are noise. Don't rely on `sleep` loops in PowerShell tool calls.
- **When changing the CSP**, load the pages in a browser and check for violations; `connect-src` must include the Supabase host (`https://` + `wss://`).
- **Don't leak secrets:** never print `.env.local` values; `.env*` is git-ignored (verified none in history).

Code style: match surrounding code; comments explain *why* (non-obvious constraints, tradeoffs), not what.
Tailwind v4 utility classes; dark theme (slate/indigo). Keep copy honest — no inflated claims.

---

### Document extraction invariants (`/api/extract`)

1. **Model output is a proposal.** It must pass the per-type zod schema; the schemas also normalise (`"$1,234.50"`, European `"1.234,50"`, `"March 5, 2025"`, `€` → `EUR`). Don't loosen them to make a case pass.
2. **One repair retry only** (the exact validation errors are fed back); then fail cleanly. No loops.
3. **Cross-checks (`doc-checks.ts`) measure internal consistency, not correctness** — line items vs subtotal, subtotal + tax vs total, qty × unit vs amount. `needsReview` = any `error` check or confidence < 0.7. Keep that wording honest in UI/docs.
4. **Never invent values:** absent fields must come back `null` (verified: a datasheet with no price returns `price: null`).
5. **Untrusted input:** file type is decided by **magic bytes** (`sniff()`), not the client MIME; size ≤ 5 MB checked from `Content-Length` first; files are never stored; the prompt tells the model to ignore instructions inside the document; the model has no tools on this path.
6. **Free-tier limits:** ~1,000 *output* tokens/min and 8,000 total/min on Groq → ~1–2 docs/min. `MAX_OUTPUT_TOKENS = 900`; the eval script spaces documents ~40 s apart.
7. **Eval data is generated** (`scripts/make-sample-docs.mjs`) and deliberately varied (US/EU number formats, $ € £, different date styles, no-tax receipt, no-price datasheet). Regenerate with `npm run extract:samples`; never hand-edit expected JSON to flatter results.
8. **Provider outages are not extraction failures.** `callModel` retries 5xx responses (e.g. Groq 503 *over capacity*) with backoff (1 s, 2.5 s); if it still fails it throws `UpstreamUnavailableError` and the route answers HTTP 503 *"AI model is temporarily unavailable"*. These retries are NOT repair attempts (`attempts` stays 1). Unit-tested in `doc-extract.test.ts`; `eval-extraction.mjs` also waits and retries on 429/503 so an outage is never scored as a wrong answer.

### Dependency overrides (do not remove casually)

`package.json` has `"overrides": { "sharp": "0.35.5", "protobufjs": "^7.6.6" }`. `@xenova/transformers@2.17.2` pins `sharp@0.32` (libvips CVEs; it decodes **user-uploaded images** in visual search) and `onnx-proto → protobufjs@6` (critical advisories). The overrides fixed both and were verified end to end (hybrid search, CLIP visual search, chat, extraction). A scoped override (`"@xenova/transformers": {"sharp": …}`) did NOT take effect; the flat form does. After any dependency change run `npm audit --omit=dev` (expect 0 critical) and re-test `/api/image-search`. Remaining advisory: a `postcss` copy pinned inside Next (build-time only). Long-term: migrate to `@huggingface/transformers` v3.

## 10. Known issues / TODO (prioritized)

1. Set the demo env vars on Render and create the demo user (see Outstanding table above).
2. **Visual search is switched OFF on the live deployment** (`DISABLE_VISUAL_SEARCH=true` on Render because the CLIP model needs ~150 MB). `/visual-search` and the home card now say so up front. Remove the flag only if the instance has the RAM (check `/api/health`), then re-test `/api/image-search`.
3. **Add a free uptime monitor** (UptimeRobot, 5 min) on `/api/health`: it keeps the free host awake (a cold first visit measured ~47 s) and alerts on a DB outage (503). Not done yet — needs the owner's account.
4. **Test coverage is partial.** Vitest covers `doc-schemas`, `doc-checks`, `doc-extract` (model mocked), `file-sniff`, `chat-tools` (agent DB writes via a fake client), `/api/health`, `rate-limit` (72 tests across 7 files); CI (`.github/workflows/ci.yml`) runs `tsc`, `lint`, `npm test` (not `next build` — it needs Supabase credentials). Still untested: RRF fusion (inside `search-pipeline.ts`) and `isGrounded` / `describeWrites` / `describeReads` (inside `api/chat/route.ts`, which can only export route handlers — move them to `src/lib/` first). No e2e tests.
5. **No CAPTCHA on open sign-up** and no self-service account deletion (privacy page tells people to open a GitHub issue).
6. **No orders/checkout** (cart can't become an order); button explains payments aren't implemented.
7. **Rate limiter is per-instance memory** — use Redis/Upstash for multi-instance. IP comes from proxy headers (spoofable).
8. **CSP `'unsafe-inline'`** — move to nonces via middleware.
9. Housekeeping: the "Dynamic server usage" log during `next build` for `/` is benign noise; the headphones product photo shows earbuds; no `LICENSE` (owner must choose the holder).
10. Catalog is 164 products — larger than before, but still small and clean, so hybrid/rerank gains over plain semantic search stay modest — documented honestly in the README's evaluation section.

---

## 11. Verifying changes (quick checklist)

1. `npx tsc --noEmit` and `npm run build` pass.
2. `/search?q=device to call someone` → phones; pipeline panel shows stage 1 = 0 hits, stage 2 = phones.
3. Chat (logged in): "add speaker to cart" → `Added Portable Bluetooth Speaker ($59.99) to your cart.`; "what's in my cart" → list + total; log shows tokens per step.
4. Rate limit: 15 rapid `POST /api/chat` with `{}` → `400 ×12` then `429`.
5. Missing product (`/product/99999`): styled not-found page + `noindex`, but HTTP **200** (a soft 404 — streaming from `loading.tsx` sends the status before `notFound()` runs). Unknown routes return a real 404.
5b. Upload: text file to `/api/image-search` → 415; >5 MB → 413.
6. Headers: `curl -sI /` shows CSP, `X-Frame-Options`, etc. Home HTML < ~150 KB and contains **0** occurrences of `embedding`.
7. RLS: anon REST call to `/rest/v1/cart_items` returns `[]`.
8. Mobile: 375 px viewport, no horizontal overflow, hamburger works, chat fits.
9. Document AI: `npm test` (72 pass); with the app running, `BASE_URL=http://localhost:3100 npm run eval:extract` → 13/13 correct, `invoice-trap` flagged, 0 false alarms (needs `GROQ_API_KEY`; ~9 min because documents are spaced for the free-tier token limits). Quick manual check: open `/extract` and click **Invoice with an error** — expect the amber *Needs human review* banner.

---

## 12. Working with the owner

- They are **learning the AI concepts** behind this project and often ask "explain how it works / the code flow".
  Explain in plain language first, then show the code; use concrete examples from this repo (e.g. `iPhone 15`
  vs `device to call someone`). Avoid heavy formulas unless asked; go deeper step by step when asked.
- They value **real verification**: run the thing, show output, don't just assert. Say plainly what was *not*
  tested (e.g. the logged-in flow needs a real session).
- **Ask before committing, pushing or deploying.** Commit only when asked; split commits by concern with
  descriptive messages.
- **Do not create accounts, enter passwords, or handle credentials for them** — give exact steps instead.
  Never echo secrets.
- They are frustrated by long detours with no result (the debugger saga) — keep a visible, working state and
  report concisely what changed and what remains.
- Be honest about limitations; the README's tone is "state the gap plainly".
- Windows 11 machine; the desktop app's browser pane is available for visual checks (resize to 375 px for mobile).
