// Theme bootstrap, loaded synchronously from <head> so the `js` class and the
// dark/light decision apply before first paint (no theme FOUC). Kept as an
// external same-origin classic script so the hash-based CSP (script-src 'self'
// + hashes, no 'unsafe-inline') allows it without inlining an unhashed script.
document.documentElement.classList.add('js')
;(function () {
  var apply = function (el) {
    var t = localStorage.getItem('theme')
    var d = t ? t === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches
    el.classList.toggle('dark', d)
  }
  apply(document.documentElement)
  // Style the INCOMING document before it replaces the current one.
  // Re-applying after the swap (astro:after-swap) paints one
  // unthemed (light) frame first — the dark-mode FOUC.
  document.addEventListener('astro:before-swap', function (e) {
    apply(e.newDocument.documentElement)
  })
})()
