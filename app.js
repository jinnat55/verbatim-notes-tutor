import { parseNotes, ask, teachBack, makeCards, nextReview } from './core.mjs';
const $ = (s) => document.querySelector(s);
const T = 0.65;
let notes = null, cards = [], cur = null;
const store = { get(k){ try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k,v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]));
function hilite(text, terms){
  return esc(text).replace(/[\p{L}\p{N}\p{M}]+/gu, (w) => (terms.has(stemOf(w)) ? `<mark>${w}</mark>` : w));
}
import { tokens } from './core.mjs';
import { loadEmbedder, askSmart, semSim, combine } from './smart.mjs';
let embed = null; let S_SEM = 0.90;
const stemOf = (w) => tokens(w)[0];
function setNotes(raw){
  notes = parseNotes(raw); cards = makeCards(notes);
  store.set('vb.raw', raw);
  $('#stat').textContent = `${notes.sections.length} topics · ${notes.sents.length} sentences · ${cards.length} review cards`;
  $('#sec').innerHTML = notes.sections.map((s, i) => `<option value="${i}">${esc(s.title)}</option>`).join('');
  $('#thr').textContent = T;
  nextCard();
}
document.querySelectorAll('[data-t]').forEach((b) => b.onclick = () => {
  document.querySelectorAll('[data-t]').forEach((x) => x.setAttribute('aria-selected', x === b));
  document.querySelectorAll('.pane').forEach((p) => p.hidden = p.id !== b.dataset.t);
  if (b.dataset.t === 'gate') gate();
});
document.querySelectorAll('[data-sample]').forEach((b) => b.onclick = async () => {
  const raw = await (await fetch(`notes-${b.dataset.sample}.md`)).text(); $('#raw').value = raw; setNotes(raw);
});
$('#file').onchange = async (e) => { const f = e.target.files[0]; if (f) { const raw = await f.text(); $('#raw').value = raw; setNotes(raw); } };
$('#save').onclick = () => setNotes($('#raw').value);
function need(){ if (!notes || !notes.sents.length) { alert('Add some notes first (Notes tab).'); return false; } return true; }
async function doAsk(){
  if (!need()) return; const out = $('#ans');
  let r; try { r = (embed && $('#smart').checked) ? await askSmart(notes, $('#q').value, embed, { threshold: T, semThreshold: S_SEM }) : ask(notes, $('#q').value, { threshold: T }); } catch (e) { out.textContent = 'Smart match failed: ' + e.message; return; }
  if (!r.answerable) { out.innerHTML = `<div class="refuse">Not in your notes.</div><p class="note">Best match covered ${Math.round(r.coverage * 100)}% of your question's key terms (needs ${Math.round(T * 100)}%). Verbatim will not guess. Check the topic, or add it to your notes.</p>`; return; }
  const sec = notes.sections[r.hits[0].sec].title;
  out.innerHTML = r.hits.map((h) => `<div class="quote">${hilite(h.text, r.matched)}</div>`).join('') + `<p class="note">Quoted verbatim from: <b>${esc(sec)}</b> · match ${Math.round(r.coverage * 100)}%${r.via === 'ai' ? ' · found by AI match (meaning, not exact words)' : ''}</p>`;
}
$('#smart').onchange = async (e) => {
  if (!e.target.checked || embed) return;
  const p = $('#sprog'); p.textContent = 'Loading model...';
  try { embed = await loadEmbedder((x) => { if (x.status === 'progress') p.textContent = `Downloading ${Math.round(x.progress || 0)}%`; }); p.textContent = 'Smart match ready.'; }
  catch (err) { p.textContent = 'Could not load the model (offline or blocked). Using exact-word matching.'; e.target.checked = false; }
};
$('#sgo').onclick = async () => {
  if (!embed) { $('#stab').textContent = 'Turn on Smart match in the Ask tab first.'; return; }
  const [E, en, bn] = await Promise.all([fetch('evalset.json').then((r) => r.json()), fetch('notes-en.md').then((r) => r.text()), fetch('notes-bn.md').then((r) => r.text())]);
  const N = { en: parseNotes(en), bn: parseNotes(bn) }; const cache = {};
  for (const split of ['dev', 'holdout']) for (const l of ['en', 'bn']) for (const x of E[l][split]) { const lex = ask(N[l], x.q, { threshold: T }); const sem = await semSim(N[l], x.q, embed); cache[l + split + x.q] = { lex, sem, a: x.a, l, split }; }
  const score = (split, S) => { let tp = 0, fp = 0, fn = 0, tn = 0; for (const c of Object.values(cache)) { if (c.split !== split) continue; const r = combine(N[c.l], '', c.lex, c.sem, { semThreshold: S }); if (r.answerable && c.a) tp++; else if (r.answerable) fp++; else if (c.a) fn++; else tn++; } return { tp, fp, fn, tn, P: tp / ((tp + fp) || 1), R: tp / ((tp + fn) || 1) }; };
  let rows = '', bestS = 1.01, bestF = -1;
  for (let S = 0.70; S <= 1.0001; S += 0.01) { const d = score('dev', S); const F = d.P + d.R - (d.fp > 1 ? 1 : 0); if (F >= bestF - 1e-9 && d.fp <= 1) { bestF = F; bestS = S; } rows += `<tr><td>${S.toFixed(2)}</td><td>${(d.P * 100).toFixed(0)}%</td><td>${(d.R * 100).toFixed(0)}%</td><td>${d.fp}</td></tr>`; }
  S_SEM = bestS; const h = score('holdout', bestS), lexOnly = score('holdout', 9);
  $('#stab').innerHTML = `<p><b>Chosen on dev: threshold ${bestS.toFixed(2)}</b>. Holdout: precision ${(h.P * 100).toFixed(0)}%, recall ${(h.R * 100).toFixed(0)}% (words only: precision ${(lexOnly.P * 100).toFixed(0)}%, recall ${(lexOnly.R * 100).toFixed(0)}%).</p><table><tr><th>Sim threshold</th><th>Dev precision</th><th>Dev recall</th><th>Dev false answers</th></tr>${rows}</table>`;
};
$('#askgo').onclick = doAsk; $('#q').onkeydown = (e) => { if (e.key === 'Enter') doAsk(); };
$('#tbgo').onclick = () => {
  if (!need()) return; const r = teachBack(notes, +$('#sec').value, $('#mine').value);
  $('#tbres').innerHTML = `<b>You covered ${r.covered} of ${r.total} key sentences.</b><div class="bar"><i style="width:${Math.round(r.score * 100)}%"></i></div>` +
    r.items.map((x) => `<div class="${x.covered ? 'ok' : 'miss'}">${x.covered ? '✓' : '✗ you missed:'} ${esc(x.text)}</div>`).join('') +
    `<p class="note">This checks wording overlap with your notes, not whether your idea is right. A sentence you paraphrased heavily can show as missed.</p>`;
};
function due(){ const st = store.get('vb.srs') || {}; return cards.filter((c) => !st[c.id] || st[c.id].due <= Date.now()); }
function nextCard(){
  const box = $('#rev'); const d = due(); cur = d[0];
  if (!cards.length) { box.innerHTML = '<p>Load notes first.</p>'; return; }
  if (!cur) { box.innerHTML = '<div class="refuse" style="color:#00734f">All caught up.</div><p class="note">No cards are due. Come back later.</p>'; return; }
  box.innerHTML = `<p class="note">${d.length} due</p><p style="font-size:18px">${esc(cur.front)}</p><button class="cta" id="show">Show answer</button><div id="back"></div>`;
  $('#show').onclick = () => { $('#back').innerHTML = `<p><mark>${esc(cur.answer)}</mark></p><div class="row"><button class="cta alt" data-g="0">Again</button><button class="cta" data-g="1">Good</button><button class="cta" data-g="2">Easy</button></div>`;
    document.querySelectorAll('[data-g]').forEach((b) => b.onclick = () => { const st = store.get('vb.srs') || {}; st[cur.id] = nextReview(st[cur.id], +b.dataset.g); store.set('vb.srs', st); nextCard(); }); };
}
async function gate(){
  const [E, en, bn] = await Promise.all([fetch('evalset.json').then((r) => r.json()), fetch('notes-en.md').then((r) => r.text()), fetch('notes-bn.md').then((r) => r.text())]);
  const N = { en: parseNotes(en), bn: parseNotes(bn) }; let rows = '';
  for (const split of ['dev', 'holdout']) {
    let tp = 0, fp = 0, fn = 0, tn = 0;
    for (const l of ['en', 'bn']) for (const x of E[l][split]) { const p = ask(N[l], x.q, { threshold: T }).answerable; if (p && x.a) tp++; else if (p) fp++; else if (x.a) fn++; else tn++; }
    rows += `<tr><td>${split === 'dev' ? 'Dev (used to pick threshold)' : 'Holdout (written after tuning)'}</td><td>${tp + fn + fp + tn}</td><td>${(tp / ((tp + fp) || 1) * 100).toFixed(0)}%</td><td>${(tp / ((tp + fn) || 1) * 100).toFixed(0)}%</td><td>${(tn / ((tn + fp) || 1) * 100).toFixed(0)}%</td></tr>`;
  }
  $('#gtab').innerHTML = `<table><tr><th>Question set</th><th>n</th><th>Answer precision</th><th>Answer recall</th><th>Refused when it should</th></tr>${rows}</table>`;
  $('#gnote').textContent = 'Small, author-written sets about two short sample note files. Treat as a sanity check, not a benchmark. Vocabulary gaps (e.g. "gas" vs "oxygen") are missed on purpose-built paraphrases because matching is lexical. Reproduce: node eval.mjs final 0.65';
}
const saved = store.get('vb.raw'); if (saved) { $('#raw').value = saved; setNotes(saved); }
