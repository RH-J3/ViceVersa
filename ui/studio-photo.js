export function initPhoto({$, frame, strong}) {
  const bar = $('vc-photo'), open = $('sn-sc-photo'), note = $('vc-ph-note');
  let on = false, noteT = 0;
  const film = () => $('sn-photo').getAttribute('aria-pressed') === 'true';
  const say = t => { clearTimeout(noteT); note.textContent = t; if (t && !film()) noteT = setTimeout(() => { note.textContent = ''; }, 6000); };
  function show(v) {
    if (v === on) return;
    on = v;
    bar.hidden = !v;
    document.body.classList.toggle('vc-shoot', v);
    open.setAttribute('aria-pressed', String(v));
    if (v && document.documentElement.hasAttribute('data-scene-open')) $('sn-scene-tab').click();
    $('vc-ph-film').hidden = !strong?.();
    if (!v && film()) $('sn-photo').click();
    say('');
    frame(v);
    (v ? bar.querySelector('[data-size]') : open).focus({preventScroll: true});
  }
  open.addEventListener('click', () => show(!on));
  $('vc-ph-back').addEventListener('click', () => show(false));
  $('vc-ph-film').addEventListener('click', () => $('sn-photo').click());
  bar.addEventListener('click', e => {
    const b = e.target.closest('[data-size]'); if (!b) return;
    if (film()) $('sn-save-picture').click(); else document.querySelector(`.sn-panel [data-wall="${b.dataset.size}"]`)?.click();
  });
  new MutationObserver(() => say($('sn-wall-note').textContent)).observe($('sn-wall-note'), {childList: true, characterData: true, subtree: true});
  new MutationObserver(() => { if (on) say($('sn-photo-note').textContent.replace(/^Path tracing\..*$/, 'Film render: hold still and it sharpens')); }).observe($('sn-photo-note'), {childList: true, characterData: true, subtree: true});
  new MutationObserver(() => { const f = film(); $('vc-ph-film').setAttribute('aria-pressed', String(f)); bar.classList.toggle('is-film', f); if (!f && on) say(''); }).observe($('sn-photo'), {attributes: true, attributeFilter: ['aria-pressed']});
  addEventListener('keydown', e => { if (on && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); show(false); } }, true);
  return {show, get on() { return on; }};
}
