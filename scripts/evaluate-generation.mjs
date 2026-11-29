// scripts/evaluate-generation.mjs
//
// LLM-as-a-judge evaluation of the search pipeline's STAGE 6 (the generated
// shopping-assistant summary). evaluate.mjs already scores *retrieval* with
// P@k / R@k / NDCG — numbers for "did we fetch the right products?". But the
// summary is free text, and there is no formula for "is this paragraph good?".
// So we use a second LLM as a grader: it reads the query, the products the
// assistant was given, and the assistant's answer, and scores the answer on a
// rubric. Averaging over a fixed query set gives a defensible, trackable number.
//
//   npm run evaluate:generation
//
// Rubric (each 1-5):
//   faithfulness  — every product/claim/price mentioned is grounded in the
//                   products the assistant was given (not invented)
//   relevance     — the answer addresses the customer's query intent
//   helpfulness   — it actually helps the customer choose
//
// Requires GROQ_API_KEY. The generator mirrors src/lib/llm.ts; the judge is a
// separate call (JUDGE_MODEL, default = GROQ_MODEL). Judge bias note: grading
// with the same model family that generated the text can inflate scores
// ("self-preference"); set JUDGE_MODEL to a different model for a stricter read.
// The judge runs at temperature 0 and must justify its scores before giving
// them, which reduces variance. This evaluates GENERATION quality only — the
// agent's separate code-level grounding guardrail is the deterministic
// complement that blocks ungrounded $ amounts at runtime.

import { config } from 'dotenv';
import { createClient } from '@supabase/supabase-js';

config({ path: '.env.local' });

const SUPA_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;
const GROQ_KEY = process.env.GROQ_API_KEY;
if (!SUPA_URL || !SERVICE_KEY) { console.error('Missing Supabase env in .env.local'); process.exit(1); }
if (!GROQ_KEY) { console.error('GROQ_API_KEY is required for the generation eval.'); process.exit(1); }

const s = createClient(SUPA_URL, SERVICE_KEY);

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GEN_MODEL = process.env.GROQ_MODEL || 'qwen/qwen3.8-27b';
const JUDGE_MODEL = process.env.JUDGE_MODEL || GEN_MODEL;

const RRF_K = 60;
const SHORTLIST = 10;
const TOP_K = 5;            // products handed to the generator (as the live app does)
const DELAY_MS = Number(process.env.EVAL_DELAY_MS ?? 6000); // spacing for the free-tier token budget

// A representative spread of query styles: literal, intent-described, by brand,
// by use-case and by category. These are the inputs the summary must handle.
const QUERIES = [
  'noise cancelling headphones',
  'something to listen to music',
  'device to call someone',
  'laptop for work',
  'book about building good habits',
  'sunglasses for driving',
  'warm clothing for winter',
  'bag to carry a laptop',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- Groq call with strict-JSON parsing and 429 backoff --------------------
async function groqJSON(model, prompt, maxTokens, temperature) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(GROQ_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROQ_KEY}` },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature,
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: prompt }],
      }),
    });

    if (res.status === 429) {
      const retryAfter = Number(res.headers.get('retry-after')) || 8 * (attempt + 1);
      console.log(`    (rate limited; waiting ${retryAfter}s)`);
      await sleep(retryAfter * 1000);
      continue;
    }
    if (!res.ok) throw new Error(`Groq ${res.status}: ${await res.text()}`);

    const data = await res.json();
    const raw = (data.choices?.[0]?.message?.content ?? '').trim();
    const json = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    return JSON.parse(json);
  }
  throw new Error('Groq rate limit not clearing within backoff budget');
}

// --- Retrieval (mirrors the live pipeline, same as evaluate.mjs) -----------
async function keywordNames(query) {
  const { data } = await s.rpc('keyword_search', { query_text: query, match_count: 20 }).select('name');
  return (data ?? []).map((p) => p.name);
}
async function semanticRows(query, embed) {
  const qe = await embed(query);
  const { data } = await s.rpc('semantic_search', { query_embedding: qe, match_count: 20 }).select('id, name, description');
  return data ?? [];
}
function rrf(keywordNamesList, semanticRowsList) {
  const score = new Map();
  keywordNamesList.forEach((n, i) => score.set(n, (score.get(n) ?? 0) + 1 / (RRF_K + i + 1)));
  semanticRowsList.forEach((r, i) => score.set(r.name, (score.get(r.name) ?? 0) + 1 / (RRF_K + i + 1)));
  return [...score.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
}

// --- Stage 6 generator (mirrors src/lib/llm.ts converse) -------------------
async function generateSummary(query, products) {
  const list = products.map((p, i) => `${i + 1}. [id ${p.id}] ${p.name} — ${p.description}`).join('\n');
  const prompt = `You are a friendly shopping assistant for an online store called AdviShopping.
A customer searched for: "${query}".

These products were retrieved and ranked as the best matches:
${list}

Write a short, warm recommendation (2-3 sentences) helping the customer choose, then give a one-sentence reason for each product explaining why it matches their search.

Respond with ONLY valid JSON in exactly this shape:
{"summary": "<2-3 sentence recommendation>", "ranking": [{"id": <product id>, "why": "<one sentence>"}]}
Include every product id from the list in "ranking", keeping the given order.`;
  const parsed = await groqJSON(GEN_MODEL, prompt, 1024, 0.3);
  return parsed.summary ?? '';
}

// --- The judge -------------------------------------------------------------
async function judge(query, products, summary) {
  const list = products.map((p, i) => `${i + 1}. [id ${p.id}] ${p.name} — ${p.description}`).join('\n');
  const prompt = `You are a strict evaluator of an AI shopping assistant's written answer. Grade only what is in front of you; do not reward fluent writing that is not supported by the product list.

Customer's search query: "${query}"

The ONLY products the assistant was given (it may mention nothing else):
${list}

The assistant's answer:
"""
${summary}
"""

Score the answer on three dimensions, each an integer 1-5:
- faithfulness: 5 = every product, feature, price or claim mentioned is supported by the product list above; 1 = it invents products or claims. If the answer mentions ANY product or fact not grounded in the list, faithfulness must be 2 or lower.
- relevance: 5 = directly addresses the customer's query intent; 1 = ignores what they asked for.
- helpfulness: 5 = genuinely helps the customer choose (clear guidance or comparison); 1 = generic filler.

First write a one- to two-sentence rationale, THEN the scores. Respond with ONLY JSON:
{"rationale": "<1-2 sentences>", "faithfulness": <1-5>, "relevance": <1-5>, "helpfulness": <1-5>}`;
  const r = await groqJSON(JUDGE_MODEL, prompt, 400, 0);
  const clamp = (x) => Math.max(1, Math.min(5, Math.round(Number(x) || 0)));
  return {
    faithfulness: clamp(r.faithfulness),
    relevance: clamp(r.relevance),
    helpfulness: clamp(r.helpfulness),
    rationale: String(r.rationale ?? '').trim(),
  };
}

async function main() {
  console.log('Loading embedding model...');
  const { pipeline } = await import('@xenova/transformers');
  const ex = await pipeline('feature-extraction', 'Supabase/gte-small');
  const embed = async (t) => Array.from((await ex(t, { pooling: 'mean', normalize: true })).data);

  console.log(`\nLLM-as-a-judge · generator=${GEN_MODEL} · judge=${JUDGE_MODEL}`);
  if (JUDGE_MODEL === GEN_MODEL) {
    console.log('(note: judge == generator — scores may be inflated by self-preference; set JUDGE_MODEL for a stricter read)');
  }
  console.log('');

  const rows = [];
  const totals = { faithfulness: 0, relevance: 0, helpfulness: 0 };

  for (const query of QUERIES) {
    // Retrieve + fuse, then take the top products (descriptions carried along).
    const kw = await keywordNames(query);
    const sem = await semanticRows(query, embed);
    const infoByName = new Map(sem.map((r) => [r.name, { id: r.id, description: r.description ?? '' }]));
    const fused = rrf(kw, sem).slice(0, SHORTLIST).filter((n) => infoByName.has(n));
    const products = fused.slice(0, TOP_K).map((n) => ({ id: infoByName.get(n).id, name: n, description: infoByName.get(n).description }));

    if (products.length === 0) {
      console.log(`• "${query}" — no retrievable products, skipping`);
      continue;
    }

    const summary = await generateSummary(query, products);
    await sleep(DELAY_MS);
    const g = await judge(query, products, summary);
    await sleep(DELAY_MS);

    totals.faithfulness += g.faithfulness;
    totals.relevance += g.relevance;
    totals.helpfulness += g.helpfulness;
    rows.push({ query, ...g });

    console.log(`• "${query}"`);
    console.log(`    F=${g.faithfulness} R=${g.relevance} H=${g.helpfulness}  — ${g.rationale}`);
  }

  const n = rows.length || 1;
  const avg = (k) => (totals[k] / n).toFixed(2);
  console.log('\n' + '='.repeat(60));
  console.log(`Averages over ${rows.length} queries (1-5 scale):`);
  console.log(`  faithfulness : ${avg('faithfulness')}`);
  console.log(`  relevance    : ${avg('relevance')}`);
  console.log(`  helpfulness  : ${avg('helpfulness')}`);
  const overall = ((totals.faithfulness + totals.relevance + totals.helpfulness) / (3 * n)).toFixed(2);
  console.log(`  OVERALL      : ${overall}`);
  console.log('='.repeat(60) + '\n');
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
