// Loaded in <head> before any styles, so the page never paints in the wrong theme.
(function () {
  var theme;
  try { theme = localStorage.getItem('artifacts-theme'); } catch (e) { /* use the system theme */ }
  if (theme !== 'light' && theme !== 'dark') theme = matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  document.documentElement.classList.add('js');
  // Colours the phone's own bar around the page. header.js keeps it in step.
  var bar = document.createElement('meta');
  bar.name = 'theme-color';
  bar.content = theme === 'dark' ? '#0a0a0a' : '#ffffff';
  document.head.appendChild(bar);
})();
