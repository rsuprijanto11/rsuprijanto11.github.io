// Dark by default. The sun/moon button switches to light and remembers the choice.
(function () {
  var root = document.documentElement, saved = null;
  try { saved = localStorage.getItem('theme'); } catch (e) {}
  root.setAttribute('data-theme', saved === 'light' ? 'light' : 'dark');
  document.addEventListener('click', function (e) {
    if (!e.target.closest('.theme')) return;
    var next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (e2) {}
  });
})();
