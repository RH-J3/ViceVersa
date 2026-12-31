// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
'use strict';
(() => {
  const FOLD = {'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'ø': 'o', 'ł': 'l', 'đ': 'd', 'ð': 'd', 'þ': 'th', 'ı': 'i'};
  const CJK = /[぀-ヿ㐀-鿿가-힯豈-﫿]/;
  const SAME = [['trouser', 'pant', 'slack', 'jean'], ['sneaker', 'trainer'], ['sweater', 'jumper', 'pullover'], ['grey', 'gray'],
    ['colour', 'color'], ['glass', 'spec', 'shade', 'sunglass'], ['tee', 'tshirt', 't shirt'], ['hoodie', 'hoody', 'hooded'],
    ['vest', 'gilet', 'waistcoat'], ['jewellery', 'jewelry'], ['armour', 'armor'], ['beanie', 'toque'], ['purse', 'handbag'],
    ['swat', 'stf'],
    ['underwear', 'undie', 'brief', 'boxer', 'knicker'], ['swimsuit', 'swimwear', 'bikini'], ['legging', 'tight'],
    ['smile', 'smiley', 'smiling', 'grin'], ['pink', 'rose', 'magenta', 'fuchsia'], ['covid', 'surgical'],
    ['furry', 'mascot'], ['goggle', 'goggles'], ['balaclava', 'skimask'], ['respirator', 'gasmask'], ['nude', 'naked'],
    ['1', 'one', 'single'], ['2', 'two', 'double'], ['3', 'three', 'triple'], ['4', 'four'], ['5', 'five'], ['6', 'six'],
    ['7', 'seven'], ['8', 'eight'], ['9', 'nine'], ['10', 'ten']];
  const ALT = new Map();
  for (const g of SAME) for (const w of g) ALT.set(w, g);
  const PHRASES = [['ski mask', 'balaclava', 'skimask'], ['gas mask', 'respirator', 'gasmask'], ['flip flop', 'flipflop'],
    ['covid mask', 'face mask', 'surgical mask'], ['tank top', 'tanktop', 'tank'], ['t shirt', 'tshirt'],
    ['hoodie', 'hooded sweatshirt', 'hooded top'], ['body armor', 'body armour', 'bulletproof vest', 'plate carrier']];
  const STOP = new Set(['a', 'an', 'the', 'with', 'and', 'of', 'for', 'in', 'on', 'to', 'my', 'outfit', 'outfits', 'some', 'that', 'this']);

  function fold(s) {
    return String(s ?? '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
      .replace(/[ßæœøłđðþı]/g, c => FOLD[c]).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }
  function stems(w) {
    const out = [w];
    const add = x => { if (x.length >= 3 && !out.includes(x)) out.push(x); };
    if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) {
      add(w.slice(0, -1));
      if (/ies$/.test(w)) add(w.slice(0, -3) + 'y');
      if (/(ches|shes|xes|zes|sses)$/.test(w)) add(w.slice(0, -2));
      if (/ves$/.test(w)) add(w.slice(0, -3) + 'f');
      if (/[^aeiou]es$/.test(w)) add(w.slice(0, -2));
    }
    for (const x of [...out]) for (const y of ALT.get(x) || []) { const z = y.replace(/ /g, ''); if (!out.includes(z)) out.push(z); }
    return out;
  }
  const words = s => fold(s).split(' ').filter(Boolean);

  function near(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return false;
    let prev = Array.from({length: b.length + 1}, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      let low = i;
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        low = Math.min(low, cur[j]);
      }
      if (low > max) return false;
      prev = cur;
    }
    return prev[b.length] <= max;
  }
  function score1(forms, hay) {
    let best = 0;
    for (const f of forms) {
      if (hay.stems.has(f)) return 3;
      if (best < 2 && f.length >= 1 && !/^\d+$/.test(f) && hay.words.some(w => w.startsWith(f))) best = 2;
      if (!best && (f.length >= 3 || CJK.test(f)) && hay.squash.includes(f)) best = 1;
    }
    const w = forms[0];
    if (!best && w.length >= 4 && !CJK.test(w)) {
      const max = w.length >= 8 ? 2 : 1;
      if (hay.words.some(x => x[0] === w[0] && x.length >= 3 && near(w, x, max))) best = 1;
    }
    return best;
  }
  function prep(texts) {
    let all = fold((Array.isArray(texts) ? texts : [texts]).filter(Boolean).join(' '));
    const extra = [];
    for (const g of PHRASES) if (g.some(p => ` ${all} `.includes(` ${p} `))) extra.push(...g);
    const ws = all.split(' ').filter(Boolean), more = extra.join(' ').split(' ').filter(Boolean);
    return {words: [...ws, ...more], stems: new Set([...ws, ...more].flatMap(stems)), squash: all.replace(/ /g, ''), all, prepped: true};
  }
  function compile(query, opts = {}) {
    const raw = words(String(query ?? '').replace(/^\s*0x/i, ''));
    const kept = raw.filter(w => !STOP.has(w));
    const qs = kept.length ? kept : raw;
    const forms = qs.map(stems), phrase = qs.join(' '), partial = !!opts.partial;
    const need = Math.max(1, Math.ceil(qs.length / 2));
    return {
      words: qs,
      partial,
      full: sc => !partial || sc >= 1000,
      test(texts) {
        if (!qs.length) return 1;
        const hay = texts?.prepped ? texts : prep(texts);
        let sum = 0, hit = 0;
        for (const f of forms) {
          const s = score1(f, hay);
          if (!s && !partial) return 0;
          if (s) { sum += s; hit++; }
        }
        if (!partial) return sum;
        if (hit === qs.length) return (qs.length > 1 && ` ${hay.all} `.includes(` ${phrase} `) ? 2000 : 1000) + sum * 10;
        return qs.length >= 2 && hit >= need ? hit * 40 + sum : 0;
      }};
  }
  const api = {fold, stems, words, prep, compile, near};
  if (typeof window !== 'undefined') window.SGSearch = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
