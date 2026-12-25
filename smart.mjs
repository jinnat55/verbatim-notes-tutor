// Optional "Smart match": on-device multilingual sentence embeddings (Transformers.js).
// Downloads the model once from a CDN and caches it in the browser. Lexical matching stays the default.
import { ask } from './core.mjs';
export const MODEL = 'Xenova/multilingual-e5-small';
export async function loadEmbedder(onProgress){
  const { pipeline } = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.0');
  const pipe = await pipeline('feature-extraction', MODEL, { dtype: 'q8', progress_callback: onProgress });
  return async (texts, kind) => {
    const out = [];
    for (let i = 0; i < texts.length; i += 8) {
      const t = await pipe(texts.slice(i, i + 8).map((x) => kind + ': ' + x), { pooling: 'mean', normalize: true });
      out.push(...t.tolist());
    }
    return out;
  };
}
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
export async function prepare(notes, embed){
  if (!notes.vecs) notes.vecs = await embed(notes.sents.map((s) => s.text), 'passage');
}
export async function semSim(notes, question, embed){
  await prepare(notes, embed);
  const [qv] = await embed([question], 'query');
  let best = -1, bj = 0;
  notes.vecs.forEach((v, j) => { const s = dot(qv, v); if (s > best) { best = s; bj = j; } });
  return { sim: best, j: bj };
}
// Lexical gate first; the embedding can rescue paraphrases ("gas" vs "oxygen") but only when some key term overlaps.
export function combine(notes, question, lex, sem, opts = {}){
  const S = opts.semThreshold ?? 0.85, minCov = opts.minCov ?? 0.2;
  if (lex.answerable) return { ...lex, via: 'words', sim: sem.sim };
  if (sem.sim >= S && lex.coverage >= minCov) return { answerable: true, coverage: lex.coverage, sim: sem.sim, via: 'ai', q: lex.q, matched: lex.matched, hits: [{ ...notes.sents[sem.j], j: sem.j }] };
  return { ...lex, via: 'refuse', sim: sem.sim };
}
export async function askSmart(notes, question, embed, opts = {}){
  const lex = ask(notes, question, opts); const sem = await semSim(notes, question, embed);
  return combine(notes, question, lex, sem, opts);
}
