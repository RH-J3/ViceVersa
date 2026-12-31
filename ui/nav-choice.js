(function () {
  'use strict';
  var pick = 'a';
  try {
    if (new URLSearchParams(location.search).get('nav') === 'b') pick = 'b';
  } catch (e) { pick = 'a'; }
  document.documentElement.setAttribute('data-nav', pick);
})();
