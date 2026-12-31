// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
'use strict';
(() => {
  const PLACES = [
    ['story', 'Story characters', 'story'],
    ['strip', 'Strip clubs', 'strip stripper strippers dancer dancers stripclub'],
    ['night', 'Nightclubs and bars', 'club nightclub party nightlife'],
    ['gangs', 'Gangs and criminals', 'gang gangs gangster criminal criminals cartel'],
    ['police', 'Police, security and rescue', 'police cop cops sheriff army soldier medic'],
    ['beach', 'Beach and swimwear', 'beach bikini swimwear naked nude'],
    ['tourist', 'Tourists', 'tourists'],
    ['city', 'City locals', 'city locals'],
    ['rural', 'Countryside and trailer parks', 'countryside farm farmer redneck'],
    ['sport', 'Sport and outdoors', 'sport sports outdoors'],
    ['ink', 'Tattoo studios and salons', 'tattooist parlour hairdresser salon salons'],
    ['food', 'Restaurants and cafés', 'restaurant cafe waiter waitress food'],
    ['shops', 'Shops and banks', 'shop shops store cashier'],
    ['leisure', 'Hotels, yachts and attractions', 'hotel hotels yacht attractions'],
    ['work', 'Drivers and other jobs', 'job jobs driver drivers worker workers'],
  ];
  const KEYS = new Set(PLACES.map(p => p[0]));
  const RULES = [
    ['strip', /\bstrip ?club|\bstripper|dancer ?nine1nine|\bnine1nine\b|bartendernine1nine|\bjoh\b|^delights (bartender|bouncer|dj)\b|^(lance|lucky|mario|chip) the dancer\b|08b175ef516db719/],
    ['night', /\bbar dancer\b/],
    ['story', /\bcs [a-z]|\bplayer story/],
    ['police', /\bpolice|\btactical|\bswat\b|\bcoast ?guard|\bnavy\b|\bsecurity\b|\bprison guard|\bguard prison|\bdirty ?cops?\b|\branger\b|\bemt\b|\bfire ?fighter|\bmutandis agents|\bmedical staff/],
    ['gangs', /\bg [fm] [my] |\bsan4san|\bm7 ?mara|\bkingfishers|\bguardia\b|\bpolillanegra|\bkoltandassoc|\bfinalchapter|\bcmp\b|\bcartel\b|\bmafia\b|\bptt young|\bcriminal\b|\bprisoner\b|\bfap\b|\bcashcity\b|\bfro (barbw|cigar|exotc|gasme)/],
    ['ink', /\btattoo|\bbarber\b|\bsalon|unisex ?salon|\bcrosstown ?cutz|\bclip ?fade|\boomph\b|\bgabriel ?wexler|\bspa ?staff/],
    ['food', /\bburgershot|\bbarista|\bdeli (cafe|staff)|\bfast food|\bwaffles|\bkitchen ?staff|\bwait(ing )?staff|\bwaiting|\brestaurant|\btaco|\bpollodiablo|\bhome slice|\bfood truck|\bmilk king|\bconcession|\bwinery|\bpeewees|\bchaceys|\balderney joes/],
    ['shops', /\bshopkeeper|\bshop (liquor|electronic)|\bgen ?shopkeeper|\bpawnshop|\bclothing ?sho|\bjewelry|\bammu ?nation|\bbank ?teller|\bgas station|\bcarr? ?(r?ental)|\bart buyer/],
    ['leisure', /\bhotel|\bcountry club staff|\bhousekeeper|\byacht (staff|crew|captain)|\bmarina|\battractions? ?staff|\boceanarium|\bgym staff|\bart museum|\bgolfer caddy|\bequestrian|\bspeedway staff|\bshooting (lodge staff|range)|\bvalet\b|\bbarnacle beauties|\bflight school/],
    ['night', /nightlife|\bparty guest\b|\bnight ?club|\bclub (dj|gay)|\bdj\b|\bbouncer|\bbar ?(staff|hipster)|\bbartender|\braver\b|\bpromoter|\bdisco/],
    ['rural', /\bmud ?park/],
    ['beach', /\bbeach|\bswim|\bnud(e|ist)\b|\bscuba|\bwatersports|\bsurf\b|\bboat ?(pop|owner)|\byachtwear/],
    ['tourist', /\btourist|\bsnowbird/],
    ['sport', /\bactivewear|\bbasketball|\bcyclist|\bgolfer|\bhiker|\bmotocross|\bmotorcycle|\bbiker|\bskatewear|\bfitness|\bhunters?\b|\bspeedway crowd|\braceway|\bsports?\b|\bfishing|\bpilot hobby/],
    ['rural', /\brural|redneck|\btrailer ?park|\bswamp|\bgladesmen|\btowners|\branch(er)?\b|\bcamper|\bfarm ?worker|\bpatriots/],
    ['work', /\bs [fmx] [a-z] |\bdriver|\bworker|\buniform\b|\bstaff\b|\bcorporate formal/],
  ];
  const text = p => ` ${p?.name || ''} ${/^(0x)?[0-9a-f]{8}$/i.test(p?.model || '') ? '' : p?.model || ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  const seen = new Map();
  function of(p) {
    const k = `${p?.kind || 'cast'}|${p?.fullBody ? 1 : 0}|${p?.name}|${p?.model}`;
    let r = seen.get(k);
    if (r) return r;
    const t = text(p), cast = (p?.kind || 'cast') !== 'people' && !p?.fullBody;
    r = RULES.find(([key, re]) => (!cast || key === 'strip') && re.test(t.trim()))?.[0] || (cast ? 'story' : 'city');
    if (seen.size < 5000) seen.set(k, r);
    return r;
  }
  const label = k => PLACES.find(p => p[0] === k)?.[1] || '';
  const WORDS = new Map(PLACES.map(p => [p[0], new Set(p[2].split(' '))]));
  const old = p => /, old\)/.test(p?.name || '');
  const OLD_WORDS = new Set('older elderly senior seniors retired grandpa grandma grandfather grandmother granny'.split(' '));
  const hit = (p, w) => !!WORDS.get(of(p))?.has(w) || (OLD_WORDS.has(w) && old(p));
  const rank = k => { const i = PLACES.findIndex(p => p[0] === k); return i < 0 ? PLACES.length : i; };
  function counts(list) {
    const n = new Map();
    for (const p of list) n.set(of(p), (n.get(of(p)) || 0) + 1);
    return PLACES.filter(([k]) => n.has(k)).map(([k, l]) => [k, l, n.get(k)]);
  }
  const api = {PLACES, KEYS, of, label, hit, old, rank, counts};
  if (typeof window !== 'undefined') window.SGNpcPlaces = api;
  else globalThis.SGNpcPlaces = api;
})();
