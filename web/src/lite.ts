// Touch devices (phones, iPads — iPadOS reports itself as a Mac with touch points) get a lighter 3D render:
// no post-processing, 1× pixel ratio, smaller shadows and no second WebGL canvas for the grain. The full
// pipeline ran iOS Safari out of GPU memory as soon as the page scrolled, and it dropped the canvas (black).
export const LITE =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(pointer: coarse)').matches === true ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
    /iPhone|iPad|iPod|Android/i.test(navigator.userAgent))
