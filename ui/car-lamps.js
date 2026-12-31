
export function placeOf(name) {
  const n = (String(name || '').split(' ')[0].split('@')[1] || '').toLowerCase();
  if (!n || /^headlightcase/.test(n)) return null;
  if (/^windscreen_r/.test(n)) return 'rw';
  if (/^windscreen/.test(n)) return 'ws';
  if (/^window(_quarter)?_[lr]f/.test(n)) return 'fs';
  if (/^window/.test(n)) return 'rs';
  if (/^(headlight|foglight|extralight|drlight(_glass)?_[lrm]f)/.test(n)) return 'lf';
  if (/^(taillight|brakelight|reversinglight|drlight(_glass)?_[lrm]r)/.test(n)) return 'lr';
  if (/^indicator(_glass)?_[lr][fm]/.test(n)) return 'if';
  if (/^indicator(_glass)?_[lr]r/.test(n)) return 'ir';
  return null;
}
export function lampKind(name) {
  const n = String(name || '').toLowerCase().replace(/headlightcase\w*/g, '');
  if (/reversinglight|platelight|interiorlight|bootlight|indicator|foglight/.test(n)) return 'none';
  if (/taillight|tail_light|brakelight|drlight(_glass)?_[lrm]r/.test(n)) return 'tail';
  if (/headlight|drlight|extralight/.test(n)) return 'head';
  return null;
}
export const LAMP_MAT = /#lamp|headlight|taillight|tail_light|head_light|brakelight|light_head|light_tail|light_brake|light_rear|lamp_bulb/i;
export const SHADED = Object.freeze({ws: 0.28, fs: 0.42, rs: 0.6, rw: 0.6}), SHADED_ANY = 0.45;
