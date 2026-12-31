// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
'use strict';
(function (root) {
  'use strict';
  var LABELS = {
    ps5: ['tested', 'tested', 'Tested on PS5'],
    xbox: ['tested', 'tested', 'Tested on Xbox'],
    both: ['tested', 'tested', 'Tested on PS5 and Xbox'],
    untested: ['caution', 'caution', 'Not tested yet'],
    crashes: ['danger', 'danger', 'Known to crash'],
    maycrash: ['caution', 'caution', 'May crash, see the warning'],
  };
  var MAP = {
    money: 'both',
    guns: 'ps5',
    completion: 'both',
    world: 'ps5',
    wardrobe: 'untested',
    garage: 'untested',
    sendback: 'ps5',
    xboxcloud: 'xbox',
    xboxPlace: 'xbox',
    marshall: 'maycrash',
    calledCar: 'maycrash',
    policeLambo: 'crashes',
    scooterAircraft: 'crashes',
    pulsebike: 'crashes',
    bodySliders: 'ps5',
  };
  function sign(kind) { return '<svg aria-hidden="true"><use href="#i-sign-' + kind + '"/></svg>'; }
  function badgeByStatus(st) {
    var e = LABELS[st];
    if (!e) return '';
    return '<span class="risk ' + e[0] + ' tested-badge">' + sign(e[1]) + e[2] + '</span>';
  }
  function status(key) { return Object.prototype.hasOwnProperty.call(MAP, key) ? MAP[key] : 'untested'; }
  function badge(key) { return Object.prototype.hasOwnProperty.call(MAP, key) ? badgeByStatus(MAP[key]) : ''; }
  function label(st) { return LABELS[st] ? LABELS[st][2] : ''; }
  root.SGTested = Object.freeze({ MAP: MAP, LABELS: LABELS, status: status, badge: badge, badgeByStatus: badgeByStatus, label: label });
})(typeof window !== 'undefined' ? window : globalThis);
