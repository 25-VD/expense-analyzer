// Loads the chart library (d3 7.9.0) from a public CDN, with a second CDN as a stand-in, then the app's own files in order.
(function () {
  var LIBS = ['https://cdnjs.cloudflare.com/ajax/libs/d3/7.9.0/d3.min.js', 'https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js'];
  var OWN = [/*SCRIPTS*/];
  function fail(text) {
    var p = document.getElementById('boot-error');
    if (p) { p.textContent = text; p.hidden = false; }
    var lede = document.querySelector('[data-draw="lede"]');
    if (lede) lede.textContent = '';
  }
  function load(src, done, ordered) {
    var s = document.createElement('script');
    s.src = src;
    s.charset = 'utf-8';
    if (ordered) s.async = false; // fetched side by side, run in the order they were added
    s.onload = function () { done(true); };
    s.onerror = function () { done(false); };
    document.head.appendChild(s);
  }
  function own() {
    var failed = false;
    OWN.forEach(function (src) {
      load(src, function (ok) { if (!ok && !failed) { failed = true; fail('The page couldn’t load all of its files. Reload it to try again.'); } }, true);
    });
  }
  function lib(i) {
    if (window.d3 && window.d3.select) { own(); return; }
    if (i >= LIBS.length) { fail('The page couldn’t load its chart library. Check your connection, then reload.'); return; }
    load(LIBS[i], function () { lib(i + 1); });
  }
  lib(0);
})();
