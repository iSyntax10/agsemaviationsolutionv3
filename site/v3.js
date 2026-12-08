/* AGSEM v3: outstation tabs on the home page, quote bar date limit. */
(function () {
  var tabs = [].slice.call(document.querySelectorAll('.x-tabs [role=tab]'));
  function show(t, focus) {
    tabs.forEach(function (x) {
      var on = x === t;
      x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1;
      document.getElementById(x.getAttribute('aria-controls')).hidden = !on;
    });
    if (focus) t.focus();
  }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { show(t); });
    t.addEventListener('keydown', function (e) {
      var k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (k) { e.preventDefault(); show(tabs[(i + k + tabs.length) % tabs.length], true); }
    });
  });
  var d = document.getElementById('xq-date');
  if (d) { var n = new Date(Date.now() + 8 * 3600e3); d.min = n.toISOString().slice(0, 10); }
})();
/* light and dark mode switch (the choice is remembered in this browser) */
(function () {
  var btn = document.querySelector('.theme-btn'); if (!btn) return;
  var root = document.documentElement, label = btn.querySelector('.tb-t');
  function sync() {
    var light = root.getAttribute('data-theme') === 'light';
    btn.setAttribute('aria-pressed', light);
    btn.setAttribute('aria-label', light ? 'Switch to dark mode' : 'Switch to light mode');
    if (label) label.textContent = light ? 'Dark mode' : 'Light mode';
  }
  btn.addEventListener('click', function () {
    var light = root.getAttribute('data-theme') !== 'light';
    if (light) root.setAttribute('data-theme', 'light'); else root.removeAttribute('data-theme');
    try { localStorage.setItem('agsem-theme', light ? 'light' : 'dark'); } catch (e) {}
    sync();
  });
  sync();
})();
