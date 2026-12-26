// Loaded in <head> before any styles, so the page never paints in the wrong theme.
(function () {
  var theme;
  try { theme = localStorage.getItem('artifacts-theme'); } catch (e) { /* use the system theme */ }
  if (theme !== 'light' && theme !== 'dark') theme = matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  document.documentElement.classList.add('js');
})();
