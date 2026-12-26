// The build adds this to imported pages that save files through Claude. Pages ask for a feature with
// claude.use(name) and expect null when it is missing. Here saving a file works, and the rest is missing.
(function () {
  if (window.claude) return;
  function save(request) {
    var url = URL.createObjectURL(request.data instanceof Blob ? request.data : new Blob([request.data]));
    var link = document.createElement('a');
    link.href = url;
    link.download = request.filename;
    link.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
    return Promise.resolve({ status: 'saved' });
  }
  window.claude = {
    use: function (name) { return Promise.resolve(name === 'downloads' ? { save: save } : null); },
  };
})();
