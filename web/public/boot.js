// Runs straight from index.html, before the app bundle: on the game page, start downloading the circuit,
// the car and its decoder at once, so they are in the cache by the time the game code asks for them.
// (An external file, because the site's Content-Security-Policy does not allow inline scripts.)
;(function () {
  // only the drivable game needs these (the résumé and the scroll lap never load them)
  if (['#drive', '#play', '#monaco', '#game'].indexOf(location.hash) < 0) return
  var files = [
    'monaco/monaco.json',
    'monaco/ao.json',
    'monaco/ao.bin',
    'models/cg27.glb',
    'draco/draco_wasm_wrapper.js',
    'draco/draco_decoder.wasm',
  ]
  for (var i = 0; i < files.length; i++) {
    var l = document.createElement('link')
    l.rel = 'preload'
    l.as = 'fetch'
    l.crossOrigin = 'anonymous'
    l.href = files[i]
    document.head.appendChild(l)
  }
})()
