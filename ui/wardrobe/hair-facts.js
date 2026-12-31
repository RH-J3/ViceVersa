export const NAME = 'hair-facts';

export const NAMES = Object.freeze({
  lucia: Object.freeze({
    a187dec1: 'Chapter 2 Waves', '6680f06e': 'Long Braid', '15a16cb0': 'Curly Side Ponytail', '45cbd48b': 'Sleek High Ponytail', f7d5f3de: 'Mid-Length Wavy Ponytail',
    a1d959d6: 'Curly Low Ponytail', afbc682d: 'Messy Curly Loose Bun', '1b4a8b04': 'Braided High Bun', c3705dc9: 'Default Ponytail', c7b76657: 'Default Ponytail, Loose',
    '09ceab10': 'Disguise Bob Wig 1', '44cb5cfa': 'Disguise Bob Wig 2', '050c999f': 'Story Bob', a5b42fb1: 'Short Bob', '4d8422af': 'Story Buzz Cut',
    '02b84ee7': 'Wavy Story Ponytail', ffcbd49f: 'Wavy Story Ponytail, Pulled Back', '8833040c': 'Long Straight Ponytail & Bangs', '9ee358b2': 'Long Wavy Ponytail',
    '9bd7726a': 'Wavy Top Knot', df8014a3: 'Wavy Top Knot, Tight', '979f39ea': 'Straight Top Knot', '291da2db': 'Sleek Low Bun', c1795585: 'Sleek Story Bun',
    '6e3c12fe': 'Wavy Half Bun', c9a9a5c6: 'Long Dutch Braids', '07bac6e5': 'Thin Dutch Braids', b28999cf: 'Dutch Braids, Story', c1b05a8b: 'Short Dutch Braids',
    d3f83be7: 'Mid-Length Dutch Braids', '334ba74a': 'Wavy Dutch Braids', '79c71a69': 'Story Cornrows', cfaef1ba: 'Thick Cornrows & Low Bun', '1fb2996c': 'Long Wavy Lob',
    '935c3e48': 'Beachy Waves', b8ac9d96: 'Long Straight Lob', '50c92797': 'Wavy Shoulder Lob', b82fe78d: 'Curly High Bun & Center Part',
    '2e50b2e8': 'Lucia’s Own Brows', ed030e9a: 'Angled Brows', '20eaffa6': 'Long Rounded Brows',
    '5305781b': 'Lucia’s Own Lashes', dc8c5595: 'Natural Lashes', da4d2c04: 'Cat-Eye Lashes', '6fc9c623': 'Open Lashes'}),
  jason: Object.freeze({
    '8e45b3e6': 'Prison Buzz Cut', f9b3548c: 'Story Faux Hawk', d03f4354: 'Story Mullet', '84bd05a4': 'Wavy Mullet & Bangs', ee6f675b: 'Curly Bob',
    '8580b9d6': 'Prologue Stubble', '1f9f4954': 'Story Short Stubble', '6bfbdc1a': 'Story Stubble', aa650a4e: 'Story Mustache', f96ef537: 'Medium Stubble',
    '61eede34': 'Story Heavy Stubble', a5d7a767: 'Goatee', dd236196: 'Full Beard', '025f155a': 'Jason’s Own Brows', '5d08bce5': 'Jason’s Own Lashes',
    '6edd85ef': 'Body Hair', b2024167: 'Chest Hair', c8c73da0: 'Leg Hair'})});

const COLOUR_OF = Object.freeze({lucia: Object.freeze({'40bf0c35': 'd37f096a'}), jason: Object.freeze({'61fb2e89': '666a8da4', ab90f689: '666a8da4'})});
const BODY = new Set(['6edd85ef', 'b2024167', 'c8c73da0']);
export const LIKE = Object.freeze({'2e50b2e8': 'ed030e9a', da4d2c04: '6fc9c623',
  '8806044f': '8580b9d6', '35c8dfd6': '8580b9d6', d1259691: '8580b9d6', b0af6339: '6bfbdc1a', df1c327e: '6bfbdc1a', aa57d686: '078c943a',
  '43987b75': 'dd236196', '195a26f5': 'dd236196', b90973e9: '9c1fba16', '673142a6': 'b0af6339', '013d77f8': '96ca28cb', d09f1c74: '413607ac',
  '078c943a': 'aa650a4e', '8b570c29': '078c943a', '96ca28cb': 'aa57d686', '9c1fba16': 'aa57d686', '33f2e31e': 'aa57d686', '11399dac': '52459a07', effad56f: '413607ac'});
export const OWN = new Set(['2e50b2e8']);
export const WIDER = Object.freeze({'069280112fc48912': 4.8});

let pics = null;
export const loadPics = () => (pics ||= fetch(new URL('../art/hair/hair.json' + new URL(import.meta.url).search, import.meta.url), {credentials: 'same-origin'})
  .then(r => (r.ok ? r.json() : null)).catch(() => null));

export function mend(who, items, models, P = null) {
  const move = (x, to) => { const was = models[x.m]; if (was) was[1] = was[1].filter(id => id !== x.id); x.m = to.m; models[to.m][1].push(x.id); };
  for (const [id, of] of Object.entries(COLOUR_OF[who] || {})) {
    const x = items.get(id), to = items.get(of);
    if (!x || !to || x.c !== 'hair') continue;
    move(x, to);
    Object.assign(x, {c: to.c, s: to.s, p: to.p, ly: to.ly, hi: to.hi, sl: to.sl, k: to.k, hair: false, tint: x.rgb || to.tint, like: of});
  }
  for (const x of items.values()) {
    if (!x.n && x.s === 'nails') x.n = 'Natural Nails';
    if (x.c !== 'hair') continue;
    if (BODY.has(x.id)) { x.s = 'bodyhair'; x.p = 'body hair'; }
    const n = NAMES[who]?.[x.id], lent = P?.lent?.[who]?.[x.id];
    if (n) { x.n = n; x.cn = ''; }
    if (LIKE[x.id]) { x.like = LIKE[x.id]; if (x.s === 'beard') x.sim = true; }
    else if (typeof lent === 'string' && items.has(lent)) { x.like = lent; x.sim = true; }
    if (P?.[who]?.includes(x.id)) x.pic = new URL(`../art/hair/${who}/${x.id}.webp${new URL(import.meta.url).search}`, import.meta.url).href;
    x.dye = /^#[0-9a-f]{6}$/i.test(P?.dye?.[x.id] || '') ? P.dye[x.id] : null;
  }
}
const SIDE = 0.066;
export function widen(root, by) {
  const sets = [];
  root.traverse(o => { const p = (o.isLine || o.isLineSegments) && o.geometry?.getAttribute('position'); if (p) sets.push([o, p]); });
  let top = -Infinity;
  for (const [, p] of sets) for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i));
  for (const [o, p] of sets) {
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) * by, w = Math.abs(x), y = p.getY(i), near = Math.max(0, 1 - (top - y) / 0.12);
      p.setX(i, w > SIDE ? Math.sign(x) * (SIDE + (w - SIDE) * 0.5) : x);
      p.setY(i, y - near * Math.min(0.035, 5 * Math.max(0, w - 0.015) ** 2));
    }
    p.needsUpdate = true;
    o.geometry.boundingBox = o.geometry.boundingSphere = null;
  }
}
