// Verbatim core: offline lexical retrieval. No network, no generation.
const EN_STOP = new Set('a an the of and or to in on at for with by from is are was were be been being it its this that these those as but not no do does did how what why when where which who whom whose can could should would will shall may might must about into than then there their they them he she his her we you your our i me my also very so if take place two each other over give get tell mean called define definition explain describe say says'.split(' '));
const BN_STOP = new Set('এবং ও বা কি কী কে কেন কখন কোথায় কোন কোনটি কীভাবে কিভাবে এই সেই এটি ওটি এর তার তাদের আমাদের আমি তুমি সে তারা হয় হয়ে হল হলো হবে হচ্ছে ছিল আছে নয় না থেকে জন্য সাথে দ্বারা মধ্যে উপর পর যে যা যার যাকে তবে আর একটি একটা কিছু সব খুব বলে করে করা করে'.split(' '));
const BN_SUFFIX = ['গুলোর','গুলোকে','গুলো','গুলি','দেরকে','দের','কেই','েরা','ের','কে','তে','টির','টি','টা','রা','ে','র'].sort((a,b)=>b.length-a.length);
export function stem(w){
  if (/[\u0980-\u09FF]/.test(w)) {
    for (const s of BN_SUFFIX) if (w.length - s.length >= 2 && w.endsWith(s)) return w.slice(0, -s.length);
    return w;
  }
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 4 && w.endsWith('es')) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}
export function tokens(text){
  const m = (text || '').toLowerCase().normalize('NFC').match(/[\p{L}\p{N}\p{M}]+/gu) || [];
  return m.filter((w) => !EN_STOP.has(w) && !BN_STOP.has(w) && w.length > 1).map(stem);
}
export function splitSentences(text){
  return text.replace(/\r/g, '').split(/(?<=[.!?।])\s+|\n+/).map((s) => s.trim()).filter((s) => s.length > 3);
}
export function parseNotes(raw){
  const sections = []; let cur = { title: 'Notes', lines: [] };
  for (const line of raw.replace(/\r/g, '').split('\n')) {
    const h = line.match(/^#{1,3}\s+(.*)$/);
    if (h) { if (cur.lines.join('').trim()) sections.push(cur); cur = { title: h[1].trim(), lines: [] }; }
    else cur.lines.push(line);
  }
  if (cur.lines.join('').trim()) sections.push(cur);
  const sents = [];
  sections.forEach((s, si) => { s.sents = splitSentences(s.lines.join('\n')); s.sents.forEach((t, k) => sents.push({ text: t, sec: si, k, toks: tokens(t) })); });
  return { sections, sents, idf: buildIdf(sents) };
}
function buildIdf(sents){
  const df = new Map(); const N = Math.max(1, sents.length);
  for (const s of sents) for (const t of new Set(s.toks)) df.set(t, (df.get(t) || 0) + 1);
  const idf = new Map();
  for (const [t, d] of df) idf.set(t, Math.log(1 + (N - d + 0.5) / (d + 0.5)));
  idf.maxIdf = Math.log(1 + (N + 0.5) / 0.5);
  return idf;
}
const w = (idf, t) => (idf.has(t) ? idf.get(t) : idf.maxIdf);
// Coverage: how much of the query's meaning-bearing terms (idf weighted) a window of sentences contains.
export function ask(notes, question, opts = {}){
  const T = opts.threshold ?? 0.6, win = opts.window ?? 2;
  const q = [...new Set(tokens(question))];
  if (!q.length || !notes.sents.length) return { answerable: false, coverage: 0, hits: [], q };
  const total = q.reduce((a, t) => a + w(notes.idf, t), 0);
  let best = { cov: -1, idxs: [] };
  for (let i = 0; i < notes.sents.length; i++) {
    for (let L = 1; L <= win; L++) {
      const idxs = []; for (let j = i; j < i + L && j < notes.sents.length; j++) if (notes.sents[j].sec === notes.sents[i].sec) idxs.push(j);
      if (idxs.length < L) continue;
      const set = new Set(idxs.flatMap((j) => notes.sents[j].toks));
      let hit = 0, nHit = 0; for (const t of q) if (set.has(t) && notes.idf.has(t)) { hit += w(notes.idf, t); nHit++; }
      const cov = hit / total - 0.02 * (L - 1);
      if (cov > best.cov + 1e-9 && nHit > 0) best = { cov, idxs, nHit };
    }
  }
  const cov = Math.max(0, best.cov);
  const answerable = cov >= T && best.nHit >= Math.min(2, q.length);
  const matched = new Set(q.filter((t) => notes.idf.has(t)));
  return { answerable, coverage: cov, q, hits: answerable ? best.idxs.map((j) => ({ ...notes.sents[j], j })) : [], matched };
}
// Teach-back: which of the section's sentences did the student's own explanation cover?
export function teachBack(notes, secIdx, answer, opts = {}){
  const T = opts.threshold ?? 0.4;
  const mine = new Set(tokens(answer)); const out = [];
  for (const s of notes.sents.filter((x) => x.sec === secIdx)) {
    const need = [...new Set(s.toks)]; const tot = need.reduce((a, t) => a + w(notes.idf, t), 0) || 1;
    const got = need.filter((t) => mine.has(t)).reduce((a, t) => a + w(notes.idf, t), 0);
    out.push({ text: s.text, cover: got / tot, covered: got / tot >= T, missing: need.filter((t) => !mine.has(t)) });
  }
  const n = out.length, c = out.filter((x) => x.covered).length;
  return { items: out, covered: c, total: n, score: n ? c / n : 0 };
}
// Cloze cards: blank the highest-idf term in each sentence.
export function makeCards(notes){
  const cards = [];
  for (const s of notes.sents) {
    if (s.toks.length < 4) continue;
    const words = s.text.match(/[\p{L}\p{N}\p{M}]+/gu) || [];
    let best = null, bw = -1;
    for (const wd of words) { const st = tokens(wd)[0]; if (!st) continue; const sc = w(notes.idf, st); if (sc > bw) { bw = sc; best = wd; } }
    if (!best) continue;
    cards.push({ id: s.sec + ':' + s.k, sec: s.sec, answer: best, front: s.text.replace(best, '_____'), full: s.text });
  }
  return cards;
}
export function nextReview(state, grade){ // grade: 0 again, 1 good, 2 easy
  const box = grade === 0 ? 0 : Math.min(5, (state?.box ?? 0) + (grade === 2 ? 2 : 1));
  const days = [0, 1, 2, 4, 8, 16][box];
  return { box, due: Date.now() + days * 86400000 };
}
