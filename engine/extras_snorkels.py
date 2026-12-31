
CAPPED_TALL, BOXED, RUGGED, PERISCOPE, ROUNDED = 0x8c11441f, 0x3bb52368, 0x470c3a12, 0x355b16b0, 0x609e6d36
DOMED, FLAT, TALL = 0x80902d1d, 0x70f18de0, 0x9ec36983
FIVE = (CAPPED_TALL, BOXED, RUGGED, PERISCOPE, ROUNDED)
EIGHT = FIVE + (DOMED, FLAT, TALL)

SHOP = {
    0xf3a5f200: EIGHT,
    0x8ef5e388: EIGHT,
    0x16c43d15: EIGHT,
    0x62d848c4: EIGHT,
    0xd2389392: EIGHT,
    0x17b17bf8: FIVE,
    0xddc0337e: FIVE,
    0x5255a737: FIVE,
    0x52db01e0: FIVE,
    0xb802dd46: FIVE,
    0xa5be6c3c: FIVE,
}
NAMES = {TALL: 'Tall Snorkel'}

def _hex(ws):
    return ''.join('%08x' % w for w in sorted(set(ws)))

def apply(mods, words, name):
    for mh, opts in SHOP.items():
        m = mods.setdefault(mh, {})
        old = m.get('snorkel')
        have = set(words(old[0])) if old else set()
        stock = old[1] if old else ''
        nullable = old[2] if old else True
        m['snorkel'] = (_hex(have | set(opts)), stock, nullable)
    for w, n in NAMES.items():
        name.setdefault(w, n)
