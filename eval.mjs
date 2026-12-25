import fs from 'fs'; import { parseNotes, ask } from './core.mjs';
const E = JSON.parse(fs.readFileSync('evalset.json','utf8'));
const N = { en: parseNotes(fs.readFileSync('notes-en.md','utf8')), bn: parseNotes(fs.readFileSync('notes-bn.md','utf8')) };
function run(split, T){ let tp=0,fp=0,fn=0,tn=0;
  for (const lang of ['en','bn']) for (const x of E[lang][split]) { const r = ask(N[lang], x.q, {threshold:T}); const pred=r.answerable;
    if (pred&&x.a) tp++; else if (pred&&!x.a) fp++; else if (!pred&&x.a) fn++; else tn++; }
  const prec=tp/(tp+fp||1), rec=tp/(tp+fn||1), refuse=tn/(tn+fp||1);
  return {T,tp,fp,fn,tn,answerPrecision:+prec.toFixed(2),answerRecall:+rec.toFixed(2),refusalRecall:+refuse.toFixed(2)}; }
const mode = process.argv[2];
if (mode==='dev') for (let T=0.3;T<=0.91;T+=0.05) console.log(JSON.stringify(run('dev',+T.toFixed(2))));
else { const T=+process.argv[3]; console.log('DEV ',JSON.stringify(run('dev',T))); console.log('HOLDOUT',JSON.stringify(run('holdout',T))); }
