// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
export const NAME = 'viewer-dress';
export const PLAIN = Object.freeze({
  lucia: Object.freeze({top: '36f36229', legs: 'f5db24be', bra: '28f3cfc1', briefs: 'afead15f'}),
  jason: Object.freeze({top: 'c73699c1', legs: 'bd4df054', bra: '', briefs: 'd62d0676'}),
});
const SHEER = new Set(['c0c41438', '7d769fff', 'de83cfed', '05839b0c', 'fea8ef09', 'bf973a9e', '5d61ba5b', '11a1bdcf', '18b3299a',
  '6acd0b77', '09633417', '18d0d2f2', 'e4b4eabb', '0fc8e536', '32682a74', '821f49e1', '93dded5e', '3efa68a5', '6e835cda']);
const SHEER_NAME = /tights|gstring|pasties|stocking/;
const WHOLE_NAME = /swimsuit|bodysuit|costume|onesie/;
const WHOLE = new Set(['1e886604', 'ad480381', 'ca1e3d2d', 'ad37e894', '6e835cda']);
const CORSET = 'f272ee21';
const CHEST = new Set(['2904db44', 'edf746ae']), ONE = 'e21b4d72';
const BUST_NAME = /corset|bustier/;

export const thin = ({id = '', name = ''} = {}) => SHEER.has(id) || SHEER_NAME.test(name);
export function covers({id = '', slot = '', name = '', layer = ''} = {}) {
  const on = thin({id, name}) ? 1 : 2;
  if (CHEST.has(layer) && slot === 'bottom') return {top: 1, legs: 0};
  if (layer === ONE && slot === 'accessory') return {top: on, legs: on};
  if (BUST_NAME.test(name) || layer === CORSET) return {top: on, legs: slot === 'full' ? on : 0};
  if (slot === 'full' || (slot === 'bottom' && (WHOLE.has(id) || WHOLE_NAME.test(name)))) return {top: on, legs: on};
  if (slot === 'top') return {top: on, legs: 0};
  if (slot === 'outer') return {top: 1, legs: 0};
  if (slot === 'bottom') return {top: 0, legs: on};
  return {top: 0, legs: 0};
}
export function covered(who, pieces) {
  let top = 0, legs = 0;
  for (const p of pieces) { const c = covers(p); top = Math.max(top, c.top); legs = Math.max(legs, c.legs); }
  return {top: who === 'jason' ? 2 : top, legs, all: (who === 'jason' || top === 2) && legs === 2};
}
export function fills(who, pieces, own = false) {
  const P = PLAIN[who];
  if (!P) return [];
  const c = covered(who, pieces), out = [];
  if (c.top < 2) out.push(own || c.top || !P.top ? P.bra : P.top);
  if (c.legs < 2) out.push(own || c.legs ? P.briefs : P.legs);
  return out.filter(id => id && !pieces.some(p => p.id === id));
}
