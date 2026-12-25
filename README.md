# Verbatim: a study AI that cannot write for you

Paste your own notes. Verbatim never invents an answer: it **quotes your notes word for word, or says "Not in your notes."** English and Bangla. Everything runs in your browser; nothing is uploaded.

**Live demo:** https://jinnat55.github.io/verbatim-notes-tutor/

## What it does
- **Ask**: finds the 1-2 sentences in your notes that cover your question and highlights the matching terms. If the notes don't cover it well enough, it refuses on purpose.
- **Teach back**: explain a topic in your own words; it shows which sentences of your notes you covered and quotes the ones you missed.
- **Review**: fill-in-the-blank cards made from your notes, with simple spaced repetition (saved only in your browser).
- **Gate report**: the refusal gate's measured accuracy, computed live in the page.

## How it works (default mode, no AI model)
Unicode tokenizer (English + Bangla), light stemming, stopword lists, IDF weighting over the sentences of your notes. A question is answered only if the best 1-2 sentence window covers at least 65% of its (IDF-weighted) key terms. Terms missing from the notes lower coverage, which pushes toward refusal. No text is ever generated.

## Optional "Smart match" (on-device AI, off by default)
Tick the box to load `Xenova/multilingual-e5-small` through Transformers.js (about 120 MB, one-time, cached by your browser). It can rescue paraphrased questions the word matcher misses (e.g. "gas" vs "oxygen"), combined with a minimum lexical overlap. It still only returns a quote from your notes; it never writes text. Measured in a real browser on the live page (cosine threshold S, combined with the word gate):

| Mode | Dev: answered / false answers (of 26 covered, 32 not covered) | Holdout: answered / false answers (of 12 covered, 16 not covered) |
|---|---|---|
| Words only | 20 / 1 | 11 / 0 |
| Smart match, S = 0.90 (default) | 21 / 1 | 11 / 0 |
| Smart match, S = 0.86 | 22 / 5 | 11 / 3 |
| Smart match, S = 0.80 | 26 / 16 | 12 / 9 |

Honest reading: with this small model the gain is marginal (one extra correct answer on dev, none on holdout). Lowering the threshold finds more paraphrases but starts giving false answers, so the default is the strict 0.90. Smart match is therefore a cautious optional extra, not the core of the tool.

## Measured results (Ask gate, lexical mode, T = 0.65)
Run `node eval.mjs final 0.65` to reproduce.

| Set | n | Answer precision | Answer recall | Refused when it should |
|---|---|---|---|---|
| Dev (used to pick threshold and fix stopwords) | 58 | 95% | 77% | 97% |
| Holdout (written after tuning, evaluated once) | 28 | 100% | 92% | 100% |

Caveats, stated plainly: both sets are small and written by the author about two short sample notes, so this is a sanity check, not a benchmark. An earlier "test" split showed weaker numbers (precision 0.82, recall 0.54) and led to the stopword fix; because it had been looked at during debugging it was retired and replaced by the holdout. Known misses are vocabulary gaps ("gas" vs "oxygen", "unit of force") and one false answer on dev ("What wavelength of red light does chlorophyll absorb?"). Teach back measures overlap with your notes, not whether your explanation is correct.

## AI-use disclosure
Built with Claude (Anthropic), which helped write and test the code and the evaluation sets. At answer time, by default, no model runs. The optional Smart match uses an open embedding model locally in the browser.

## Run locally
Serve the folder with any static server (e.g. `python3 -m http.server`) and open `index.html`.

## Licenses
Code: MIT (see `LICENSE`). Fonts DM Sans and Bricolage Grotesque: SIL OFL 1.1. Optional Smart match: Transformers.js (Apache-2.0) and multilingual-e5-small (MIT). Sample notes are original text written for this project.
