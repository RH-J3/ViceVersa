(() => {
  'use strict';
  const PER_CAR = ['plates', 'upgrades', 'mods', 'modsForce', 'mm', 'swaps', 'finish', 'sirens', 'specs', 'drives', 'condition', 'bulletproof', 'untag', 'untrack', 'owners'];
  function dropPicks(g, key, guid) {
    for (const k of PER_CAR) if (g[k]) delete g[k][key];
    if (guid && g.trunks) delete g.trunks[guid];
    g.moves = (g.moves || []).filter(m => m.key !== key);
  }
  function freeSpot(g, {free, room, leaving = []}) {
    const shared = Object.values(g.shared || {});
    const taken = new Set([...Object.values(g.add || {}).map(a => a.spot || a.at), ...shared.map(x => x.spot), ...(g.moves || []).map(m => m.to)].filter(Boolean));
    const adds = Object.keys(g.add || {}).length + shared.filter(x => x.spot).length - Object.keys(g.remove || {}).length;
    if (room - adds <= 0) return '';
    return [...free, ...leaving].find(id => !taken.has(id) && !g.unown?.[id.split(':')[0]]) || '';
  }
  globalThis.SGExtrasCars = {PER_CAR, dropPicks, freeSpot};
})();
