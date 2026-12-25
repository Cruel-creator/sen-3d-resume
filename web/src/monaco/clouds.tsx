// A thin deck of fair-weather cloud high over the Riviera, drifting slowly in from the sea. One big plane at
// cloud height with a few octaves of value noise: lit warm on the side towards the low sun and violet-grey
// in its own shade, fading out towards the horizon so it never shimmers. Fewer octaves on the low tier.
import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { moodNow, SUN } from './mood'

const HEIGHT = 1900
const SIZE = 40000

const V = `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`

const F = (octaves: number) => `
uniform float uTime;
uniform vec3 uSun, uLit, uShade;
varying vec3 vW;
// integer hash: exact, so a cell corner gets the same value from every cell that shares it (float hashes
// round differently on each side at these coordinates and the noise turned faceted)
float h21(vec2 p) {
  uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  return float(n) * (1.0 / 4294967295.0);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); // quintic: no creases along the cell edges
  return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int k = 0; k < ${octaves}; k++) { s += a * vnoise(p); p = mat2(0.8, -0.6, 0.6, 0.8) * p * 2.03 + 17.1; a *= 0.5; }
  return s;
}
void main() {
  vec2 p = vW.xz / 2600.0 + vec2(uTime * 0.0035, uTime * 0.0012);
  // Slow deformation across the wind direction breaks up rigid scrolling.
  p += .033*vec2(sin(p.y*2.7+uTime*.019),cos(p.x*3.1-uTime*.014));
  float n = fbm(p);
  float cover = smoothstep(0.5, 0.78, n);
  if (cover < 0.01) discard;
  // a cheap sense of volume: sample a little towards the sun; thinner there means a lit edge
  float nS = fbm(p + normalize(uSun.xz + 1e-4) * 0.06);
  float lit = clamp(0.55 + (n - nS) * 2.5, 0.0, 1.0);
  float rim = max(0.0,n-nS)*(1.0-cover);
  vec3 col = mix(uShade, uLit, lit) + uLit*rim*.78;
  // round the sun the edges glow
  vec3 dir = normalize(vW - cameraPosition);
  col += uLit * 0.6 * pow(max(dot(dir, uSun), 0.0), 8.0) * (1.0 - cover);
  float far = length(vW.xz - cameraPosition.xz);
  float a = cover * 0.85 * (1.0 - smoothstep(6000.0, 17000.0, far));
  gl_FragColor = vec4(col, a);
}`

export default function Clouds({ tier }: { tier: 'high' | 'low' }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: V,
        fragmentShader: F(tier === 'high' ? 5 : 3),
        uniforms: {
          uTime: { value: 0 },
          uSun: { value: new THREE.Vector3() },
          uLit: { value: new THREE.Color() },
          uShade: { value: new THREE.Color() },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [tier],
  )
  useEffect(() => () => mat.dispose(), [mat])
  const a = useMemo(() => new THREE.Color(), [])
  useFrame((st, dt) => {
    const md = moodNow()
    const u = mat.uniforms
    u.uTime.value += dt
    u.uSun.value.copy(SUN)
    // sunlit tops take the sun's colour, lifted; the shade is the sky's own colour, dimmed
    u.uLit.value.set(md.sunColor).lerp(a.set('#ffffff'), 0.35).multiplyScalar(1.1)
    u.uShade.value.set(md.hemiSky).lerp(a.set(md.fog), 0.4).multiplyScalar(0.85)
    // keep the deck centred over the camera so it never ends
    const m = st.scene.getObjectByName('clouds')
    if (m) m.position.set(st.camera.position.x, HEIGHT, st.camera.position.z)
  })
  return (
    <mesh name="clouds" rotation-x={-Math.PI / 2} position-y={HEIGHT} material={mat} renderOrder={-1} frustumCulled={false}>
      {/* subdivided: across one 40 km triangle the GPU's interpolation goes faceted */}
      <planeGeometry args={[SIZE, SIZE, 64, 64]} />
    </mesh>
  )
}
