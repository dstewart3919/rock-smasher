// Rock smasher: viewport, parallax shading, tap-to-hit, fracture, export.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { TAAPass } from './taa.js';
import * as R from './rock.js';
import { makeChips, makeSparks, makeSounds } from './fx.js';
import { SKIES, makeSkyDome } from './sky.js';
import { makeRng } from '../vendor/dynamic-plants/core/rng.js';
import { makeZip } from '../vendor/dynamic-plants/core/zip.js';
import { png16 } from '../vendor/dynamic-plants/core/png.js';

const $ = (s) => document.querySelector(s);
const perp3 = (n) => Math.abs(n[0]) < .9 ? [0, -n[2], n[1]] : [n[2], 0, -n[0]], cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], normalize3 = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const sst = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
const coarse = matchMedia('(pointer:coarse)').matches;
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
let toastT = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200); }
const status = (s) => { $('#status').textContent = s; };

/* ---------- state ---------- */
const S = {
  type: 'boulder', form: 'boulder', curve: 1, seed: 7, size: 1.2, detail: coarse ? 32 : 44, facets: 9, cut: .55, sharp: .7, lumps: .35, rough: .45, elong: .25, flat: .2,
  preset: 'bgranite', texSeed: 7, texSize: coarse ? 1024 : 2048, par: {}, tile: .8, depth: .034, crack: .8, quality: coarse ? 1 : 2, shadows: true, relief: 1.8,
  gemcut: 'brilliant', table: .55, crown: .3, pav: .85, glen: 0, fire: .7, density: 2600, sky: 'day', orbit: true, orbitSpeed: 1, sunHeight: 50, halo: true, wet: 0, scatter: 16, tool: 'hammer', slowmo: false, perf: 'auto', taa: true, glow: 1.3, bloom: .9, clarity: .95, cglow: 0, power: .6, tough: 1, spread: 1, shards: 6, roughBreak: 1, grain: 1, sound: true, name: 'rock', atlas: coarse ? 1024 : 2048, pieces: true, lods: true, hulls: true, hullCount: 6, prefrac: true, batchN: 10,
};
const DETAIL0 = coarse ? 32 : 44;
const DEPTH_K = .38;                 // share of a material's flat-wall relief that suits a curved rock
const QUAL = [[4, 12], [6, 24], [10, 44]];
const CUBE_N = 512;

/* ---------- texture workers: the Parallax Texture Generator material library plus the rock materials in texworker.js ---------- */
const WN = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
const libUrl = new URL('./texworker.js', import.meta.url);
const pool = Array.from({ length: WN }, () => new Worker(libUrl));
const waits = new Map(); let jid = 0;
for (const w of pool) {
  w.onmessage = (e) => { const d = e.data, c = waits.get(d.id); if (!c) return; waits.delete(d.id); d.error ? c.rej(new Error(d.error)) : c.res(d); };
  w.onerror = (e) => { console.error(e); toast('Texture worker failed: ' + (e.message || 'unknown error')); };
}
function call(w, msg, tr = []) { return new Promise((res, rej) => { const id = ++jid; msg.id = id; waits.set(id, { res, rej }); w.postMessage(msg, tr); }); }
let PRESETS = [], CAVITY = {}, BIO_OF = {}, ROCKS = [];
const METAL = { bgold: 1, bpyrite: 1, bbismuth: 1, bstib: 1 };
const ICE = { bclear: 1, bglacier: 1, bfrost: 1, glacier: 1, fracturedice: 1, bquartz: 1, bamethyst: 1, bberyl: 1, bfluorite: 1, bselenite: 1, bgem: 1, crystals: 1, btourm: 1 };   // refracted
const EMIT = { bmagma: 1, bveins: 1, lava: 1 };                                    // glowing
const presetOf = (id) => PRESETS.find((p) => p.id === id);
function defaultsOf(p) { const o = {}; for (const a of p.p) o[a[0]] = a[5]; for (const a of p.sel || []) o[a[0]] = a[2][0][0]; return o; }

/* ---------- renderer and scene ---------- */
const canvas = $('#gl'), stage = $('#stage');
let renderer;
/* contact-hardening shadows: find how far the blocker is above the ground, then blur more the farther it is
   (sharp where a rock touches the ground, soft further out). Replaces three's PCF for the sun's shadow. */
{
  const PCSS = `
const vec2 PD[16] = vec2[16](vec2(-0.94, -0.40), vec2(0.95, -0.77), vec2(-0.09, -0.93), vec2(0.34, 0.29), vec2(-0.92, 0.46), vec2(-0.82, -0.88), vec2(-0.38, 0.28), vec2(0.97, 0.19),
  vec2(0.44, -0.82), vec2(0.54, 0.84), vec2(-0.26, -0.55), vec2(-0.27, 0.94), vec2(0.72, -0.26), vec2(0.04, 0.53), vec2(-0.58, -0.10), vec2(0.18, -0.30));
float pcssShadow(sampler2D sm, vec2 size, float bias, vec4 sc){
  sc.xyz /= sc.w; sc.z += bias;
  if(sc.x < 0.0 || sc.x > 1.0 || sc.y < 0.0 || sc.y > 1.0 || sc.z > 1.0) return 1.0;
  vec2 tx = 1.0 / size; float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832; mat2 rot = mat2(cos(a), sin(a), -sin(a), cos(a));
  float zs = 0.0, n = 0.0;
  for(int i = 0; i < 16; i++){ float z = unpackRGBAToDepth(texture2D(sm, sc.xy + rot * PD[i] * 18.0 * tx)); if(z < sc.z){ zs += z; n += 1.0; } }
  if(n < 0.5) return 1.0;
  float pen = clamp((sc.z - zs / n) * 150.0 * size.x / 2048.0, 1.2, 20.0), lit = 0.0;
  for(int i = 0; i < 16; i++) lit += step(sc.z, unpackRGBAToDepth(texture2D(sm, sc.xy + rot * PD[i] * pen * tx)));
  return lit / 16.0;
}
`;
  const head = 'float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowBias, float shadowRadius, vec4 shadowCoord ) {';
  const c = THREE.ShaderChunk.shadowmap_pars_fragment;
  if (c.includes(head)) THREE.ShaderChunk.shadowmap_pars_fragment = c.replace(head, PCSS + head.replace('{', '{ return pcssShadow( shadowMap, shadowMapSize, shadowBias, shadowCoord ); }') + '\nfloat getShadowPCF( sampler2D shadowMap, vec2 shadowMapSize, float shadowBias, float shadowRadius, vec4 shadowCoord ) {');
}
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { $('#stats').textContent = 'WebGL 2 is not available in this browser.'; throw e; }
renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.5 : 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;   // redrawn only when something that casts shadows moved
const BG = 0x1b1d20;
renderer.setClearColor(BG);
const scene = new THREE.Scene(); scene.fog = new THREE.Fog(BG, 9, 26);
const camera = new THREE.PerspectiveCamera(40, 1, .05, 120); camera.position.set(2.3, 1.5, 2.6);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.target.set(0, .45, 0); controls.maxPolarAngle = Math.PI * .49; controls.minDistance = .5; controls.maxDistance = 40;
/* dirty: draw a frame. shadowDirty: the shadow map must be redrawn too (camera moves alone don't need it) */
let dirty = true, shadowDirty = true; const inval = () => { dirty = true; shadowDirty = true; };
const shadowSun = new THREE.Vector3();
controls.addEventListener('change', () => placeSun());
const SUN = new THREE.Vector3(3.2, 6, 2.6).normalize();
const sun = new THREE.DirectionalLight(0xfff0dc, 2.6); sun.position.copy(SUN).multiplyScalar(8); sun.castShadow = true;
sun.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048); sun.shadow.bias = -.0006;
Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: .5, far: 20 }); sun.shadow.camera.updateProjectionMatrix();
const hemi = new THREE.HemisphereLight(0xaab4c4, 0x2a2622, .9); scene.add(sun, hemi);
const sky = makeSkyDome(scene), torch = new THREE.PointLight(0xff9a50, 0, 0, 2); scene.add(torch);
const lin = (c) => new THREE.Color(c[0], c[1], c[2]);
function applySky() {
  const k = SKIES[S.sky] || SKIES.day; SUN.set(...k.sun).normalize(); sunAz = Math.atan2(SUN.z, SUN.x); presetEl = Math.asin(SUN.y);
  U.sunCol.value.copy(lin(k.sunCol)).multiplyScalar(SUNK); U.skyTop.value.copy(lin(k.top)); U.skyHor.value.copy(lin(k.hor)); U.skyLow.value.copy(lin(k.low)); U.ambient.value = k.amb * AMB;
  sky.u.top.value.copy(lin(k.top)); sky.u.hor.value.copy(lin(k.hor)); sky.u.low.value.copy(lin(k.low)); sky.u.sunDir.value.copy(SUN); sky.u.sunCol.value.copy(lin(k.sunCol)); sky.u.stars.value = k.stars; sky.u.cave.value = S.sky === 'cave' ? 1 : 0;
  const sc = lin(k.sunCol), mx = Math.max(sc.r, sc.g, sc.b); sun.color.setRGB(sc.r / mx, sc.g / mx, sc.b / mx); sun.intensity = mx * 1.2 * SUNK;
  hemi.color.copy(lin(k.top)).multiplyScalar(2.2); hemi.groundColor.copy(lin(k.low)).multiplyScalar(1.5); hemi.intensity = .9 * k.amb * AMB;
  scene.fog.color.copy(lin(k.hor)); renderer.setClearColor(scene.fog.color); ground.material.color.set(k.ground); torchOn = k.torch;
  haloMat.color.copy(lin(k.sunCol)).multiplyScalar(S.sky === 'cave' ? 0 : .55); placeSun();
}
let torchOn = 0;
const AMB = .85;   // overall ambient (sky fill) level
const SUNK = .8;   // overall sun strength
/* the sun circles high overhead; a small glowing halo marks where it is */
let sunAz = 0, presetEl = 1;
function haloTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.1, 'rgba(255,255,255,.95)'); r.addColorStop(.16, 'rgba(255,240,210,.45)');
  r.addColorStop(.4, 'rgba(255,225,180,.12)'); r.addColorStop(.66, 'rgba(255,225,190,.05)'); r.addColorStop(.72, 'rgba(255,235,210,.14)'); r.addColorStop(.78, 'rgba(255,225,190,.03)'); r.addColorStop(1, 'rgba(255,220,180,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const haloMat = new THREE.SpriteMaterial({ map: haloTex(), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true, sizeAttenuation: false });
const halo = new THREE.Sprite(haloMat); halo.renderOrder = 2; scene.add(halo);
function placeSun() {
  const el = S.orbit ? S.sunHeight * Math.PI / 180 : presetEl, ce = Math.cos(el);
  SUN.set(Math.cos(sunAz) * ce, Math.sin(el), Math.sin(sunAz) * ce);
  sky.u.sunDir.value.copy(SUN); sun.position.copy(SUN).multiplyScalar(Math.max(8, 2.5 * S.size));
  // the halo rides a ring just above the rock, in the sun's direction, so it stays in view
  const r = 1.3 * S.size + 1.2; halo.position.set(Math.cos(sunAz) * r, controls.target.y + .5 * S.size + .35, Math.sin(sunAz) * r); halo.scale.setScalar(.11);   // fixed size on screen, so it stays small even when it swings near the camera halo.visible = S.halo && S.sky !== 'cave';
  // fade it out while it swings between the camera and the rock, so it never covers the rock
  const cx = camera.position.x - controls.target.x, cz = camera.position.z - controls.target.z, front = (Math.cos(sunAz) * cx + Math.sin(sunAz) * cz) / (Math.hypot(cx, cz) || 1);
  haloMat.opacity = 1 - THREE.MathUtils.smoothstep(front, .15, .6);
  // the orbiting sun only redraws the shadow map once it has moved a little (about 0.4°), not every frame
  if (shadowSun.dot(SUN) < .99997) { shadowSun.copy(SUN); shadowDirty = true; } else sun.position.copy(shadowSun).multiplyScalar(Math.max(8, 2.5 * S.size));
  dirty = true;
}
// ground: fine gravel speckle, so the floor has detail (and ice has something to bend)
function groundTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), rnd = makeRng(17);
  g.fillStyle = '#3d3f42'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) { const x = rnd() * 256, y = rnd() * 256, r = .6 + rnd() * rnd() * 3.2, v = 40 + rnd() * 50 | 0; g.fillStyle = `rgb(${v},${v + 1},${v + 3})`; for (const [dx, dy] of [[0, 0], [256, 0], [-256, 0], [0, 256], [0, -256]]) { g.beginPath(); g.arc(x + dx, y + dy, r, 0, 6.283); g.fill(); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 30); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: groundTex(), roughness: 1 }));
ground.receiveShadow = true; scene.add(ground);

/* ---------- rock shader: triplanar parallax occlusion mapping ----------
   The POM core (layer march, crossing interpolation, soft self-shadow, mip fade) is the Parallax Texture
   Generator's. Here it runs once per projection axis in rock space, and the height it marches is the
   material height minus the crack depth read from a damage cube map, so cracks get real parallax. */
const VS = `attribute float inner; attribute vec3 par;
uniform vec3 sunDir, torchPos;
varying vec3 vRest, vPar, vNrm, vViewO, vSunO, vUpO, vMX, vMY, vMZ, vTorchO; varying float vInner;
void main(){
  vRest = position; vPar = par; vNrm = normal; vInner = inner;
  vec4 wp = modelMatrix * vec4(position, 1.0); mat3 Rm = mat3(modelMatrix); vMX = Rm[0]; vMY = Rm[1]; vMZ = Rm[2];
  vViewO = (cameraPosition - wp.xyz) * Rm; vSunO = sunDir * Rm; vUpO = vec3(0.0, 1.0, 0.0) * Rm; vTorchO = (torchPos - wp.xyz) * Rm;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
/* grain that runs through the stone: veins, layers or mineral specks as a 3D pattern of the rock's own coordinates,
   so a break face shows the same veins as the outside, lining up across the edge */
const GRAIN_GLSL = `
uniform float grainType, grainK, grainScale, grainOuter; uniform vec3 grainCol, grainAxis;
float gh31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float gvn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gh31(i), gh31(i + vec3(1, 0, 0)), f.x), mix(gh31(i + vec3(0, 1, 0)), gh31(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(gh31(i + vec3(0, 0, 1)), gh31(i + vec3(1, 0, 1)), f.x), mix(gh31(i + vec3(0, 1, 1)), gh31(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float gfb(vec3 p){ return gvn(p) * 0.5 + gvn(p * 2.03 + 3.1) * 0.25 + gvn(p * 4.01 - 1.7) * 0.125; }
vec3 grainMix(vec3 alb, vec3 p, float w){
  w *= grainK; if(grainType < 0.5 || w <= 0.0) return alb;
  p *= grainScale; float l = dot(alb, vec3(0.3, 0.55, 0.15));
  if(grainType < 1.5){   // veins: thin wandering lines, a few fainter cross veins
    float n = gfb(p * 1.3), v = abs(sin(dot(p, grainAxis) * 2.0 + n * 6.5)), v2 = abs(sin(dot(p, grainAxis.yzx) * 3.1 + gfb(p * 2.2 + 9.0) * 5.0));
    return mix(alb, grainCol, clamp(pow(1.0 - v, 14.0) + 0.45 * pow(1.0 - v2, 22.0), 0.0, 1.0) * w);
  }
  if(grainType < 2.5){   // layers: bands of lighter and darker stone with thin dark partings
    float t = dot(p, grainAxis) * 2.2 + gfb(p * 0.8) * 0.9, b = 0.5 + 0.5 * sin(t * 6.2832) * (0.6 + 0.4 * gvn(vec3(t * 3.0, 0.5, 0.5)));
    vec3 c = alb * mix(0.8, 1.16, b); return mix(alb, mix(c, grainCol, smoothstep(0.9, 0.98, fract(t)) * 0.6), w);
  }
  float n = gvn(p * 9.0), m = gvn(p * 9.0 + 17.3);   // specks: dark and light mineral grains
  vec3 c = mix(alb, grainCol, smoothstep(0.7, 0.8, n)); c = mix(c, vec3(l) * 1.25 + 0.08, smoothstep(0.76, 0.86, m) * 0.7);
  return mix(alb, c, w);
}
`;
const FS = `uniform sampler2D albMap, nrmMap, matMap, hMap; uniform samplerCube dmgMap;
uniform float flatTex, relief, tile, depth, crackK, minL, maxL, softK, texSize, lodLo, ambient, metal, ice, ior, emK, heat, cglow; uniform bool shadowsOn; uniform vec3 sunCol, freshCol, iceTint, matrixCol;
uniform sampler2D emMap, sceneTex; uniform vec2 res;
uniform vec3 skyTop, skyHor, skyLow, torchCol; uniform float wet, gemK, fire, hueShift;
// hue rotation (YIQ), so scattered gems can each have their own colour from one texture
vec3 hrot(vec3 c, float a){ if(a == 0.0) return c; mat3 toY = mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312), toR = mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703); vec3 y = toY * c; float cs = cos(a), sn = sin(a); y.yz = vec2(y.y * cs - y.z * sn, y.y * sn + y.z * cs); return max(toR * y, 0.0); }
// what the sky and sun look like in a direction (rock space), for gem brilliance
vec3 envSky(vec3 d, vec3 up){ float u = dot(d, up); return mix(skyLow, mix(skyHor, skyTop, smoothstep(0.0, 0.9, u)), smoothstep(-0.25, 0.15, u)); }
vec3 envSun(vec3 d, vec3 L){ float k = max(dot(d, L), 0.0); return sunCol * (pow(k, 300.0) * 8.0 + pow(k, 40.0) * 0.08); }
varying vec3 vRest, vPar, vNrm, vViewO, vSunO, vUpO, vMX, vMY, vMZ, vTorchO; varying float vInner;
vec2 gX, gY, uv0; float D, fadeK; vec3 cT, cB, jRx, jRy, jQx, jQy; float jE, jF, jG, jDet;
// a step along the surface in rock space, expressed in crack space (the undeformed rock), from screen derivatives
vec3 toCrack(vec3 t){ float a = dot(jRx, t), b = dot(jRy, t); return ((jG * a - jF * b) * jQx + (jE * b - jF * a) * jQy) / jDet; }
${GRAIN_GLSL}
float crackProfile(float v){ return smoothstep(0.3, 0.6, v); }   // crack map holds a distance ramp; cut it at a level for a crisp edge
float crackAt(vec2 uv){ vec2 d = (uv - uv0) / tile; vec2 c = textureLod(dmgMap, vPar + cT * d.x + cB * d.y, 0.0).rg; return crackProfile(vInner > 0.75 ? c.g : c.r); }
float hgt(vec2 uv){ float base = flatTex > 0.5 ? 1.0 : textureGrad(hMap, uv, gX, gY).r; return max(base - crackK * crackAt(uv), 0.0); }   // polished gems: flat surface, cracks still cut in
void pomSetup(){ float lod = log2(max(length(gX), length(gY)) * texSize); fadeK = 1.0 - smoothstep(lodLo, lodLo + 1.5, lod); D = depth * fadeK * (vInner > 0.75 ? 1.8 : 1.0); }
vec2 parallax(vec2 uv, vec3 V, out float dHit){
  dHit = 1.0 - hgt(uv);
#ifdef LITE
  return uv;   // small on screen: plain textured shading, no ray march
#endif
  if(D < 1e-4) return uv;
  // layer count is continuous (no floor), so it never jumps from one pixel to the next
  float n = max(2.0, mix(maxL, minL, clamp(V.z, 0.0, 1.0)) * mix(0.3, 1.0, fadeK));
  float ld = 1.0 / n; vec2 dUV = V.xy / max(V.z, 0.22) * D / n;
  vec2 c = uv; float cur = 0.0; float d = dHit;
  for(int i = 0; i < 64; i++){ if(cur >= d || float(i) >= n) break; c -= dUV; d = 1.0 - hgt(c); cur += ld; }
  // refine the hit between the last two layers by bisection, then a final linear step:
  // removes the stair-step bands at grazing angles for 5 extra lookups
  vec2 a = c + dUV, b = c; float ca = cur - ld, cb = cur;
  for(int k = 0; k < 5; k++){ vec2 m = (a + b) * 0.5; float cm = (ca + cb) * 0.5; if(1.0 - hgt(m) > cm){ a = m; ca = cm; } else { b = m; cb = cm; } }
  float da = (1.0 - hgt(a)) - ca, db = (1.0 - hgt(b)) - cb;
  float w = clamp(da / (da - db + 1e-6), 0.0, 1.0); dHit = mix(ca, cb, w); return mix(a, b, w);
}
float pomShadow(vec2 uv, float h0, vec3 L){
  if(L.z <= 0.0) return 0.0;
#ifdef LITE
  return 1.0;
#endif
  if(D < 1e-4) return 1.0;
  float n = floor((8.0 + 10.0 * (1.0 - L.z)) * mix(0.4, 1.0, fadeK)); float dh = (1.0 - h0) / n; if(dh < 1e-4) return 1.0;
  vec2 duv = L.xy / max(L.z, 0.22) * D * dh; vec2 p = uv + duv; float hh = h0 + dh; float s = 0.0;
  for(int i = 0; i < 20; i++){ if(float(i) >= n || s >= 1.0) break; float diff = hgt(p) - hh; if(diff > 0.0) s = max(s, diff * softK * (1.0 - float(i) / n)); p += duv; hh += dh; }
  return 1.0 - clamp(s, 0.0, 1.0);
}
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
void main(){
  vec3 N = normalize(vNrm), V = normalize(vViewO), L = normalize(vSunO), up = normalize(vUpO);
  jRx = dFdx(vRest); jRy = dFdy(vRest); jQx = dFdx(vPar); jQy = dFdy(vPar); jE = dot(jRx, jRx); jF = dot(jRx, jRy); jG = dot(jRy, jRy); jDet = max(jE * jG - jF * jF, 1e-18);
  vec3 dpx = jRx * tile, dpy = jRy * tile;
  vec3 w = pow(abs(N), vec3(6.0)); w /= (w.x + w.y + w.z);
  vec3 alb = vec3(0.0), nrm = vec3(0.0), em = vec3(0.0); float ao = 0.0, rough = 0.0, sh = 0.0, shW = 0.0, ck = 0.0, wsum = 0.0;
  for(int a = 0; a < 3; a++){
    float wa = a == 0 ? w.x : (a == 1 ? w.y : w.z); if(wa < 0.06) continue;
    vec3 T, B; float s;
    if(a == 0){ s = N.x < 0.0 ? -1.0 : 1.0; T = vec3(0.0, 0.0, -s); B = vec3(0.0, 1.0, 0.0); }
    else if(a == 1){ s = N.y < 0.0 ? -1.0 : 1.0; T = vec3(s, 0.0, 0.0); B = vec3(0.0, 0.0, -1.0); }
    else { s = N.z < 0.0 ? -1.0 : 1.0; T = vec3(s, 0.0, 0.0); B = vec3(0.0, 1.0, 0.0); }
    uv0 = vec2(dot(vRest, T), dot(vRest, B)) * tile + vec2(0.37, 0.61) * float(a);
    gX = vec2(dot(dpx, T), dot(dpx, B)); gY = vec2(dot(dpy, T), dot(dpy, B)); cT = toCrack(T); cB = toCrack(B); pomSetup();
    vec3 Tp = normalize(T - N * dot(N, T)), Bp = normalize(B - N * dot(N, B));
    vec3 Vt = normalize(vec3(dot(V, Tp), dot(V, Bp), max(dot(V, N), 0.05)));
    float dHit; vec2 uv = parallax(uv0, Vt, dHit);
    alb += wa * textureGrad(albMap, uv, gX, gY).rgb; if(emK > 0.0) em += wa * textureGrad(emMap, uv, gX, gY).rgb;
    vec3 nt = flatTex > 0.5 ? vec3(0.0, 0.0, 1.0) : textureGrad(nrmMap, uv, gX, gY).xyz * 2.0 - 1.0;
    // crack walls bend the normal too, so cracks catch and lose the light like real grooves
    float c0 = crackAt(uv), cgx = crackAt(uv + vec2(0.006, 0.0)) - c0, cgy = crackAt(uv + vec2(0.0, 0.006)) - c0;
    nrm += wa * normalize(normalize(Tp * nt.x + Bp * nt.y + N * nt.z) + (Tp * cgx + Bp * cgy) * (crackK * D / 0.006));
    vec2 mt = textureGrad(matMap, uv, gX, gY).rg; ao += wa * mt.r; rough += wa * mt.g;
    ck += wa * c0; wsum += wa;
    if(shadowsOn && wa > 0.3){ vec3 Lt = vec3(dot(L, Tp), dot(L, Bp), dot(L, N)); sh += wa * pomShadow(uv, 1.0 - dHit, normalize(Lt)); shW += wa; }
  }
  alb /= wsum; em /= wsum; ao /= wsum; rough /= wsum; ck /= wsum; sh = shW > 0.0 ? sh / shW : 1.0;
  alb = grainMix(alb, vPar, vInner > 0.75 ? 1.0 : (vInner > 0.25 ? 0.0 : grainOuter));   // inner .5 is the plain rock matrix under crystals
  alb = hrot(alb, hueShift); vec3 tintC = hrot(iceTint, hueShift);
  vec3 Nn = normalize(nrm); Nn = normalize(N + (Nn - N) * relief);   // relief: how strongly the surface detail catches the light (on gems only the cracks have any)
  // wet stone: darker, glossier, and water settles in the crevices
  float wk = wet * (0.65 + 0.35 * (1.0 - ao)) * (1.0 - step(0.75, vInner) * 0.5);
  alb *= mix(1.0, 0.3, wk); rough = mix(rough, 0.06, wk * 0.95); Nn = normalize(mix(Nn, N, wk * (1.0 - ao) * 0.9));
  if(vInner > 0.75){ float l = dot(alb, vec3(0.3, 0.55, 0.15)), fl = dot(freshCol, vec3(0.3, 0.55, 0.15)); alb = mix(alb, freshCol * l / max(fl, 1e-3), 0.45) * 1.15; rough = min(1.0, rough + 0.05); }
  float cs = smoothstep(0.04, 0.5, ck);
  // clear ice: dark saturated albedo lets light through; cracks in ice scatter white instead of going dark
  // rock matrix that crystals grow from (inner = 0.5): plain dull rock, never clear, never metal
  float mtx = smoothstep(0.2, 0.45, vInner) * (1.0 - step(0.75, vInner));
  alb = mix(alb, matrixCol * (0.35 + 0.45 * ao), mtx); rough = mix(rough, 0.9, mtx);
  float clarity = ice * (1.0 - smoothstep(0.28, 0.7, dot(alb, vec3(0.3, 0.55, 0.15)))) * (1.0 - mtx);
  if(heat > 0.0 && vInner > 0.75) alb = alb * 0.3 + vec3(0.02, 0.015, 0.012);   // broken lava: dark rock, glowing from within
  if(ice > 0.0 && vInner > 0.75){ alb = mix(alb, iceTint * 0.2, 0.7); clarity = ice * 0.9; rough = 0.08; }
  alb = mix(alb * mix(1.0, 0.22, cs), mix(vec3(0.85, 0.91, 0.97), tintC * 0.1 + 0.05, flatTex), cs * step(0.001, ice)); /* on a gem a crack is a frosted groove, so its walls show light and shade */ clarity *= 1.0 - cs; ao *= mix(1.0, 0.55, cs * (1.0 - step(0.001, ice)));
  if(gemK > 0.0) clarity = ice * (1.0 - cs) * (1.0 - mtx);   // a cut gem is clear all through; cracks still cloud it
  if(ice > 0.0) rough = mix(rough, 0.04, clarity);
  float NdL = max(dot(Nn, L), 0.0) * smoothstep(-0.15, 0.2, dot(N, L));
  vec3 H = normalize(L + V); float NdH = max(dot(Nn, H), 0.0), NdV = max(dot(Nn, V), 0.0);
  float sp = mix(4.0, 900.0, pow(1.0 - rough, 3.0));
  float mtl = metal * (1.0 - mtx); vec3 F0 = mix(vec3(0.04), alb, mtl), fr = F0 + (1.0 - F0) * pow(1.0 - NdV, 5.0), dif = alb * (1.0 - mtl);
  vec3 spec = pow(NdH, sp) * (sp + 8.0) / 25.0 * fr * (1.0 - rough * 0.85);
  float upk = dot(Nn, up) * 0.5 + 0.5;
  vec3 amb = mix(skyLow, skyTop * 1.6 + skyHor * 0.4, upk) * ambient;
  vec3 Rv = reflect(-V, Nn); float ru = dot(Rv, up);
  vec3 env = mix(skyLow * 0.7, mix(skyHor, skyTop, smoothstep(0.0, 0.9, ru)), smoothstep(-0.25, 0.15, ru)) + sunCol * 0.25 * pow(max(dot(Rv, L), 0.0), mix(6.0, 60.0, 1.0 - rough));
  vec3 refl = env * fr * mix(pow(1.0 - rough, 2.0), 1.0 - rough * 0.55, mtl) * ao;
  vec3 col = dif * (amb + 0.14 * NdV) * ao + (dif * NdL + spec) * sh * sunCol + refl;
  if(dot(torchCol, torchCol) > 0.0){ float td = length(vTorchO); vec3 Lt = vTorchO / td; float a = 1.0 / (1.0 + td * td); vec3 Ht = normalize(Lt + V);
    col += (dif * max(dot(Nn, Lt), 0.0) + pow(max(dot(Nn, Ht), 0.0), sp) * (sp + 8.0) / 25.0 * fr * (1.0 - rough * 0.85)) * torchCol * a; }
  vec3 outc = aces(col * 1.1);
  if(clarity > 0.0){
    // refraction: bend the view ray through the surface and read the scene behind the ice
    vec3 Nv = normalize((viewMatrix * vec4(mat3(vMX, vMY, vMZ) * Nn, 0.0)).xyz);
    vec3 rd = refract(vec3(0.0, 0.0, -1.0), Nv, 1.0 / ior);
    float thick = 0.35 + 0.65 * (1.0 - max(dot(N, V), 0.0));
    vec2 suv = gl_FragCoord.xy / res, off = rd.xy * 0.2 * thick, bl = vec2(rough * 0.012 + 0.0015);
    vec3 tr = 0.25 * (texture2D(sceneTex, suv + off + bl).rgb + texture2D(sceneTex, suv + off - bl).rgb + texture2D(sceneTex, suv + off + vec2(bl.x, -bl.y)).rgb + texture2D(sceneTex, suv + off - vec2(bl.x, -bl.y)).rgb);
    vec3 absorb = mix(vec3(1.0), tintC, 0.4 + 0.4 * thick) * 1.35;
    float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
    vec3 top = aces((spec * sh * sunCol + env * F * ao) * 1.1);
    vec3 scatter = tintC * tintC * amb * 0.12;   // light bouncing around inside the ice
    outc = mix(outc, (tr * absorb + scatter) * (1.0 - F) + top, clarity);
    if(gemK > 0.0){
      // brilliance: light enters a facet, bounces off a back facet and comes out again. Fire: each colour bends a little differently.
      vec3 Nf = N, Nq = floor(Nf * 24.0 + 0.5) / 24.0, h3 = fract(sin(vec3(dot(Nq, vec3(12.9, 78.2, 37.7)), dot(Nq, vec3(39.3, 11.1, 83.1)), dot(Nq, vec3(73.1, 52.2, 9.4)))) * 43758.5453);   // one choice per facet: hash a rounded normal
      vec3 rin = refract(-V, Nf, 1.0 / 2.0), Nb = normalize(-Nf + (h3 - 0.5) * 1.7), rb = reflect(rin, Nb), sd = normalize(cross(Nb, Nf) + 1e-4);
      vec3 base = normalize(rb + Nf * 0.6), bR = normalize(base - sd * fire * 0.09), bB = normalize(base + sd * fire * 0.09);
      // what each bounced ray sees: the sky plus soft studio-style light bands, so facets flash and grade like a lit gem
      vec3 sideL = normalize(cross(up, L) + up * 0.35);
      #define GLIGHT(d) (smoothstep(0.5, 0.95, dot(d, up)) * 0.9 + smoothstep(0.85, 0.99, dot(d, L)) * 1.3 + smoothstep(0.72, 0.95, dot(d, sideL)) * 0.7 + smoothstep(0.78, 0.97, dot(d, -sideL)) * 0.4)
      vec3 lit = vec3(GLIGHT(bR), GLIGHT(base), GLIGHT(bB));
      vec3 gt = pow(tintC, vec3(2.4)), body = (envSky(base, up) * 1.1 + lit * 0.45) * gt + gt * 0.03;
      vec3 sparkle = vec3(envSun(bR, L).r, envSun(base, L).g, envSun(bB, L).b) + lit * lit * 0.025;   // bright flashes stay nearly white, split by fire
      outc = mix(outc, body * (1.0 - F) + sparkle * (1.0 - F) + top * 0.7, clarity * gemK);
    }
  }
  // emissive layer, added after tone mapping so it can go above 1 and drive the bloom
  vec3 hot = vec3(1.0, 0.3, 0.04);
  outc += pow(iceTint, vec3(3.0)) * clarity * cglow * (0.6 + 1.4 * (1.0 - NdV));   // glowing crystals
  outc += em * emK + heat * emK * (cs * hot * 1.4 + (vInner > 0.75 ? hot * 0.22 * (0.4 + 0.6 * ao) : vec3(0.0)));
  gl_FragColor = vec4(outc, 1.0);
}`;
const U = {
  albMap: { value: null }, nrmMap: { value: null }, matMap: { value: null }, hMap: { value: null }, dmgMap: { value: null },
  tile: { value: 1 }, depth: { value: .06 }, crackK: { value: .8 }, minL: { value: 6 }, maxL: { value: 24 }, softK: { value: 22 }, relief: { value: 1.8 }, flatTex: { value: 0 }, grainType: { value: 0 }, grainK: { value: 1 }, grainScale: { value: 3 }, grainOuter: { value: .45 }, grainCol: { value: new THREE.Color() }, grainAxis: { value: new THREE.Vector3(0, 1, 0) }, texSize: { value: 512 }, lodLo: { value: 4.5 },
  ambient: { value: 1 }, metal: { value: 0 }, ice: { value: 0 }, ior: { value: 1.31 }, emK: { value: 0 }, heat: { value: 0 }, iceTint: { value: new THREE.Color(.55, .82, .95) }, skyTop: { value: new THREE.Color() }, skyHor: { value: new THREE.Color() }, skyLow: { value: new THREE.Color() }, torchPos: { value: new THREE.Vector3() }, torchCol: { value: new THREE.Color(0, 0, 0) }, wet: { value: 0 }, gemK: { value: 0 }, fire: { value: .7 }, hueShift: { value: 0 }, matrixCol: { value: new THREE.Color().setRGB(.3, .28, .26, THREE.SRGBColorSpace) }, cglow: { value: 0 },
  emMap: { value: null }, sceneTex: { value: null }, res: { value: new THREE.Vector2(1, 1) }, shadowsOn: { value: true }, sunDir: { value: SUN }, sunCol: { value: new THREE.Color(2.15, 1.95, 1.7) }, freshCol: { value: new THREE.Color(.4, .4, .4) },
};
const rockMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: FS }); rockMat.visible = false;   // shown once the first maps are built
function syncUniforms() {
  U.tile.value = 1 / S.tile; U.depth.value = S.form === "gem" ? Math.max(S.depth, .03) : S.depth; U.flatTex.value = S.form === "gem" ? 1 : 0; /* polished facets stay flat; only cracks sink in */ U.relief.value = S.relief; U.crackK.value = S.crack; U.minL.value = QUAL[S.quality][0]; U.maxL.value = QUAL[S.quality][1]; U.shadowsOn.value = S.shadows; inval();
}

/* ---------- damage cube map (cracks): R = weathered outer surface, G = fracture faces ---------- */
const dmgFaces = Array.from({ length: 6 }, () => new Uint8Array(CUBE_N * CUBE_N * 2));
const dmgTex = new THREE.CubeTexture(dmgFaces.map((d) => { const t = new THREE.DataTexture(d, CUBE_N, CUBE_N, THREE.RGFormat, THREE.UnsignedByteType); return t; }));
dmgTex.format = THREE.RGFormat; dmgTex.type = THREE.UnsignedByteType; dmgTex.minFilter = dmgTex.magFilter = THREE.LinearFilter; dmgTex.generateMipmaps = false; dmgTex.unpackAlignment = 1; dmgTex.needsUpdate = true;
U.dmgMap.value = dmgTex;
// each rock owns a damage map; the main rock's is large, scattered rocks get small ones
function makeDamage(N) { const faces = Array.from({ length: 6 }, () => new Uint8Array(N * N * 2)), tex = new THREE.CubeTexture(faces.map((d) => new THREE.DataTexture(d, N, N, THREE.RGFormat, THREE.UnsignedByteType))); tex.format = THREE.RGFormat; tex.type = THREE.UnsignedByteType; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.unpackAlignment = 1; tex.needsUpdate = true; return { faces, tex, N }; }
const rock0 = { faces: dmgFaces, tex: dmgTex, N: CUBE_N, vol0: 1, mat: rockMat }; let scatterRocks = [];
function clearDamage() { for (const f of dmgFaces) f.fill(0); dmgTex.needsUpdate = true; }

/* ---------- material maps ---------- */
let M = null;
function texRGBA(d, N, srgb) { const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }
function texH(lv, N) { const t = new THREE.DataTexture(lv[0], N, N, THREE.RedFormat, THREE.HalfFloatType); t.mipmaps = lv.map((d, k) => ({ data: d, width: Math.max(1, N >> k), height: Math.max(1, N >> k) })); t.generateMipmaps = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t; }
function flipRGBA(src, N) { const o = new Uint8Array(N * N * 4), r = N * 4; for (let y = 0; y < N; y++) o.set(src.subarray(y * r, y * r + r), (N - 1 - y) * r); return o; }
function setTex(k, t) { const o = U[k].value; U[k].value = t; if (o) o.dispose(); }
function norm01(h) { let lo = 1e9, hi = -1e9; for (let i = 0; i < h.length; i++) { const x = h[i]; if (x < lo) lo = x; if (x > hi) hi = x; } const k = hi > lo ? 1 / (hi - lo) : 1; for (let i = 0; i < h.length; i++) h[i] = (h[i] - lo) * k; }
async function generateMaps(N, snap, cancelled = () => false) {
  // rows are handed out in chunks to whichever worker is free; big sizes use small chunks so a newer request can cut in
  const k = N <= 128 ? 1 : N >= 1024 ? pool.length * 4 : pool.length, step = Math.ceil(N / k), parts = []; let next = 0, stop = false;
  await Promise.all(pool.map(async (w) => { while (!stop && next < k) { if (cancelled()) { stop = true; break; } const y0 = next++ * step, y1 = Math.min(N, y0 + step); if (y0 >= N) break; parts.push([y0, await call(w, { type: 'gen', preset: snap.preset, P: snap.P, seed: snap.seed, N, y0, y1 })]); } }));
  if (stop || cancelled()) return null;
  const m = { N, alb: new Float32Array(N * N * 3), h: new Float32Array(N * N), r: new Float32Array(N * N) };
  for (const [y0, d] of parts) { m.alb.set(d.alb, y0 * N * 3); m.h.set(d.h, y0 * N); m.r.set(d.r, y0 * N); }
  norm01(m.h);
  const post = await call(pool[0], { type: 'post', h: m.h.slice(), N, D: .05, nup: false });
  m.occ = post.occ; m.nrm = post.nrm; m.mips = post.mips;
  const cav = CAVITY[BIO_OF[snap.preset]] || 0;
  if (cav > 0) { const kk = 2.2 * cav; for (let i = 0; i < N * N; i++) { const f = 1 - Math.min(.55, m.occ[i] * kk); m.alb[i * 3] *= f; m.alb[i * 3 + 1] *= f; m.alb[i * 3 + 2] *= f; } }
  return m;
}
function applyMaps(m) {
  M = m; const N = m.N, a = new Uint8Array(N * N * 4), mt = new Uint8Array(N * N * 4); let r = 0, g = 0, b = 0;
  for (let i = 0; i < N * N; i++) {
    const x = cl(m.alb[i * 3], 0, 1), y = cl(m.alb[i * 3 + 1], 0, 1), z = cl(m.alb[i * 3 + 2], 0, 1); r += x; g += y; b += z;
    a[i * 4] = x * 255; a[i * 4 + 1] = y * 255; a[i * 4 + 2] = z * 255; a[i * 4 + 3] = 255;
    mt[i * 4] = cl(1 - m.occ[i] * 2.2, 0, 1) * 255; mt[i * 4 + 1] = cl(m.r[i], 0, 1) * 255; mt[i * 4 + 3] = 255;
  }
  const n = N * N; M.avg = [r / n, g / n, b / n]; syncGrain();
  U.freshCol.value.setRGB(Math.pow(r / n, 2.2), Math.pow(g / n, 2.2), Math.pow(b / n, 2.2));
  setTex('albMap', texRGBA(flipRGBA(a, N), N, true)); setTex('hMap', texH(m.mips, N)); setTex('nrmMap', texRGBA(flipRGBA(m.nrm, N), N, false)); setTex('matMap', texRGBA(flipRGBA(mt, N), N, false));
  U.texSize.value = N; M.mips = null; rockMat.visible = true; M.tileA = a; M.tileN = m.nrm;   // kept for textured fracture faces in exports
  // emissive layer: the molten (bright orange to yellow) parts of glowing materials
  M.emissive = !!m.emit; M.ice = !!m.ice;
  if (m.emit) { const e = new Uint8Array(N * N * 4); for (let i = 0; i < N * N; i++) { const r = a[i * 4] / 255, b = a[i * 4 + 2] / 255, k = sst(.25, .6, r - b) * sst(.5, .85, r); e[i * 4] = a[i * 4] * k; e[i * 4 + 1] = a[i * 4 + 1] * k; e[i * 4 + 2] = a[i * 4 + 2] * k; e[i * 4 + 3] = 255; } setTex('emMap', texRGBA(flipRGBA(e, N), N, true)); }
  if (m.ice) { const mx = Math.max(M.avg[0], M.avg[1], M.avg[2], .01); U.iceTint.value.setRGB(cl(.35 + .65 * M.avg[0] / mx, 0, 1), cl(.35 + .65 * M.avg[1] / mx, 0, 1), cl(.35 + .65 * M.avg[2] / mx, 0, 1)); }
  U.heat.value = m.emit ? 1 : 0; syncPost();
  if (!warmed) warmShaders();
  chips.setLook(new THREE.Color().setRGB(M.avg[0], M.avg[1], M.avg[2], THREE.SRGBColorSpace), METAL[S.preset] ? .3 : .85, METAL[S.preset] ? 1 : 0);
}
/* build every shader once, up front, so the first hit, break or blast doesn't stutter while one compiles */
let warmed = false;
function warmShaders() {
  warmed = true; if (!renderer.compileAsync || !pieces.length) return;
  const geo = pieces[0].mesh.geometry, temp = [new THREE.Mesh(geo, liteOf(rockMat))], hidden = [chargeMesh].filter((o) => !o.visible);
  for (const t of temp) { t.frustumCulled = false; t.castShadow = true; scene.add(t); } for (const o of hidden) o.visible = true;
  renderer.compileAsync(scene, camera).catch(() => {}).finally(() => { for (const t of temp) scene.remove(t); for (const o of hidden) o.visible = false; inval(); });
}
/* which stones get which grain: [kind 1 veins / 2 layers / 3 specks, strength, scale per metre] */
const GRAIN = { marble: [1, .9, 2.2], travertine: [2, .6, 3], bquartzite: [1, .5, 2.6], bserp: [1, .8, 2.4], blime: [2, .35, 3], bgneiss: [2, .85, 3.2], bschist: [2, .7, 4.5], bshale: [2, .7, 6], bslate: [2, .6, 5], bsand: [2, .55, 3.5], btuff: [2, .4, 2.5],
  bgranite: [3, .9, 6], bdiorite: [3, 1, 6.5], granite: [3, .9, 6], bconglom: [3, .5, 3], bbreccia: [3, .6, 3.5], bbasalt: [3, .35, 9], briver: [3, .4, 7], rocky: [3, .5, 6], bmoss: [3, .3, 6], bpumice: [3, .4, 8], bslatey: [2, .6, 5] };
function syncGrain() {
  const g = GRAIN[S.preset] || [0, 0, 1], a = M?.avg || [.5, .5, .5], lum = a[0] * .3 + a[1] * .55 + a[2] * .15, lin = (x) => Math.pow(Math.max(0, x), 2.2);
  U.grainType.value = S.grain > 0 ? g[0] : 0; U.grainK.value = g[1] * S.grain; U.grainScale.value = g[2];
  // light veins in dark stone, dark veins in light stone
  const k = g[0] === 1 ? (lum < .45 ? 1.9 : .35) : g[0] === 2 ? .55 : (lum < .4 ? 1.7 : .3), add = g[0] === 1 && lum < .45 ? .3 : 0;
  U.grainCol.value.setRGB(lin(Math.min(1, a[0] * k + add)), lin(Math.min(1, a[1] * k + add)), lin(Math.min(1, a[2] * k + add)));
  const r = makeRngLocal(S.seed * 13 + 5), th = r() * 6.283, ph = .25 + r() * 1.1; U.grainAxis.value.set(Math.cos(th) * Math.sin(ph), Math.cos(ph), Math.sin(th) * Math.sin(ph)).normalize(); inval();
}
const makeRngLocal = (seed) => { let x = (seed | 0) || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; }; };
let genBusy = false, pend = false, gt = 0;
function regenMaps(delay = 60) { clearTimeout(gt); gt = setTimeout(() => { pend = true; if (!genBusy) pump(); }, delay); }
/* a new surface shows a quick 512 px version first, then the sharp full-size maps replace it in the background */
let shownKey = '';
async function pump() {
  if (!pend) return; pend = false; genBusy = true;
  const snap = { preset: S.preset, P: structuredClone(S.par[S.preset]), seed: S.texSeed }, key = JSON.stringify(snap), target = S.texSize;
  const show = (m) => { U.metal.value = METAL[snap.preset] || 0; m.emit = !!EMIT[snap.preset]; m.ice = !!ICE[snap.preset]; applyMaps(m); shownKey = key; };
  try {
    if (target > 512 && key !== shownKey) { status('Building surface maps…'); show(await generateMaps(512, snap)); }
    if (!pend) { status(target > 512 ? `Sharpening surface to ${target} px…` : 'Building surface maps…'); const m = await generateMaps(target, snap, () => pend); if (m && !pend) show(m); }
  } catch (e) { console.error(e); toast('Surface generation failed: ' + e.message); }
  genBusy = false; status(''); if (pend) pump();
}

/* ---------- pieces ---------- */
let pidSeq = 0, pieces = [], vol0 = 1, rockInfo = null, hits = 0, lastPiece = null, seq = 1;
function makePiece(m, meas, body, hpMax, rock = rock0) {
  const n = m.nTri * 3, pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), par = new Float32Array(n * 3), inner = new Float32Array(n), s = m.soup;
  for (let i = 0; i < n; i++) { const o = i * R.STRIDE; pos[i * 3] = s[o]; pos[i * 3 + 1] = s[o + 1]; pos[i * 3 + 2] = s[o + 2]; nrm[i * 3] = s[o + 3]; nrm[i * 3 + 1] = s[o + 4]; nrm[i * 3 + 2] = s[o + 5]; inner[i] = s[o + 8]; par[i * 3] = s[o + 9]; par[i * 3 + 1] = s[o + 10]; par[i * 3 + 2] = s[o + 11]; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); geo.setAttribute('inner', new THREE.BufferAttribute(inner, 1)); geo.setAttribute('par', new THREE.BufferAttribute(par, 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(...meas.com), meas.rad);
  const mesh = new THREE.Mesh(geo, rock.mat); mesh.castShadow = true; mesh.receiveShadow = false; scene.add(mesh);
  const p = { m, meas, body, mesh, hp: hpMax, hpMax, rock, pid: ++pidSeq }; mesh.userData.piece = p; syncMesh(p); return p;
}
function syncMesh(p) {
  const b = p.body, c = R.quatRotate(b.q, p.meas.com);
  p.mesh.quaternion.set(b.q[0], b.q[1], b.q[2], b.q[3]); p.mesh.position.set(b.pos[0] - c[0], b.pos[1] - c[1], b.pos[2] - c[2]); p.mesh.updateMatrixWorld();
}
// removed meshes wait in a graveyard for a few seconds so a replay can show them, then they are freed
const graveyard = [];
function dropPiece(p, keep) { scene.remove(p.mesh); if (keep) graveyard.push({ mesh: p.mesh, t: simTime }); else p.mesh.geometry.dispose(); }
function purgeGraveyard(all) { for (let i = graveyard.length - 1; i >= 0; i--) { const g = graveyard[i]; if (all || g.t < simTime - 6) { if (!replay) { scene.remove(g.mesh); g.mesh.geometry.dispose(); graveyard.splice(i, 1); } } } }
const hpFor = (vol, rock = rock0) => Math.max(.35, 3 * S.tough * Math.sqrt(vol / rock.vol0));
let rebuildT = 0, lastFit = '';
/* back the camera off so the whole rock fits; a tall phone screen is narrow, so it needs more distance */
function fitCamera(force) {
  const narrow = Math.max(1, .8 / Math.max(.3, camera.aspect)), fit = S.size + S.form + '|' + narrow.toFixed(2);
  if (fit === lastFit && !force) return; lastFit = fit;
  const want = (2.4 * S.size + .5) * narrow, dist = camera.position.distanceTo(controls.target); camera.position.sub(controls.target).multiplyScalar(want / dist).add(controls.target);
}
function rebuildRock(delay = 0) { clearTimeout(rebuildT); rebuildT = setTimeout(doRebuild, delay); }
function doRebuild() {
  if (M?.avg) syncGrain();
  syncUniforms();
  syncPost();
  endReplay(); purgeGraveyard(true); frames.length = 0; lastBreakT = -1; updateReplayBtn();
  for (const p of pieces) dropPiece(p); pieces = []; clearDamage(); hits = 0; lastPiece = null;
  for (const r of scatterRocks) { r.tex.dispose(); r.mat.userData.lite?.dispose(); r.mat.dispose(); } scatterRocks = [];
  const g = R.generateRock(S), m = R.toSoup(g), meas = R.measure(m); rockInfo = g; vol0 = rock0.vol0 = meas.vol;
  // boulders drop and settle on a face; standing forms (spires, arches) start planted and at rest until they are hit
  const standing = ['gem', 'spire', 'hoodoo', 'arch', 'horn', 'cliff', 'canyon', 'tilted', 'cluster', 'point', 'druze', 'cubic', 'geode'].includes(S.form);
  const body = R.makeBody(meas, [meas.com[0], meas.com[1] - g.minY + (standing ? -.02 * g.height : .04), meas.com[2]], [0, 0, 0, 1], S.density); body.asleep = standing; body.anchored = ['cliff', 'canyon', 'tilted'].includes(S.form);
  lastPiece = makePiece(m, meas, body, hpFor(meas.vol)); pieces.push(lastPiece);
  if (S.form === 'geode') {
    // the other half, beside it. Its crack coordinates are turned over so damage on one half doesn't print on the other.
    const s2 = m.soup.slice(), ST = R.STRIDE; for (let i = 0; i < m.nTri * 3; i++) { s2[i * ST + 10] *= -1; s2[i * ST + 11] *= -1; }
    const m2 = { soup: s2, nTri: m.nTri }, b2 = R.makeBody(meas, [meas.com[0] + g.maxR * 1.05, body.pos[1], meas.com[2] + g.maxR * .35], [0, Math.sin(1.3), 0, Math.cos(1.3)], S.density); b2.asleep = true;
    const p2 = makePiece(m2, meas, b2, hpFor(meas.vol)); pieces.push(p2); body.pos[0] -= g.maxR * 1.05; syncMesh(lastPiece);
  }
  const ty = g.height * .45, dy = ty - controls.target.y; controls.target.y = ty; camera.position.y += dy;
  fitCamera();
  const k = S.size * 1.6 + 1.5, sd = Math.max(8, 2.5 * S.size); placeSun(); sky.dome.scale.setScalar(Math.max(1, S.size / 2)); scene.fog.near = Math.max(9, 3 * S.size); scene.fog.far = scene.fog.near + 17 + 3 * S.size;
  Object.assign(sun.shadow.camera, { left: -k, right: k, top: k, bottom: -k, far: sd * 2 + S.size }); sun.shadow.camera.updateProjectionMatrix();
  updateHud(); inval();
}
function updateHud() {
  const tris = pieces.reduce((a, p) => a + p.m.nTri, 0);
  $('#stats').textContent = `${pieces.length} ${pieces.length === 1 ? 'piece' : 'pieces'} · ${tris.toLocaleString()} tris · ${hits} ${hits === 1 ? 'hit' : 'hits'}`;
  const p = lastPiece && pieces.includes(lastPiece) ? lastPiece : null, f = p ? cl(p.hp / p.hpMax, 0, 1) : 0, bar = $('#bar i');
  bar.style.width = (p ? f * 100 : 0) + '%'; bar.style.background = f > .5 ? 'var(--good)' : 'var(--accent)';
  $('#meterLabel').textContent = pieces.length > 1 ? 'Last hit piece' : 'Integrity';
}

/* ---------- scatter: a field of smaller rocks around the main one, same stone, mixed shapes, each smashable ---------- */
function scatterField() {
  if (!M) { toast('The surface maps are still building. Try again in a moment.'); return; }
  for (const p of pieces.filter((q) => q.rock !== rock0)) dropPiece(p); pieces = pieces.filter((q) => q.rock === rock0);
  for (const r of scatterRocks) { r.tex.dispose(); r.mat.userData.lite?.dispose(); r.mat.dispose(); } scatterRocks = [];
  const rng = makeRng(S.seed * 31 + 7), crystal = R.CRYSTAL_FORMS.includes(S.form), placed = pieces.map((p) => [p.body.pos[0], p.body.pos[2], p.meas.rad]);
  const gem = S.form === 'gem', forms = gem ? ['gem'] : crystal ? ['cluster', 'point', 'cluster', 'boulder'] : ['boulder', 'boulder', 'boulder', 'slab', 'pebble'], cuts = Object.keys(R.GEM_CUTS);
  for (let i = 0; i < S.scatter; i++) {
    const f = forms[Math.floor(rng() * forms.length)], pebble = f === 'pebble', size = S.size * (gem ? rng.range(.35, .9) : pebble ? rng.range(.07, .16) : rng.range(.15, .5));
    const P = { ...S, seed: 1 + Math.floor(rng() * 99999), form: pebble ? 'boulder' : f, size, detail: R.CRYSTAL_FORMS.includes(f) ? 44 : 24, curve: S.curve, gemcut: cuts[Math.floor(rng() * cuts.length)], glen: 0, table: rng.range(.4, .7), crown: rng.range(.2, .4), pav: rng.range(.6, 1),
      facets: pebble ? 0 : Math.round(rng.range(3, 14)), cut: rng.range(.2, .7), sharp: pebble ? .1 : rng.range(.3, .9), lumps: rng.range(.15, .5), rough: pebble ? .03 : rng.range(.2, .6), elong: rng.range(0, .5), flat: pebble ? .5 : rng.range(0, .5) };
    const g = R.generateRock(P), m = R.toSoup(g), meas = R.measure(m);
    let x = 0, z = 0; for (let k = 0; k < 12; k++) { const a = rng() * 6.283, r = S.size * .8 + S.size * 3.2 * Math.sqrt(rng()); x = Math.cos(a) * r; z = Math.sin(a) * r; if (placed.every(([px, pz, pr]) => Math.hypot(px - x, pz - z) > (pr + meas.rad) * .9)) break; }
    placed.push([x, z, meas.rad]);
    const dmg = makeDamage(128), rock = { ...dmg, vol0: meas.vol, mat: new THREE.ShaderMaterial({ uniforms: { ...U, dmgMap: { value: dmg.tex }, hueShift: { value: gem ? rng() * 6.283 : 0 } }, vertexShader: VS, fragmentShader: FS }) }; scatterRocks.push(rock);
    const yaw = rng() * 6.283, body = R.makeBody(meas, [x, meas.com[1] - g.minY + (gem ? .02 : .003), z], [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], S.density); body.asleep = true;
    pieces.push(makePiece(m, meas, body, hpFor(meas.vol, rock), rock));
  }
  const d = camera.position.distanceTo(controls.target), want = S.size * 5.5 + 1.5; if (d < want) camera.position.sub(controls.target).multiplyScalar(want / d).add(controls.target);
  updateHud(); inval();
}

/* ---------- dust ---------- */
const DN = 500, dPos = new Float32Array(DN * 3), dVel = new Float32Array(DN * 3), dLife = new Float32Array(DN), dSize = new Float32Array(DN); let dNext = 0, dLive = 0;
const dGeo = new THREE.BufferGeometry(); dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3)); dGeo.setAttribute('life', new THREE.BufferAttribute(dLife, 1)); dGeo.setAttribute('psize', new THREE.BufferAttribute(dSize, 1));
const dust = new THREE.Points(dGeo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { col: U.freshCol, px: { value: 600 } },
  vertexShader: 'attribute float life, psize; varying float vL; uniform float px; void main(){ vL = life; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = life > 0.0 ? psize * px / -mv.z * (1.6 - 0.6 * life) : 0.0; gl_Position = projectionMatrix * mv; }',
  fragmentShader: 'uniform vec3 col; varying float vL; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.1, d) * vL * 0.28; if(a < 0.01) discard; gl_FragColor = vec4(col * 1.6 + 0.02, a); }' }));
dust.frustumCulled = false; scene.add(dust);
function puff(at, dir, n, speed, size) {
  for (let i = 0; i < n; i++) {
    const k = dNext; dNext = (dNext + 1) % DN; const r = [Math.random() - .5, Math.random() - .2, Math.random() - .5];
    dPos[k * 3] = at.x + r[0] * size; dPos[k * 3 + 1] = at.y + r[1] * size; dPos[k * 3 + 2] = at.z + r[2] * size;
    dVel[k * 3] = (dir.x * .6 + r[0] * 1.6) * speed; dVel[k * 3 + 1] = (dir.y * .6 + r[1] * 1.6 + .5) * speed; dVel[k * 3 + 2] = (dir.z * .6 + r[2] * 1.6) * speed;
    dLife[k] = .6 + Math.random() * .4; dSize[k] = size * (.5 + Math.random());
  }
  dLive = 1;
}
function stepDust(dt) {
  if (!dLive) return; let any = false;
  for (let k = 0; k < DN; k++) { if (dLife[k] <= 0) continue; dLife[k] -= dt * .9; if (dLife[k] <= 0) { dLife[k] = 0; continue; } any = true; const dr = 1 - 2.5 * dt; dVel[k * 3] *= dr; dVel[k * 3 + 1] = dVel[k * 3 + 1] * dr - 1.2 * dt; dVel[k * 3 + 2] *= dr; dPos[k * 3] += dVel[k * 3] * dt; dPos[k * 3 + 1] = Math.max(.01, dPos[k * 3 + 1] + dVel[k * 3 + 1] * dt); dPos[k * 3 + 2] += dVel[k * 3 + 2] * dt; }
  dGeo.attributes.position.needsUpdate = true; dGeo.attributes.life.needsUpdate = true; dGeo.attributes.psize.needsUpdate = true; dLive = any ? 1 : 0; inval();
}

/* ---------- tools, hitting and breaking ---------- */
const TOOLS = {
  hammer: { dmg: 1, reach: 1, width: 1, arms: 0, shards: 1, focus: .6, kick: 1, chips: 1 },
  pick: { dmg: 1.45, reach: .65, width: .6, arms: -2, shards: .7, focus: .3, kick: .55, chips: 1.6 },   // concentrated: deep narrow cracks, bigger chunks
  blast: { dmg: 0, reach: 0, width: 0, arms: 0, shards: 1.6, focus: .75, kick: 0, chips: 3 },
};
const SOFT = { bsand: 1, blime: 1, bselenite: 1, bmoss: 1, travertine: 1, scoria: 1 };
const soundKind = () => (ICE[S.preset] ? 'glass' : METAL[S.preset] ? 'metal' : EMIT[S.preset] ? 'lava' : SOFT[S.preset] ? 'soft' : 'rock');
const chips = makeChips(scene), sparks = makeSparks(scene), sfx = makeSounds();
const playSfx = (...a) => { if (S.sound) sfx.play(...a); };
const HOT = new THREE.Color(3.2, 1.9, .7), EMBER = new THREE.Color(3, .9, .15), GLINT = new THREE.Color(2.2, 2.6, 3.2);
function hitFX(at, out, power, broke, tool, size) {
  const k = soundKind(), cs = cl(S.size * .014, .004, .05), sz = cl(S.size, .3, 2.5);   // sparks scale with the rock
  if (k !== 'glass' || broke) chips.emit(at, out, Math.round((4 + 10 * power) * tool.chips * (broke ? 3 : 1)), cs, 1.4 + 2.2 * power);
  if (k === 'metal' || (S.tool === 'pick' && k !== 'soft')) sparks.emit(at, out, Math.round((k === 'metal' ? 14 : 6) + 18 * power) * (broke ? 2 : 1), HOT, (1.2 + 1.5 * power) * sz);
  if (k === 'lava') sparks.emit(at, out, Math.round(10 + 20 * power) * (broke ? 3 : 1), EMBER, (.8 + 1.2 * power) * sz, 1.1, .6);
  if (k === 'glass') sparks.emit(at, out, Math.round(6 + 10 * power) * (broke ? 3 : 1), GLINT, (1 + 1.2 * power) * sz, .18);
}
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(cx, cy) {
  const r = canvas.getBoundingClientRect(); ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera); return ray.intersectObjects(pieces.map((p) => p.mesh), false)[0];
}
function hitAt(cx, cy) {
  if (replay) { endReplay(); return; }
  const h = pick(cx, cy); if (!h) return; sfx.wake();
  if (S.tool === 'blast') { placeCharge(h); return; }
  const tool = TOOLS[S.tool], p = h.object.userData.piece, dir = ray.ray.direction.clone(), rest = p.mesh.worldToLocal(h.point.clone());
  record(true); hits++; lastPiece = p; $('#hint').style.opacity = 0;
  const power = S.power, rng = makeRng(seq++ * 977 + S.seed);
  // cracks: a branching fractal grown from the impact point, stamped into the damage cube
  const reach = cl(p.meas.rad * (.35 + .9 * power) * S.spread * tool.reach, .03, S.size);
  const segs = R.growCrack(seq * 31 + S.seed, reach, Math.max(2, 3 + Math.round(3 * power + rng() * 2) + tool.arms));
  const onInner = h.face ? h.object.geometry.attributes.inner.getX(h.face.a) > .75 : false;
  // the hit in crack space: interpolate the undeformed-rock coordinate across the triangle that was struck
  const ga = h.object.geometry.attributes, tA = new THREE.Vector3().fromBufferAttribute(ga.position, h.face.a), tB = new THREE.Vector3().fromBufferAttribute(ga.position, h.face.b), tC = new THREE.Vector3().fromBufferAttribute(ga.position, h.face.c);
  const bc = THREE.Triangle.getBarycoord(rest, tA, tB, tC, new THREE.Vector3()) || new THREE.Vector3(1, 0, 0), q = [0, 0, 0];
  for (const [w, i] of [[bc.x, h.face.a], [bc.y, h.face.b], [bc.z, h.face.c]]) { q[0] += w * ga.par.getX(i); q[1] += w * ga.par.getY(i); q[2] += w * ga.par.getZ(i); }
  R.stampCracks(p.rock.faces, p.rock.N, q, segs, (.9 + 1.5 * power) * tool.width * p.rock.N / CUBE_N + .4 * (1 - p.rock.N / CUBE_N), .55 + .45 * power, onInner ? 1 : 0, 2); p.rock.tex.needsUpdate = true;
  p.hp -= power * rng.range(.8, 1.25) * tool.dmg;
  const J = power * p.body.mass * .45 * tool.kick, at = [h.point.x, h.point.y, h.point.z], JJ = [dir.x * J, dir.y * J, dir.z * J]; R.applyImpulse(p.body, at, JJ); physCmd({ t: 'imp', id: p.pid, at, J: JJ });
  const out = dir.clone().multiplyScalar(-1);
  puff(h.point, out, 8 + Math.round(16 * power), .9 + power, .035 * S.size);
  const broke = p.hp <= 0;
  if (broke) breakPiece(p, rest, h.point, dir, power, rng, tool);
  hitFX(h.point, out, power, broke, tool); playSfx(soundKind(), power, broke, S.tool);
  try { navigator.vibrate?.(broke ? [30, 20, 40] : 12); } catch (e) { /* no haptics */ }
  updateHud(); inval();
}
/* physics worker: owns the simulation; the page keeps a mirror of each body, updated from every result */
let phys = null, physBusy = false, physAcc = 0, physCmds = [], physKnown = new Set(), physMap = new Map();
try {
  phys = new Worker(new URL('./physworker.js', import.meta.url), { type: 'module' });
  phys.onmessage = ({ data }) => {
    physBusy = false; const { ids, st } = data; let moved = false;
    ids.forEach((id, i) => { const p = physMap.get(id); if (!p || pieces.indexOf(p) < 0) return; const b = p.body, o = i * 14;
      b.pos = [st[o], st[o + 1], st[o + 2]]; b.q = [st[o + 3], st[o + 4], st[o + 5], st[o + 6]]; b.vel = [st[o + 7], st[o + 8], st[o + 9]]; b.om = [st[o + 10], st[o + 11], st[o + 12]]; b.asleep = st[o + 13] > .5; syncMesh(p); moved = true; });
    if (moved) { record(); dirty = true; shadowDirty = true; }
  };
  phys.onerror = (e) => { console.warn('physics worker failed, using the main thread', e.message); phys = null; };
} catch (e) { phys = null; }
function physCmd(c) { if (phys) physCmds.push(c); }
function physPump(dt, awake) {
  physAcc += dt; if (physBusy) return;
  const now = new Set(); physMap.clear(); for (const p of pieces) { now.add(p.pid); physMap.set(p.pid, p); }
  for (const id of physKnown) if (!now.has(id)) physCmds.push({ t: 'del', id });
  const adds = pieces.filter((p) => !physKnown.has(p.pid)), fresh = new Set(adds.map((p) => p.pid));
  if (fresh.size) physCmds = physCmds.filter((c) => !fresh.has(c.id));   // a new body is sent with its kicks already in it
  physCmds.unshift(...adds.map((p) => ({ t: 'add', id: p.pid, body: p.body })));
  physKnown = now;
  if (!awake && !physCmds.length) { physAcc = 0; return; }
  physBusy = true; phys.postMessage({ cmds: physCmds, dt: physAcc }); physCmds = []; physAcc = 0;
}
/* fracture workers: two module workers running rock.js; falls back to the main thread if they can't start */
let fracPool = [], fracSeq = 0, fracNext = 0; const fracWait = new Map();
try { fracPool = [0, 1].map(() => { const w = new Worker(new URL('./fracworker.js', import.meta.url), { type: 'module' }); w.onmessage = ({ data }) => { const f = fracWait.get(data.id); fracWait.delete(data.id); if (f) f(data); }; w.onerror = () => { fracPool = []; for (const f of fracWait.values()) f({ error: 'worker failed' }); fracWait.clear(); }; return w; }); } catch (e) { fracPool = []; }
const fracOpts = () => ({ rough: S.roughBreak, scale: S.size });
const fractureSync = (m, sites, opts = fracOpts()) => R.fracture(m, sites, opts).map((c) => ({ c, meas: R.measure(c) }));
function fractureAsync(m, sites) {
  if (!fracPool.length) return Promise.resolve(fractureSync(m, sites));
  return new Promise((res) => {
    const id = ++fracSeq, t = setTimeout(() => { if (fracWait.delete(id)) res(fractureSync(m, sites)); }, 4000);   // never leave a hit hanging
    fracWait.set(id, (d) => { clearTimeout(t); res(d.error ? fractureSync(m, sites) : d.out); });
    fracPool[fracNext++ % fracPool.length].postMessage({ id, m, sites, opts: fracOpts() });
  });
}
function breakPiece(p, rest, hitW, dir, power, rng, tool = TOOLS.hammer) {
  const frac = p.meas.vol / p.rock.vol0, i = pieces.indexOf(p); if (i < 0) return;
  const crumble = () => { pieces.splice(i, 1); puff(new THREE.Vector3(...p.body.pos), new THREE.Vector3(0, 1, 0), 30, 1.2, Math.min(.06 * S.size, p.meas.rad * .7)); dropPiece(p, true); };
  if (frac < .004 || pieces.length > 90) { crumble(); return; }
  const want = cl(Math.round(S.shards * tool.shards * (.55 + .8 * power) * Math.min(1, .4 + frac * 5)), 2, 18);
  const sites = R.pickSites(p.m, p.meas.com, [rest.x, rest.y, rest.z], want, (rng() * 1e9) | 0, tool.focus);
  if (p.breaking) return; p.breaking = true;
  // the sound, sparks and dust play right away; the split itself is worked out on a background thread
  fractureAsync(p.m, sites).then((res) => finishBreak(p, res, hitW, dir, power, rng, tool));
}
function finishBreak(p, res, hitW, dir, power, rng, tool) {
  p.breaking = false; const i = pieces.indexOf(p); if (i < 0) return;
  const cells = res.map((r) => r.c), measOf = res.map((r) => r.meas);
  if (cells.length < 2) { p.hp = p.hpMax * .3; return; }
  pieces.splice(i, 1); markBreak(); inval();
  const pv = new THREE.Vector3(...p.body.vel), po = new THREE.Vector3(...p.body.om), parentPos = new THREE.Vector3(...p.body.pos);
  // a wall stays rooted: its biggest fragment keeps the anchor, the rest fall away
  let keep = -1; if (p.body.anchored) { let best = 0; measOf.forEach((mm, j) => { if (mm.vol > best) { best = mm.vol; keep = j; } }); }
  for (const [j, c] of cells.entries()) {
    const meas = measOf[j]; if (meas.vol < p.rock.vol0 * 2e-5) continue;
    const cw = p.mesh.localToWorld(new THREE.Vector3(...meas.com)), body = R.makeBody(meas, [cw.x, cw.y, cw.z], p.body.q, S.density);
    const away = cw.clone().sub(hitW), dist = away.length() + 1e-4; away.multiplyScalar(1 / dist);
    const kick = power * (1.1 + rng() * .9) / (.6 + 2.5 * dist / S.size) * S.size;
    const v = pv.clone().add(po.clone().cross(cw.clone().sub(parentPos))).addScaledVector(away, kick).addScaledVector(dir, power * .5);
    v.y += .5 * power + .25;
    body.vel = [v.x, v.y, v.z]; body.om = [rng.signed() * 5 * power + po.x, rng.signed() * 5 * power + po.y, rng.signed() * 5 * power + po.z]; body.grace = .12;
    if (j === keep) { body.vel = [0, 0, 0]; body.om = [0, 0, 0]; body.asleep = true; body.anchored = true; }
    const np = makePiece(c, meas, body, hpFor(meas.vol, p.rock), p.rock); pieces.push(np);
  }
  puff(hitW, dir.clone().multiplyScalar(-1), 45, 1.8, Math.min(.05 * S.size, p.meas.rad * .35));
  dropPiece(p, true); lastPiece = null; updateHud();
}

/* ---------- explosive: tap to set a charge, it goes off after a short fuse ---------- */
const chargeMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, .25, .08), toneMapped: false }));
chargeMesh.visible = false; scene.add(chargeMesh);
const flash = new THREE.PointLight(0xffb070, 0, 0, 2); flash.position.set(0, 1, 0); scene.add(flash);
let charge = null;
function placeCharge(h) {
  if (charge) return; charge = { at: h.point.clone(), fuse: 1, beep: 0 };
  chargeMesh.position.copy(h.point); chargeMesh.scale.setScalar(cl(S.size * .03, .01, .08)); chargeMesh.visible = true; $('#hint').style.opacity = 0; inval();
}
function explode(at) {
  chargeMesh.visible = false; record(true); hits++;
  const power = S.power, Rb = S.size * (.45 + .75 * power), rng = makeRng(seq++ * 131 + S.seed), up = new THREE.Vector3(0, 1, 0);
  for (const p of pieces.slice()) {   // pieces close to the charge shatter
    const c = new THREE.Vector3(...p.body.pos), d = Math.max(0, c.distanceTo(at) - p.meas.rad * .6);
    if (d < Rb * .55) { const dir = c.clone().sub(at).add(up.clone().multiplyScalar(.3)).normalize(); breakPiece(p, p.mesh.worldToLocal(at.clone()), at, dir, Math.min(1, power * 1.3), rng, TOOLS.blast); }
  }
  for (const p of pieces) {   // and everything nearby is thrown outward
    if (p.body.anchored) continue; const c = new THREE.Vector3(...p.body.pos), d = c.distanceTo(at); if (d > Rb * 2) continue;
    const dir = c.clone().sub(at).normalize().add(up.clone().multiplyScalar(.5)).normalize(), sp = (2 + 6 * power) * (1 - d / (Rb * 2)) * Math.sqrt(S.size);
    const dv = [dir.x * sp, dir.y * sp, dir.z * sp], om = [rng.signed() * 8, rng.signed() * 8, rng.signed() * 8];
    p.body.vel = [p.body.vel[0] + dv[0], p.body.vel[1] + dv[1], p.body.vel[2] + dv[2]]; p.body.om = om; p.body.asleep = false; p.body.age = 0; physCmd({ t: 'kick', id: p.pid, dv, om });
  }
  puff(at, up, 140, 3, S.size * .12); chips.emit(at, up, 80, cl(S.size * .018, .005, .06), 4 + 4 * power); sparks.emit(at, up, 120, HOT, 5 + 4 * power, .5, .4);
  if (soundKind() === 'lava') sparks.emit(at, up, 80, EMBER, 4, 1.4, .4);
  flash.position.copy(at).add(up.clone().multiplyScalar(.2)); flash.intensity = 80 * S.size; playSfx('blast', power, true);
  try { navigator.vibrate?.([60, 30, 90]); } catch (e) { /* no haptics */ }
  updateHud(); inval();
}

/* ---------- slow motion and replay: transforms are recorded while things move ---------- */
const frames = []; let simTime = 0, lastBreakT = -1, slowLeft = 0, replay = null;
function record(force) {
  if (replay) return; const items = pieces.map((p) => p.mesh), tr = new Float32Array(items.length * 7);
  items.forEach((mm, i) => { tr.set([mm.position.x, mm.position.y, mm.position.z, mm.quaternion.x, mm.quaternion.y, mm.quaternion.z, mm.quaternion.w], i * 7); });
  if (!force && frames.length && simTime - frames[frames.length - 1].t < 1 / 60) return;
  frames.push({ t: simTime, items, tr }); while (frames.length && frames[0].t < simTime - 6) frames.shift();
}
function markBreak() { lastBreakT = simTime; if (S.slowmo) slowLeft = .9; updateReplayBtn(); }
function updateReplayBtn() { const b = $('#bReplay'); if (b) { b.hidden = lastBreakT < 0; b.textContent = replay ? 'Stop replay' : 'Replay'; } }
function startReplay() {
  if (lastBreakT < 0 || !frames.length) return; record(true);
  const t0 = Math.max(frames[0].t, lastBreakT - .3), t1 = Math.min(frames[frames.length - 1].t, lastBreakT + 3);
  replay = { t: t0, t1, shown: new Set() }; updateReplayBtn(); inval();
}
function stepReplay(dt) {
  replay.t += dt * .25; let f = frames[0]; for (const fr of frames) { if (fr.t <= replay.t) f = fr; else break; }
  const now = new Set(f.items);
  for (const p of pieces) if (!now.has(p.mesh)) p.mesh.visible = false;
  for (const mm of replay.shown) if (!now.has(mm)) mm.visible = false;
  f.items.forEach((mm, i) => { if (!mm.parent) scene.add(mm); replay.shown.add(mm); mm.visible = true; mm.position.set(f.tr[i * 7], f.tr[i * 7 + 1], f.tr[i * 7 + 2]); mm.quaternion.set(f.tr[i * 7 + 3], f.tr[i * 7 + 4], f.tr[i * 7 + 5], f.tr[i * 7 + 6]); mm.updateMatrixWorld(); });
  if (replay.t >= replay.t1) endReplay();
}
function endReplay() {
  if (!replay) return; const live = new Set(pieces.map((p) => p.mesh));
  for (const mm of replay.shown) if (!live.has(mm)) scene.remove(mm);
  for (const p of pieces) { p.mesh.visible = true; syncMesh(p); }
  replay = null; updateReplayBtn(); inval();
}

let down = null;
canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; if (S.sound) sfx.wake(); });
canvas.addEventListener('pointerup', (e) => { if (!down || down.id !== e.pointerId) return; const d = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t; down = null; if (d < 10 && dt < 700) hitAt(e.clientX, e.clientY); });
canvas.addEventListener('pointercancel', () => { down = null; });

/* ---------- post: refraction source, bloom, output ----------
   The rock shader writes linear colour; OutputPass converts to sRGB once for everything. */
const composer = new EffectComposer(renderer), bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .8, .5, .98)   // threshold just under 1: only emissive light blooms;
const plainPass = new RenderPass(scene, camera), taa = new TAAPass(scene, camera);
composer.addPass(plainPass); composer.addPass(taa); composer.addPass(bloom); composer.addPass(new OutputPass());
function syncTAA() { taa.enabled = S.taa; plainPass.enabled = !S.taa; taa.reset(); inval(); }
const iceRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); U.sceneTex.value = iceRT.texture;
U.emMap.value = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); U.emMap.value.needsUpdate = true;
function syncPost() { U.gemK.value = S.form === 'gem' && M?.ice ? 1 : 0; U.fire.value = S.fire; U.wet.value = S.wet; U.cglow.value = S.cglow; bloom.strength = S.bloom; bloom.enabled = S.bloom > 0; U.emK.value = U.heat.value || M?.emissive ? S.glow : 0; U.ice.value = M?.ice ? S.clarity : 0; inval(); }
/* pieces small on screen use the cheap shader (same textures, cracks and glow, no parallax ray march) */
const liteOf = (mat) => mat.userData.lite || (mat.userData.lite = new THREE.ShaderMaterial({ uniforms: mat.uniforms, vertexShader: mat.vertexShader, fragmentShader: mat.fragmentShader, defines: { LITE: '' } }));
const LITE_PX = 44;
function pickShaders() {
  const k = stage.clientHeight * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360)), cp = camera.position;
  for (const p of pieces) {
    const full = p.rock.mat, b = p.body.pos, px = p.meas.rad / Math.max(.01, Math.hypot(b[0] - cp.x, b[1] - cp.y, b[2] - cp.z)) * k;
    const lite = p.mesh.material !== full ? px < LITE_PX * 1.2 : px < LITE_PX;   // a little hysteresis so pieces don't flicker between the two
    const want = lite ? liteOf(full) : full; want.visible = full.visible; if (p.mesh.material !== want) p.mesh.material = want;
  }
}
/* the sun's shadow covers the rock, and grows to cover pieces thrown further out (up to 3x) */
let shadowR = 0;
function fitShadow() {
  const base = S.size * 1.6 + 1.5; let r = base; for (const p of pieces) r = Math.max(r, Math.hypot(p.body.pos[0], p.body.pos[2]) + p.meas.rad);
  r = Math.min(r, base * 3); if (Math.abs(r - shadowR) < .05 * base) return; shadowR = r;
  const c = sun.shadow.camera; Object.assign(c, { left: -r, right: r, top: r, bottom: -r, far: Math.max(8, 2.5 * S.size) * 2 + r }); c.updateProjectionMatrix();
}
function draw(settle = false) {
  pickShaders();
  if (shadowDirty) fitShadow();
  renderer.shadowMap.needsUpdate = shadowDirty; shadowDirty = false;
  if (U.ice.value > 0 && !settle) {
    for (const p of pieces) p.mesh.visible = false; dust.visible = false;
    renderer.setRenderTarget(iceRT); renderer.render(scene, camera); renderer.setRenderTarget(null);
    for (const p of pieces) p.mesh.visible = true; dust.visible = true;
  }
  composer.render();
}

/* ---------- frame loop ---------- */
/* performance: Auto picks Low on small touch screens, and drops to Low by itself if frames get slow */
let autoLow = false, taaLeft = 0;
const isLow = () => S.perf === 'low' || (S.perf === 'auto' && (autoLow || (coarse && Math.min(screen.width, screen.height) < 900)));
function applyPerf() {
  const low = isLow(); renderer.setPixelRatio(low ? 1 : Math.min(devicePixelRatio, coarse ? 1.5 : 2));
  const sm = low ? 1024 : 2048; if (sun.shadow.mapSize.x !== sm) { sun.shadow.mapSize.set(sm, sm); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  S.quality = low ? 0 : (coarse ? 1 : 2); syncUniforms(); resize();
}
let slowT = 0, slowN = 0;
function watchSpeed(dt, busy) {
  if (S.perf !== 'auto' || autoLow || !busy) return;
  slowT += dt; slowN++; if (slowN < 90) return;
  if (slowT / slowN > 1 / 22) { autoLow = true; applyPerf(); toast('Lowered quality to keep it smooth. Set Performance to High to undo.'); }
  slowT = 0; slowN = 0;
}
function resize() { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); const pr = renderer.getPixelRatio(), ir = isLow() ? 3 : 2; composer.setPixelRatio(pr); composer.setSize(w, h); iceRT.setSize(Math.ceil(w * pr / ir), Math.ceil(h * pr / ir)); U.res.value.set(w * pr, h * pr); camera.aspect = w / h; camera.updateProjectionMatrix(); if (lastFit) fitCamera(); dust.material.uniforms.px.value = h * renderer.getPixelRatio() * .9; inval(); }
new ResizeObserver(resize).observe(stage);
let last = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(.25, (now - last) / 1000), dt = Math.min(.05, real); last = now;   // fuse and replay run on the wall clock
  if (replay) { stepReplay(real); controls.update(); draw(); return; }
  if (slowLeft > 0) slowLeft -= dt;
  if (S.orbit && S.orbitSpeed > 0) { sunAz += real * S.orbitSpeed * Math.PI * 2 / 60; placeSun(); }   // speed 1 = one lap a minute
  const sdt = dt * (slowLeft > 0 ? .3 : 1); simTime += sdt;
  if (charge) { charge.fuse -= real; const blink = (charge.fuse * 6) % 1 < .5; chargeMesh.material.color.setRGB(blink ? 3 : .6, blink ? .25 : .05, .08); if ((charge.beep -= real) <= 0) { charge.beep = .25; playSfx('metal', .05, false); } if (charge.fuse <= 0) { const at = charge.at; charge = null; explode(at); } dirty = true; }
  if (flash.intensity > .01) { flash.intensity *= Math.pow(.004, dt); dirty = true; } else flash.intensity = 0;
  if (torchOn) { const fl = .85 + .1 * Math.sin(now * .011) + .05 * Math.sin(now * .037); torch.position.set(S.size * 1.1 + .6, S.size * 1.2 + .4, S.size * .9 + .5); torch.intensity = 14 * fl * (1 + S.size); dirty = true; } else torch.intensity = 0;
  { const f = flash.intensity > .01, src = f ? flash : torch, k = f ? flash.intensity / 80 * 30 : torch.intensity / 14 * 3.5; U.torchPos.value.copy(src.position); U.torchCol.value.set(f ? 1 : 1, f ? .7 : .6, f ? .45 : .3).multiplyScalar(k); }
  const awake = pieces.some((p) => !p.body.asleep);
  if (phys) physPump(sdt, awake);
  else if (awake) {
    acc += sdt; const h = 1 / 120, bodies = pieces.map((p) => p.body);
    while (acc >= h) { R.stepBodies(bodies, h); acc -= h; }
    for (const p of pieces) { if (!Number.isFinite(p.body.pos[1])) { p.body.pos = [0, 1, 0]; p.body.vel = [0, 0, 0]; p.body.om = [0, 0, 0]; p.body.q = [0, 0, 0, 1]; } syncMesh(p); }
    record(); dirty = true; shadowDirty = true;
  }
  const fx = chips.step(sdt) | sparks.step(sdt); if (fx) { dirty = true; shadowDirty = true; }
  watchSpeed(dt, awake || dLive || fx);
  stepDust(sdt); controls.update(); purgeGraveyard();
  // TAA needs a few more frames after things stop moving to finish smoothing the picture
  if (dirty) { dirty = false; taaLeft = S.taa ? 10 : 0; draw(); } else if (taaLeft > 0) { taaLeft--; draw(true); }
}

/* ---------- export ---------- */
const BAKE_VS = `attribute vec3 par; attribute float mtx; uniform float grow; varying vec3 vRest, vPar, vNrm; varying float vMtx;
void main(){ vRest = position; vPar = par; vNrm = normal; vMtx = mtx; vec2 cell = floor(uv * vec2(3.0, 2.0)), c = (cell + 0.5) / vec2(3.0, 2.0); vec2 p = c + (uv - c) * grow; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const BAKE_FS = `uniform sampler2D albMap, nrmMap, matMap, hMap, emMap; uniform samplerCube dmgMap; uniform float tile, depth, crackK, metal, ice, heat, wet; uniform int mode; uniform vec3 matrixCol;
varying vec3 vRest, vPar, vNrm; varying float vMtx;
${GRAIN_GLSL}
void main(){
  vec3 N = normalize(vNrm); vec3 w = pow(abs(N), vec3(6.0)); w /= (w.x + w.y + w.z);
  vec3 alb = vec3(0.0), nrm = vec3(0.0), em = vec3(0.0); float ao = 0.0, rough = 0.0, h = 0.0;
  for(int a = 0; a < 3; a++){
    float wa = a == 0 ? w.x : (a == 1 ? w.y : w.z); vec3 T, B; float s;
    if(a == 0){ s = N.x < 0.0 ? -1.0 : 1.0; T = vec3(0.0, 0.0, -s); B = vec3(0.0, 1.0, 0.0); }
    else if(a == 1){ s = N.y < 0.0 ? -1.0 : 1.0; T = vec3(s, 0.0, 0.0); B = vec3(0.0, 0.0, -1.0); }
    else { s = N.z < 0.0 ? -1.0 : 1.0; T = vec3(s, 0.0, 0.0); B = vec3(0.0, 1.0, 0.0); }
    vec2 uv = vec2(dot(vRest, T), dot(vRest, B)) * tile + vec2(0.37, 0.61) * float(a);
    vec3 Tp = normalize(T - N * dot(N, T)), Bp = normalize(B - N * dot(N, B));
    alb += wa * texture2D(albMap, uv).rgb; em += wa * texture2D(emMap, uv).rgb; vec3 nt = texture2D(nrmMap, uv).xyz * 2.0 - 1.0; nrm += wa * normalize(Tp * nt.x + Bp * nt.y + N * nt.z);
    vec2 mt = texture2D(matMap, uv).rg; ao += wa * mt.r; rough += wa * mt.g; h += wa * texture2D(hMap, uv).r;
  }
  float ck = smoothstep(0.3, 0.6, textureLod(dmgMap, vPar, 0.0).r), cs = smoothstep(0.04, 0.5, ck);
  alb = mix(alb, matrixCol * (0.55 + 0.6 * ao), vMtx); rough = mix(rough, 0.9, vMtx);
  float wk = wet * (0.65 + 0.35 * (1.0 - ao)); alb *= mix(1.0, 0.3, wk); rough = mix(rough, 0.07, wk * 0.95);
  float clar = ice * (1.0 - smoothstep(0.28, 0.7, dot(alb, vec3(0.3, 0.55, 0.15)))) * (1.0 - cs) * (1.0 - vMtx);
  alb = mix(alb * mix(1.0, 0.22, cs), vec3(0.85, 0.91, 0.97), cs * step(0.001, ice));
  alb = grainMix(alb, vPar, grainOuter * (1.0 - vMtx));
  if(mode == 0){ gl_FragColor = vec4(pow(alb, vec3(1.0 / 2.2)), 1.0); return; }
  if(mode == 4){ if(ice > 0.0){ gl_FragColor = vec4(clar, clar, clar, 1.0); return; } gl_FragColor = vec4(pow(clamp(em + heat * cs * vec3(1.0, 0.3, 0.04), 0.0, 1.0), vec3(1.0 / 2.2)), 1.0); return; }
  if(mode == 1){
    vec3 Tu = dFdx(vRest), Bv = dFdy(vRest); vec3 T = normalize(Tu - N * dot(N, Tu)); vec3 B = cross(N, T); if(dot(B, Bv) < 0.0) B = -B;
    float e = 0.006, cx = smoothstep(0.3, 0.6, textureLod(dmgMap, vPar + T * e, 0.0).r) - ck, cy = smoothstep(0.3, 0.6, textureLod(dmgMap, vPar + B * e, 0.0).r) - ck;
    vec3 n = normalize(normalize(nrm) + (T * cx + B * cy) * (crackK * depth / tile / e));   // crack walls in the normal map too
    gl_FragColor = vec4(normalize(vec3(dot(n, T), dot(n, B), dot(n, N))) * 0.5 + 0.5, 1.0); return; }
  if(mode == 2){ gl_FragColor = vec4(ao * mix(1.0, 0.55, cs * (1.0 - step(0.001, ice))), mix(rough, 0.04, clar), metal * (1.0 - vMtx), 1.0); return; }
  float v = clamp(h - crackK * ck, 0.0, 1.0) * 65535.0; gl_FragColor = vec4(floor(v / 256.0) / 255.0, mod(floor(v), 256.0) / 255.0, 0.0, 1.0);
}`;
function bakeAtlas(g, size) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(g.position, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(g.normal, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(g.uv, 2)); geo.setAttribute('par', new THREE.BufferAttribute(g.param, 3)); geo.setAttribute('mtx', new THREE.BufferAttribute(g.matrix, 1)); geo.setIndex(new THREE.BufferAttribute(g.index, 1));
  const mode = { value: 0 }, mk = (grow) => new THREE.ShaderMaterial({ uniforms: { ...U, mode, grow: { value: grow } }, vertexShader: BAKE_VS, fragmentShader: BAKE_FS, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
  const sc = new THREE.Scene(), a = new THREE.Mesh(geo, mk(1.045)), b = new THREE.Mesh(geo, mk(1)); a.frustumCulled = b.frustumCulled = false; a.renderOrder = 0; b.renderOrder = 1; sc.add(a, b);
  const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: false }), cam = new THREE.Camera(), out = [];
  const avg = M.avg, clears = [new THREE.Color(avg[0], avg[1], avg[2]), new THREE.Color(.5, .5, 1), new THREE.Color(1, .9, 0), new THREE.Color(.5, 0, 0), new THREE.Color(0, 0, 0)];
  const nMaps = M.emissive || M.ice ? 5 : 4;
  const keep = renderer.getClearColor(new THREE.Color()), sm = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
  for (let k = 0; k < nMaps; k++) {
    mode.value = k; renderer.setRenderTarget(rt); renderer.setClearColor(clears[k], 1); renderer.clear(); renderer.render(sc, cam);
    const px = new Uint8Array(size * size * 4); renderer.readRenderTargetPixels(rt, 0, 0, size, size, px); out.push(px);
  }
  renderer.setRenderTarget(null); renderer.setClearColor(keep, 1); renderer.shadowMap.autoUpdate = sm; rt.dispose(); a.material.dispose(); b.material.dispose();
  return { geo, maps: out };
}
function toCanvas(px, size) { const c = document.createElement('canvas'); c.width = c.height = size; const ctx = c.getContext('2d'), im = ctx.createImageData(size, size), r = size * 4; for (let y = 0; y < size; y++) im.data.set(px.subarray(y * r, y * r + r), (size - 1 - y) * r); ctx.putImageData(im, 0, 0); return c; }
const pngOf = async (c) => new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer());
const toGLB = (obj) => new Promise((res, rej) => new GLTFExporter().parse(obj, (r) => res(new Uint8Array(r)), rej, { binary: true }));
let downloads = null;
try { window.claude?.use?.('downloads').then((d) => { downloads = d; }).catch(() => {}); } catch (e) { /* not in Claude */ }
async function saveBlob(blob, filename) {
  if (!downloads && window.claude?.use) { try { downloads = await Promise.race([window.claude.use('downloads'), new Promise((r) => setTimeout(() => r(null), 4000))]); } catch (e) { /* ignore */ } }
  if (downloads) { try { await downloads.save({ filename, data: blob }); toast(`Saved ${filename}`); } catch (e) { if (e?.code !== 'declined') toast(`Could not save the file: ${e?.message || e?.code || 'unknown error'}`); } return; }
  const url = URL.createObjectURL(blob), a = el('a', { href: url, download: filename }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast(`Exported ${filename} (${(blob.size / 1048576).toFixed(1)} MB)`);
}
const safeName = () => (S.name || 'rock').trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '_') || 'rock';
const HULL_MAT = new THREE.MeshBasicMaterial({ name: 'collision', color: 0x40ff80, wireframe: false });
// materials from a baked atlas: outer surface (with emissive or transmission when the stone has them) and fracture faces
function makeMaterials(name, maps, size) {
  const cv = { alb: toCanvas(maps[0], size), nrm: toCanvas(maps[1], size), orm: toCanvas(maps[2], size), x: maps[4] ? toCanvas(maps[4], size) : null };
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const tA = tex(cv.alb, true), tN = tex(cv.nrm, false), tO = tex(cv.orm, false), tX = cv.x ? tex(cv.x, M.emissive) : null;
  const outer = M.ice
    ? new THREE.MeshPhysicalMaterial({ name: `${name}_surface`, map: tA, normalMap: tN, aoMap: tO, roughnessMap: tO, metalnessMap: tO, metalness: 1, roughness: 1, transmission: 1, transmissionMap: tX, ior: 1.31, thickness: S.size * .4, attenuationColor: U.iceTint.value.clone(), attenuationDistance: S.size * .8 })
    : new THREE.MeshStandardMaterial({ name: `${name}_surface`, map: tA, normalMap: tN, aoMap: tO, roughnessMap: tO, metalnessMap: tO, metalness: 1, roughness: 1 });
  if (M.emissive) { outer.emissiveMap = tX; outer.emissive = new THREE.Color(1, 1, 1); outer.emissiveIntensity = Math.max(1, S.glow); }
  const fresh = M.ice
    ? new THREE.MeshPhysicalMaterial({ name: `${name}_fracture`, color: new THREE.Color(.9, .95, 1), roughness: .05, transmission: 1, ior: 1.31, thickness: S.size * .3, attenuationColor: U.iceTint.value.clone(), attenuationDistance: S.size * .8 })
    : new THREE.MeshStandardMaterial({ name: `${name}_fracture`, color: new THREE.Color(1, 1, 1), roughness: U.metal.value ? .45 : .95, metalness: U.metal.value });
  // fracture faces: the stone's tiling texture, planar-mapped
  const tc = (px, srgb) => { const c = document.createElement('canvas'); c.width = c.height = M.N; const g = c.getContext('2d'), im = g.createImageData(M.N, M.N); im.data.set(px); g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  fresh.map = tc(M.tileA, true); fresh.normalMap = tc(M.tileN, false);
  if (M.emissive) { fresh.emissive = new THREE.Color(1, .3, .04); fresh.emissiveIntensity = .35 * Math.max(1, S.glow); }
  return { outer, fresh, cv, dispose() { for (const t of [tA, tN, tO, tX, fresh.map, fresh.normalMap]) t?.dispose(); } };
}
const meshGeo = (g, keepBake) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(g.position, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(g.normal, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(g.uv, 2)); geo.setIndex(new THREE.BufferAttribute(g.index, 1)); return geo; };
// collision: convex hulls named UCX_<mesh>_NN (Unreal's convention; Unity and Godot can use them as convex mesh colliders)
function hullOf(points, name) { const mm = new THREE.Mesh(new ConvexGeometry(points.map((p) => new THREE.Vector3(p[0], p[1], p[2]))), HULL_MAT); mm.name = name; return mm; }
function rockHulls(m, name, count, seed) {
  const meas = R.measure(m), out = [];
  const cells = count <= 1 ? [m] : R.fracture(m, R.pickSites(m, meas.com, meas.com, count, seed, 0));   // a rough convex decomposition: Voronoi cells, one hull each
  cells.forEach((c, i) => { const cm = R.measure(c); out.push(hullOf(cm.supports.map((r) => [r[0] + cm.com[0], r[1] + cm.com[1], r[2] + cm.com[2]]), `UCX_${name}_${String(i).padStart(2, '0')}`)); });
  return out;
}
// a whole rock as a group: LOD0..LOD2 (same atlas, fewer triangles) plus collision hulls
function rockGroup(P, g, name, mats, opts) {
  const root = new THREE.Group(), lods = []; root.name = name;
  const lod0 = new THREE.Mesh(meshGeo(g), mats.outer); lod0.name = opts.lods ? `${name}_LOD0` : name; root.add(lod0); lods.push(g.index.length / 3);
  if (opts.lods) for (const [k, f] of [[1, .5], [2, .25]]) { const gl = R.generateRock({ ...P, detail: Math.max(6, Math.round(P.detail * f)) }), mm = new THREE.Mesh(meshGeo(gl), mats.outer); mm.name = `${name}_LOD${k}`; root.add(mm); lods.push(gl.index.length / 3); }
  if (opts.hulls) for (const h of rockHulls(R.toSoup(g), opts.lods ? `${name}_LOD0` : name, opts.hullCount, P.seed)) root.add(h);
  return { root, lods };
}
// pieces in rock space (they fit together as the intact rock), each pivoted at its centre of mass, each with its own hull
function piecesGroup(items, name, mats, hulls) {
  const root = new THREE.Group(); root.name = name; let k = 0;
  for (const { m: pm, com: c } of items) {
    const s = pm.soup, n = pm.nTri, ST = R.STRIDE, T3 = ST * 3, order = []; for (let t = 0; t < n; t++) if (s[t * T3 + 8] < .75) order.push(t); const nOuter = order.length; for (let t = 0; t < n; t++) if (s[t * T3 + 8] >= .75) order.push(t);
    const pos = new Float32Array(n * 9), nrm = new Float32Array(n * 9), uv = new Float32Array(n * 6);
    order.forEach((t, j) => {
      const fo = t * T3, inner = s[fo + 8] >= .75, fn = [s[fo + 3], s[fo + 4], s[fo + 5]], fT = inner ? normalize3(perp3(fn)) : null, fB = inner ? cross3(fn, fT) : null;
      for (let v = 0; v < 3; v++) {
        const o = t * T3 + v * ST, q = j * 3 + v, l = Math.hypot(s[o + 3], s[o + 4], s[o + 5]) || 1;
        pos[q * 3] = s[o] - c[0]; pos[q * 3 + 1] = s[o + 1] - c[1]; pos[q * 3 + 2] = s[o + 2] - c[2]; nrm[q * 3] = s[o + 3] / l; nrm[q * 3 + 1] = s[o + 4] / l; nrm[q * 3 + 2] = s[o + 5] / l;
        if (inner) { uv[q * 2] = (s[o] * fT[0] + s[o + 1] * fT[1] + s[o + 2] * fT[2]) / S.tile; uv[q * 2 + 1] = (s[o] * fB[0] + s[o + 1] * fB[1] + s[o + 2] * fB[2]) / S.tile; } else { uv[q * 2] = s[o + 6]; uv[q * 2 + 1] = s[o + 7]; }
      }
    });
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); pg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const ml = []; if (nOuter) { pg.addGroup(0, nOuter * 3, ml.length); ml.push(mats.outer); } if (n - nOuter) { pg.addGroup(nOuter * 3, (n - nOuter) * 3, ml.length); ml.push(mats.fresh); }
    const nm = `${name}_${String(k++).padStart(2, '0')}`, mesh = new THREE.Mesh(pg, ml); mesh.name = nm; mesh.position.set(c[0], c[1], c[2]); root.add(mesh);
    if (hulls) { const cm = R.measure(pm), h = hullOf(cm.supports.map((r) => [r[0] + cm.com[0] - c[0], r[1] + cm.com[1] - c[1], r[2] + cm.com[2] - c[2]]), `UCX_${nm}_00`); h.position.copy(mesh.position); root.add(h); }
  }
  return root;
}
let exporting = false, blankDmg = null;
const busy = (on, msg) => { exporting = on; $('#bExport').disabled = on; for (const b of document.querySelectorAll('.exportgo')) b.disabled = on; status(on ? msg : ''); };
async function exportZip() {
  if (exporting) return; if (!M) { toast('The surface maps are still building. Try again in a moment.'); return; }
  busy(true, 'Baking textures and writing files…'); await new Promise((r) => setTimeout(r, 30));
  try {
    const name = safeName(), size = S.atlas, opts = { lods: S.lods, hulls: S.hulls, hullCount: S.hullCount };
    const g = R.generateRock(S), { geo, maps } = bakeAtlas(g, size), mats = makeMaterials(name, maps, size); geo.dispose();
    const { root, lods } = rockGroup(S, g, name, mats, opts);
    const files = [{ name: `${name}.glb`, data: await toGLB(root) }];
    const manifest = {
      generator: 'Rock smasher', asset: name, units: 'metres', up: '+Y', created: new Date().toISOString(),
      rock: { type: S.type, form: S.form, ...(S.form === 'gem' ? { cut: S.gemcut, table: S.table, crown: S.crown, pavilion: S.pav } : {}), curve: S.curve, seed: S.seed, size: S.size, detail: S.detail, facets: S.facets, cut: S.cut, sharp: S.sharp, lumps: S.lumps, rough: S.rough, elong: S.elong, flat: S.flat, triangles: g.index.length / 3 },
      lods: opts.lods ? lods.map((t, i) => ({ mesh: `${name}_LOD${i}`, triangles: t })) : undefined,
      collision: opts.hulls ? { convention: 'UCX_<mesh>_NN convex hulls (Unreal imports them as collision; in Unity or Godot use each as a convex mesh collider and hide it)', wholeRockHulls: opts.hullCount } : undefined,
      surface: { preset: S.preset, params: S.par[S.preset], seed: S.texSeed, tileMetres: S.tile, wetness: S.wet },
      textures: { size: [size, size], layout: 'one atlas, 3 x 2 cells (one per cube face of the rock), shared by every LOD', albedo: `textures/${name}_albedo.png`, normal: `textures/${name}_normal_gl.png`, orm: `textures/${name}_orm.png`, height16: `textures/${name}_height16.png`, ...(M.emissive ? { emissive: `textures/${name}_emissive.png` } : {}), ...(M.ice ? { transmission: `textures/${name}_transmission.png`, ior: 1.31 } : {}) },
      parallax: { reliefMetres: +(S.depth * S.tile).toFixed(4), note: 'height16 is 16-bit, white = high, and already has the cracks cut in. Parallax depth = reliefMetres along the surface normal. The normal map is OpenGL (Y+); flip green for DirectX or Unreal. orm = occlusion (R), roughness (G), metallic (B).' },
    };
    const mine = pieces.filter((p) => p.rock === rock0);
    if (S.pieces && mine.length > 1) {
      files.push({ name: `${name}_pieces.glb`, data: await toGLB(piecesGroup(mine.map((p) => ({ m: p.m, com: p.meas.com })), `${name}_piece`, mats, opts.hulls)) });
      manifest.pieces = { file: `${name}_pieces.glb`, count: mine.length, note: 'The pieces you broke off, each its own mesh pivoted at its centre of mass and placed so they fit together as the intact rock. Fracture faces use a second material with the tiling stone texture, planar-mapped at one tile per tileMetres.' };
    }
    if (S.prefrac) {
      const m0 = R.toSoup(g), me = R.measure(m0), cells = R.fracture(m0, R.pickSites(m0, me.com, me.com, Math.round(S.shards * 1.5), S.seed * 7 + 3, .15), fracOpts());
      files.push({ name: `${name}_prefractured.glb`, data: await toGLB(piecesGroup(cells.map((c) => ({ m: c, com: R.measure(c).com })), `${name}_chunk`, mats, opts.hulls)) });
      manifest.prefractured = { file: `${name}_prefractured.glb`, count: cells.length, note: 'The intact rock already cut into chunks that sit in place. Swap it in for the whole rock at runtime and let your physics engine take over to break it.' };
    }
    const H = new Float32Array(size * size), hp = maps[3]; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const o = ((size - 1 - y) * size + x) * 4; H[y * size + x] = (hp[o] * 256 + hp[o + 1]) / 65535; }
    files.push({ name: manifest.textures.albedo, data: await pngOf(mats.cv.alb) }, { name: manifest.textures.normal, data: await pngOf(mats.cv.nrm) }, { name: manifest.textures.orm, data: await pngOf(mats.cv.orm) }, { name: manifest.textures.height16, data: png16(H, size, size) });
    if (mats.cv.x) files.push({ name: M.emissive ? manifest.textures.emissive : manifest.textures.transmission, data: await pngOf(mats.cv.x) });
    files.push({ name: 'manifest.json', data: JSON.stringify(manifest, null, 2) });
    mats.dispose();
    await saveBlob(new Blob([makeZip(files)], { type: 'application/zip' }), `${name}.zip`);
  } catch (e) { console.error(e); toast('Export failed: ' + (e.message || e)); }
  busy(false); inval();
}
// batch: many variations of the current type and stone, each a self-contained GLB (textures embedded)
async function exportBatch() {
  if (exporting) return; if (!M) { toast('The surface maps are still building. Try again in a moment.'); return; }
  const name = safeName(), n = S.batchN, size = Math.min(S.atlas, 1024), opts = { lods: S.lods, hulls: S.hulls, hullCount: S.hullCount }, files = [], list = [];
  if (!blankDmg) blankDmg = makeDamage(4); const keep = U.dmgMap.value; U.dmgMap.value = blankDmg.tex;   // variations are fresh, uncracked rocks
  busy(true, `Making ${n} variations…`);
  try {
    const rng = makeRng((Math.random() * 1e9) | 0);
    for (let i = 0; i < n; i++) {
      status(`Making variation ${i + 1} of ${n}…`); await new Promise((r) => setTimeout(r, 0));
      const P = { ...S, seed: 1 + Math.floor(rng() * 99999), size: snap(S.size * rng.range(.8, 1.2), .1, 8, .01) };
      for (const k in SHAPE_RANGE) { const [lo, hi, st] = SHAPE_RANGE[k]; P[k] = snap(S[k] + (rng() - .5) * .3 * (hi - lo), lo, hi, st); }
      const g = R.generateRock(P), { geo, maps } = bakeAtlas(g, size), vn = `${name}_${String(i + 1).padStart(2, '0')}`, mats = makeMaterials(vn, maps, size); geo.dispose();
      const { root, lods } = rockGroup(P, g, vn, mats, opts);
      files.push({ name: `${vn}.glb`, data: await toGLB(root) }); list.push({ file: `${vn}.glb`, seed: P.seed, size: P.size, triangles: lods }); mats.dispose();
    }
    files.push({ name: 'manifest.json', data: JSON.stringify({ generator: 'Rock smasher', batch: name, type: S.type, form: S.form, stone: S.preset, textureSize: size, lods: opts.lods, collision: opts.hulls ? 'UCX_<mesh>_NN convex hulls' : 'none', variations: list }, null, 2) });
    await saveBlob(new Blob([makeZip(files)], { type: 'application/zip' }), `${name}_batch_${n}.zip`);
  } catch (e) { console.error(e); toast('Batch export failed: ' + (e.message || e)); }
  U.dmgMap.value = keep; busy(false); inval();
}

/* ---------- rock types: a form, a shape recipe and the stones that suit it ---------- */
const FORMS = [['boulder', 'Boulder'], ['gem', 'Cut gem'], ['cluster', 'Crystal cluster'], ['point', 'Crystal point'], ['druze', 'Druzy geode'], ['burst', 'Crystal burst'], ['cubic', 'Cubic crystals'], ['geode', 'Split geode'], ['slab', 'Slab'], ['cliff', 'Cliff face'], ['canyon', 'Canyon wall'], ['tilted', 'Mountain slab'], ['spire', 'Spire'], ['hoodoo', 'Hoodoo'], ['arch', 'Arch'], ['horn', 'Curved fang']];
const TYPES = [
  { id: 'boulder', name: 'Rocky boulder', form: 'boulder', size: 1.2, shape: { facets: 10, cut: .55, sharp: .7, lumps: .35, rough: .45, elong: .25, flat: .2 }, mats: ['bgranite', 'bbasalt', 'blime', 'bmoss', 'rockface'] },
  { id: 'pebble', name: 'Smooth pebble', form: 'boulder', size: .4, shape: { facets: 0, cut: .3, sharp: .2, lumps: .16, rough: .03, elong: .4, flat: .5 }, mats: ['briver'] },
  { id: 'smooth', name: 'Smooth rock', form: 'boulder', size: 1, shape: { facets: 5, cut: .35, sharp: .05, lumps: .32, rough: .08, elong: .25, flat: .25 }, mats: ['briver', 'blime', 'bsand'] },
  { id: 'marble', name: 'Smooth marble', form: 'boulder', size: .9, shape: { facets: 4, cut: .3, sharp: .05, lumps: .2, rough: .02, elong: .2, flat: .2 }, mats: ['marble', 'travertine', 'granite'] },
  { id: 'gold', name: 'Gold nugget', form: 'boulder', size: .35, shape: { facets: 3, cut: .4, sharp: .05, lumps: .85, rough: .3, elong: .35, flat: .3 }, mats: ['bgold'] },
  { id: 'obsidian', name: 'Obsidian shard', form: 'boulder', size: .8, shape: { facets: 18, cut: .85, sharp: 1, lumps: .1, rough: .02, elong: .5, flat: .3 }, mats: ['bobsid'] },
  { id: 'arch', name: 'Stone arch', form: 'arch', size: 2.2, shape: { facets: 6, cut: .4, sharp: .4, lumps: .45, rough: .4, elong: 0, flat: 0 }, mats: ['bsand', 'blime', 'bgranite'] },
  { id: 'spire', name: 'Rock spire', form: 'spire', size: 2, shape: { facets: 9, cut: .5, sharp: .7, lumps: .4, rough: .45, elong: 0, flat: 0 }, mats: ['bbasalt', 'bgranite', 'bsand'] },
  { id: 'hoodoo', name: 'Hoodoo', form: 'hoodoo', size: 2, shape: { facets: 4, cut: .3, sharp: .3, lumps: .4, rough: .4, elong: 0, flat: 0 }, mats: ['bsand', 'blime'] },
  { id: 'slab', name: 'Slate slab', form: 'slab', size: 1.4, shape: { facets: 12, cut: .5, sharp: .9, lumps: .15, rough: .2, elong: .3, flat: .2 }, mats: ['bslate', 'bsand'] },
  { id: 'cliff', name: 'Cliff face', form: 'cliff', size: 5, shape: { facets: 6, cut: .35, sharp: .8, lumps: .3, rough: .5, elong: 0, flat: 0 }, mats: ['rockface', 'bgranite', 'cliff', 'bbasalt', 'mossycliff'] },
  { id: 'canyon', name: 'Canyon wall', form: 'canyon', size: 6, shape: { facets: 4, cut: .3, sharp: .6, lumps: .3, rough: .45, elong: 0, flat: 0 }, mats: ['bsand', 'cliff', 'blime'], par: { bsand: { tone: 'banded', layers: 14, warp: .15 } } },
  { id: 'mtslab', name: 'Mountain slab', form: 'tilted', size: 4.5, shape: { facets: 10, cut: .45, sharp: .9, lumps: .2, rough: .35, elong: .2, flat: 0 }, mats: ['bslate', 'bgranite', 'rockface'] },
  { id: 'fang', name: 'Curved fang', form: 'horn', size: 1.8, shape: { facets: 8, cut: .45, sharp: .8, lumps: .25, rough: .3, elong: 0, flat: 0 }, mats: ['bbasalt', 'bobsid', 'bgranite'] },
  { id: 'gem', name: 'Cut gem', form: 'gem', gemcut: 'brilliant', size: .5, density: 3900, shape: {}, mats: ['bgem'], par: { bgem: { tone: 'ruby', silk: 0, inclusions: .05, zoning: .2 } } },
  { id: 'diamond', name: 'Diamond', form: 'gem', gemcut: 'brilliant', size: .45, density: 3500, shape: {}, mats: ['bgem'], par: { bgem: { tone: 'diamond', silk: 0, inclusions: 0, zoning: 0 } } },
  { id: 'emeraldcut', name: 'Emerald cut', form: 'gem', gemcut: 'emerald', size: .55, density: 2700, shape: {}, mats: ['bgem'], par: { bgem: { tone: 'emerald', silk: 0, inclusions: .04, zoning: .15 } } },
  { id: 'gemhex', name: 'Hexagon gem', form: 'gem', gemcut: 'hexagon', size: .5, density: 4000, shape: {}, mats: ['bgem'], par: { bgem: { tone: 'sapphire', silk: 0, inclusions: .03, zoning: .25 } } },
  { id: 'shale', name: 'Shale', form: 'slab', size: 1.3, shape: { facets: 10, cut: .45, sharp: .85, lumps: .2, rough: .35, elong: .35, flat: .3 }, mats: ['bshale'] },
  { id: 'gneiss', name: 'Gneiss', form: 'boulder', size: 1.2, shape: { facets: 8, cut: .45, sharp: .55, lumps: .35, rough: .35, elong: .3, flat: .2 }, mats: ['bgneiss'] },
  { id: 'schist', name: 'Schist', form: 'slab', size: 1.2, shape: { facets: 9, cut: .45, sharp: .7, lumps: .3, rough: .45, elong: .25, flat: .15 }, mats: ['bschist'] },
  { id: 'conglom', name: 'Conglomerate', form: 'boulder', size: 1.1, shape: { facets: 5, cut: .35, sharp: .35, lumps: .45, rough: .5, elong: .25, flat: .25 }, mats: ['bconglom'] },
  { id: 'breccia', name: 'Breccia', form: 'boulder', size: 1.1, shape: { facets: 12, cut: .55, sharp: .8, lumps: .3, rough: .4, elong: .2, flat: .2 }, mats: ['bbreccia'] },
  { id: 'pumice', name: 'Pumice', form: 'boulder', size: .6, density: 650, shape: { facets: 3, cut: .3, sharp: .2, lumps: .55, rough: .55, elong: .35, flat: .25 }, mats: ['bpumice'] },
  { id: 'tuff', name: 'Tuff hoodoo', form: 'hoodoo', size: 2.2, density: 1600, shape: { facets: 4, cut: .3, sharp: .3, lumps: .45, rough: .45, elong: 0, flat: 0 }, mats: ['btuff'] },
  { id: 'diorite', name: 'Diorite', form: 'boulder', size: 1.1, shape: { facets: 7, cut: .4, sharp: .5, lumps: .35, rough: .3, elong: .25, flat: .2 }, mats: ['bdiorite'] },
  { id: 'quartzite', name: 'Quartzite', form: 'boulder', size: 1, shape: { facets: 11, cut: .55, sharp: .75, lumps: .25, rough: .2, elong: .2, flat: .2 }, mats: ['bquartzite'] },
  { id: 'serpentine', name: 'Serpentinite', form: 'boulder', size: .9, shape: { facets: 4, cut: .3, sharp: .2, lumps: .35, rough: .1, elong: .3, flat: .25 }, mats: ['bserp'] },
  { id: 'amcluster', name: 'Amethyst cluster', form: 'cluster', size: .8, detail: 64, matrix: [.34, .31, .3], shape: { facets: 11, cut: .45, sharp: .55, lumps: .35, rough: .3, elong: .45, flat: .35 }, mats: ['bamethyst'] },
  { id: 'qzcluster', name: 'Quartz cluster', form: 'cluster', size: .9, detail: 64, matrix: [.42, .38, .34], shape: { facets: 14, cut: .5, sharp: .7, lumps: .3, rough: .3, elong: .35, flat: .55 }, mats: ['bquartz'] },
  { id: 'qzpoint', name: 'Quartz point', form: 'point', size: .7, detail: 64, matrix: [.4, .37, .33], shape: { facets: 5, cut: .4, sharp: .7, lumps: .2, rough: .2, elong: .5, flat: .3 }, mats: ['bquartz'], par: { bquartz: { tone: 'smoky' } } },
  { id: 'crystal', name: 'Crystal geode', form: 'druze', size: .7, detail: 72, matrix: [.52, .49, .45], shape: { facets: 10, cut: .3, sharp: .6, lumps: .4, rough: .35, elong: .4, flat: .3 }, mats: ['bamethyst', 'bquartz', 'crystals'] },
  { id: 'emerald', name: 'Emerald columns', form: 'point', size: .6, detail: 64, matrix: [.36, .34, .31], shape: { facets: 6, cut: .3, sharp: .08, lumps: .25, rough: .2, elong: .7, flat: .4 }, mats: ['bberyl'] },
  { id: 'selenite', name: 'Selenite burst', form: 'burst', size: .9, detail: 64, matrix: [.6, .56, .5], shape: { facets: 12, cut: .5, sharp: .25, lumps: .2, rough: .2, elong: .35, flat: 0 }, mats: ['bselenite'] },
  { id: 'gemcluster', name: 'Gem crystals', form: 'cluster', size: .5, detail: 64, matrix: [.3, .28, .27], shape: { facets: 7, cut: .4, sharp: .9, lumps: .3, rough: .3, elong: .7, flat: .5 }, mats: ['bgem'] },
  { id: 'fluorite', name: 'Fluorite cubes', form: 'cubic', size: .6, detail: 64, matrix: [.35, .33, .3], shape: { facets: 10, cut: .3, sharp: .2, lumps: .3, rough: .2, elong: .2, flat: .4 }, mats: ['bfluorite'] },
  { id: 'pyrite', name: 'Pyrite cubes', form: 'cubic', size: .45, detail: 64, matrix: [.3, .29, .27], shape: { facets: 12, cut: .3, sharp: .92, lumps: .3, rough: .2, elong: .1, flat: .5 }, mats: ['bpyrite'] },
  { id: 'bismuth', name: 'Bismuth crystal', form: 'cubic', size: .5, detail: 64, matrix: [.45, .45, .46], shape: { facets: 10, cut: .3, sharp: 1, lumps: .2, rough: .1, elong: .3, flat: .2 }, mats: ['bbismuth'] },
  { id: 'longqz', name: 'Long quartz crystals', form: 'cluster', size: 1.1, detail: 72, matrix: [.4, .37, .33], shape: { facets: 9, cut: .35, sharp: .6, lumps: .3, rough: .25, elong: .08, flat: .2 }, curve: 2.1, mats: ['bquartz'], par: { bquartz: { tone: 'clear', lines: .7 } } },
  { id: 'wand', name: 'Crystal wand', form: 'point', size: 1, detail: 72, matrix: [.38, .35, .32], shape: { facets: 3, cut: .3, sharp: .8, lumps: .15, rough: .15, elong: .15, flat: .2 }, curve: 2.3, mats: ['bquartz', 'bamethyst'], par: { bquartz: { tone: 'smoky' } } },
  { id: 'tourmaline', name: 'Tourmaline needles', form: 'cluster', size: 1, detail: 72, matrix: [.62, .6, .56], shape: { facets: 14, cut: .45, sharp: .08, lumps: .3, rough: .2, elong: .03, flat: .3 }, curve: 2.2, mats: ['btourm'] },
  { id: 'stibnite', name: 'Stibnite spray', form: 'cluster', size: 1, detail: 72, matrix: [.36, .34, .32], shape: { facets: 18, cut: .5, sharp: .2, lumps: .3, rough: .2, elong: 0, flat: .9 }, curve: 2.2, mats: ['bstib'] },
  { id: 'geode', name: 'Split geode', form: 'geode', size: .7, detail: coarse ? 70 : 96, matrix: [.5, .47, .42], shape: { facets: 10, cut: .3, sharp: .6, lumps: .35, rough: .35, elong: .4, flat: .3 }, mats: ['bamethyst', 'bquartz', 'bfluorite'] },
  { id: 'glowcrystal', name: 'Glowing crystals', form: 'cluster', size: .9, detail: 64, matrix: [.2, .2, .22], glow: 1.1, shape: { facets: 12, cut: .5, sharp: .6, lumps: .35, rough: .3, elong: .4, flat: .45 }, mats: ['bberyl', 'bamethyst', 'bquartz'], par: { bquartz: { tone: 'clear', milky: .15 }, bberyl: { tone: 'aqua', jardin: .1 } } },
  { id: 'lava', name: 'Lava rock', form: 'boulder', size: 1, shape: { facets: 4, cut: .4, sharp: .3, lumps: .7, rough: .6, elong: .2, flat: .25 }, mats: ['bmagma', 'lava', 'scoria'] },
  { id: 'magma', name: 'Magma boulder', form: 'boulder', size: 1.3, shape: { facets: 5, cut: .4, sharp: .4, lumps: .5, rough: .45, elong: .2, flat: .2 }, mats: ['bmagma'], par: { bmagma: { glow: .75 } } },
  { id: 'lavabomb', name: 'Lava bomb', form: 'boulder', size: .7, shape: { facets: 0, cut: .3, sharp: .2, lumps: .45, rough: .35, elong: .8, flat: .25 }, mats: ['bmagma', 'bveins'], par: { bmagma: { heat: 'yellow', plates: 10 } } },
  { id: 'magmavein', name: 'Magma-veined rock', form: 'boulder', size: 1.1, shape: { facets: 12, cut: .55, sharp: .8, lumps: .3, rough: .35, elong: .2, flat: .2 }, mats: ['bveins'] },
  { id: 'lavaflow', name: 'Lava flow slab', form: 'slab', size: 1.8, shape: { facets: 4, cut: .3, sharp: .3, lumps: .35, rough: .4, elong: .3, flat: .1 }, mats: ['lava'], par: { lava: { style: 'flow', glow: .6 } } },
  { id: 'volcanic', name: 'Volcanic cliff', form: 'cliff', size: 5, shape: { facets: 6, cut: .35, sharp: .8, lumps: .3, rough: .5, elong: 0, flat: 0 }, mats: ['bveins', 'bmagma'] },
  { id: 'ice', name: 'Ice block', form: 'boulder', size: 1, shape: { facets: 16, cut: .7, sharp: .95, lumps: .1, rough: .05, elong: .2, flat: .15 }, mats: ['bclear', 'glacier', 'fracturedice'] },
  { id: 'iceberg', name: 'Iceberg chunk', form: 'boulder', size: 1.6, shape: { facets: 12, cut: .6, sharp: .7, lumps: .4, rough: .15, elong: .3, flat: .1 }, mats: ['bglacier'] },
  { id: 'icicle', name: 'Icicle', form: 'spire', size: 1.4, shape: { facets: 3, cut: .2, sharp: .3, lumps: .15, rough: .08, elong: 0, flat: 0 }, mats: ['bclear'], par: { bclear: { tint: 'clear', frost: .1 } } },
  { id: 'iceshard', name: 'Ice shard', form: 'boulder', size: .9, shape: { facets: 20, cut: .85, sharp: 1, lumps: .05, rough: .02, elong: .6, flat: .3 }, mats: ['bclear', 'fracturedice'] },
  { id: 'icesheet', name: 'Lake ice slab', form: 'slab', size: 1.6, shape: { facets: 10, cut: .5, sharp: .95, lumps: .05, rough: .02, elong: .3, flat: .2 }, mats: ['bfrost', 'bclear'] },
  { id: 'icecliff', name: 'Ice cliff', form: 'cliff', size: 5, shape: { facets: 8, cut: .4, sharp: .8, lumps: .25, rough: .25, elong: 0, flat: 0 }, mats: ['bglacier'] },
];
const SHAPE_RANGE = { facets: [0, 26, 1], cut: [0, 1, .01], sharp: [0, 1, .01], lumps: [0, 1, .01], rough: [0, 1, .01], elong: [0, 1.2, .01], flat: [0, .9, .01] };
const snap = (v, lo, hi, st) => +cl(Math.round(v / st) * st, lo, hi).toFixed(4);
/* random values for one material: variants picked freely, sliders kept within reach of their defaults so it still reads as that stone */
function randomizeSurface(keepStone) {
  const t = TYPES.find((x) => x.id === S.type), pool = (t ? t.mats : ROCKS.map((p) => p.id)).filter(presetOf);
  if (!keepStone && pool.length) S.preset = pool[Math.floor(Math.random() * pool.length)];
  const p = presetOf(S.preset), P = S.par[S.preset];
  for (const a of p.sel || []) P[a[0]] = a[2][Math.floor(Math.random() * a[2].length)][0];
  for (const a of p.p) { if (a[0] === 'tiles') continue; P[a[0]] = snap(a[5] + (Math.random() - .5) * .7 * (a[3] - a[2]), a[2], a[3], a[4]); }
  S.texSeed = 1 + Math.floor(Math.random() * 99); S.tile = snap(cl(S.size * (.45 + .5 * Math.random()), .3, 3), .3, 3, .05);
  S.depth = snap(p.look.depth * DEPTH_K * (.8 + .4 * Math.random()), 0, .15, .001);
}
function applyType(id, random) {
  const t = TYPES.find((x) => x.id === id) || TYPES[0];
  S.density = t.density || 2600; if (t.gemcut) { S.gemcut = random ? Object.keys(R.GEM_CUTS)[Math.floor(Math.random() * Object.keys(R.GEM_CUTS).length)] : t.gemcut; S.glen = 0; } S.detail = t.detail ? (coarse ? Math.round(t.detail * .8) : t.detail) : DETAIL0; S.cglow = t.glow || 0; U.matrixCol.value.setRGB(...(t.matrix || [.3, .28, .26]), THREE.SRGBColorSpace); S.type = t.id; S.form = t.form; S.curve = random ? snap((t.curve || 1) * (.8 + .45 * Math.random()), .5, 2.5, .01) : (t.curve || 1);
  S.size = random ? snap(t.size * (.8 + .4 * Math.random()), .15, 8, .05) : t.size;
  for (const k in t.shape) { const [lo, hi, st] = SHAPE_RANGE[k]; S[k] = random ? snap(t.shape[k] + (Math.random() - .5) * .3 * (hi - lo), lo, hi, st) : t.shape[k]; }
  if (random) { S.seed = 1 + Math.floor(Math.random() * 99999); randomizeSurface(false); }
  else { S.preset = t.mats.find(presetOf) || S.preset; if (t.par?.[S.preset]) Object.assign(S.par[S.preset], t.par[S.preset]); S.depth = presetOf(S.preset).look.depth * DEPTH_K; S.tile = snap(cl(S.size * .7, .3, 3), .3, 3, .05); }
  syncUniforms(); buildPanels(); rebuildRock(); regenMaps(10);
}
const randomRock = () => applyType(TYPES[Math.floor(Math.random() * TYPES.length)].id, true);

/* ---------- controls ---------- */
function slider(parent, label, obj, key, min, max, step, onChange, fmt = (v) => (+v).toFixed(step < .1 ? 2 : step < 1 ? 1 : 0)) {
  const id = 'c' + (seq++), out = el('output', { textContent: fmt(obj[key]) }), inp = el('input', { type: 'range', id, min, max, step, value: obj[key] });
  inp.addEventListener('input', () => { obj[key] = +inp.value; out.textContent = fmt(obj[key]); onChange(); });
  parent.append(el('div', { className: 'row' }, el('label', { htmlFor: id, textContent: label }), out, inp)); return inp;
}
function select(parent, label, obj, key, options, onChange) {
  const id = 'c' + (seq++), sel = el('select', { id }); for (const [v, t] of options) sel.append(el('option', { value: v, textContent: t })); sel.value = obj[key];
  sel.addEventListener('change', () => { obj[key] = typeof obj[key] === 'number' ? +sel.value : sel.value; onChange(); });
  parent.append(el('div', { className: 'row' }, el('label', { htmlFor: id, textContent: label }), el('span'), sel)); return sel;
}
function check(parent, label, obj, key, onChange) {
  const id = 'c' + (seq++), inp = el('input', { type: 'checkbox', id, checked: obj[key] }); inp.addEventListener('change', () => { obj[key] = inp.checked; onChange(); });
  parent.append(el('label', { className: 'check', htmlFor: id }, inp, label));
}
const h2 = (parent, t) => parent.append(el('h2', { textContent: t }));
const note = (parent, t) => parent.append(el('p', { className: 'note', textContent: t }));
let seedInp, texBox;
function buildPanels() {
  for (const id of ['shape', 'surface', 'smash', 'export']) $('#p-' + id).replaceChildren();
  const sh = $('#p-shape'), reb = () => rebuildRock(90);
  h2(sh, 'Type');
  select(sh, 'Rock type', S, 'type', TYPES.map((t) => [t.id, t.name]), () => applyType(S.type, false));
  select(sh, 'Form', S, 'form', FORMS, () => { rebuildRock(); buildPanels(); });
  slider(sh, 'Bend and height', S, 'curve', .5, 2.5, .01, reb);
  if (S.form === 'gem') {
    h2(sh, 'Gem');
    select(sh, 'Cut', S, 'gemcut', Object.entries(R.GEM_CUTS), reb);
    slider(sh, 'Table (flat top)', S, 'table', .25, .85, .01, reb);
    slider(sh, 'Crown height', S, 'crown', .08, .6, .01, reb);
    slider(sh, 'Pavilion depth', S, 'pav', .3, 1.5, .01, reb);
    slider(sh, 'Length', S, 'glen', 0, 3, .05, reb, (v) => (v ? v.toFixed(2) + '×' : 'auto'));
    slider(sh, 'Fire (rainbow)', S, 'fire', 0, 1.5, .01, syncPost);
    note(sh, 'Any stone works on a gem. Gem, ice and crystal stones get brilliance and fire; pick the gem colour on the Surface tab.');
  }
  h2(sh, 'Rock');
  seedInp = el('input', { type: 'number', id: 'seed', value: S.seed, min: 1, max: 999999, step: 1, ariaLabel: 'Seed' });
  seedInp.addEventListener('change', () => { S.seed = Math.max(1, Math.round(+seedInp.value || 1)); rebuildRock(); });
  sh.append(el('div', { className: 'row' }, el('label', { htmlFor: 'seed', textContent: 'Seed' }), el('span'), el('div', { className: 'seedrow', style: 'grid-column:1/-1' }, seedInp)));
  slider(sh, 'Size', S, 'size', .15, 8, .05, reb, (v) => v.toFixed(2) + ' m');
  slider(sh, 'Stretch', S, 'elong', 0, 1.2, .01, reb);
  slider(sh, 'Flatten', S, 'flat', 0, .9, .01, reb);
  h2(sh, 'Chisel');
  slider(sh, 'Flat faces', S, 'facets', 0, 26, 1, reb);
  slider(sh, 'Cut depth', S, 'cut', 0, 1, .01, reb);
  slider(sh, 'Edge sharpness', S, 'sharp', 0, 1, .01, reb);
  h2(sh, 'Weathering');
  slider(sh, 'Lumps', S, 'lumps', 0, 1, .01, reb);
  slider(sh, 'Roughness', S, 'rough', 0, 1, .01, reb);
  slider(sh, 'Mesh detail', S, 'detail', 12, 72, 2, reb, (v) => `${(12 * v * v).toLocaleString()} tris`);
  h2(sh, 'Scatter');
  slider(sh, 'Rocks around it', S, 'scatter', 4, 40, 1, () => {});
  const sb = el('button', { className: 'btn', type: 'button', textContent: 'Scatter a field' }); sb.addEventListener('click', scatterField); sh.append(sb);
  note(sh, 'Scatters smaller rocks, pebbles and (for crystal types) crystal clusters of the same stone around the main rock. For a gem it scatters gems in random cuts and colours. Each can be hit and broken. Rebuild clears them.');
  h2(sh, 'Notes');
  note(sh, 'Crystal forms read the sliders differently: Flat faces = number of crystals, Stretch = crystal thickness, Flatten = how wide they fan out, Cut depth = length variety, Edge sharpness = tip length (cubes: how aligned they are), Bend and height = crystal length.');
  note(sh, 'A type sets the form, a shape recipe and a matching stone. Bend and height affects every form except the boulder: ledge height on cliffs and canyon walls, tilt on mountain slabs. Changing the shape rebuilds the rock in one piece.');

  const su = $('#p-surface');
  const rs = el('button', { className: 'btn', type: 'button', textContent: 'Randomize surface' }); rs.addEventListener('click', () => { randomizeSurface(true); syncUniforms(); buildPanels(); regenMaps(10); }); su.append(rs);
  h2(su, 'Material');
  select(su, 'Stone', S, 'preset', ROCKS.map((p) => [p.id, p.name]), () => { buildTexParams(); const lk = presetOf(S.preset).look; if (lk) { S.depth = cl(lk.depth * DEPTH_K, .002, .15); depthInp.value = S.depth; depthInp.dispatchEvent(new Event('input')); } regenMaps(10); });
  texBox = el('div', { style: 'display:flex;flex-direction:column;gap:12px' }); su.append(texBox); buildTexParams();
  h2(su, 'Parallax');
  const depthInp = slider(su, 'Relief depth', S, 'depth', 0, .15, .001, syncUniforms, (v) => `${(v * S.tile * 100).toFixed(1)} cm`);
  slider(su, 'Crack depth', S, 'crack', 0, 1, .01, syncUniforms);
  slider(su, 'Texture scale', S, 'tile', .3, 3, .05, () => { syncUniforms(); depthInp.dispatchEvent(new Event('input')); }, (v) => v.toFixed(2) + ' m per tile');
  select(su, 'Parallax quality', S, 'quality', [[0, 'Fast'], [1, 'Balanced'], [2, 'Sharp']], syncUniforms);
  select(su, 'Texture size', S, 'texSize', [[512, '512 px (fast)'], [1024, '1024 px'], [2048, '2048 px (sharpest)']], () => regenMaps(10));
  check(su, 'Relief self-shadows', S, 'shadows', syncUniforms);
  slider(su, 'Light on relief', S, 'relief', .5, 3, .05, syncUniforms, (v) => v.toFixed(2) + '×');
  slider(su, 'Grain through stone', S, 'grain', 0, 2, .05, syncGrain, (v) => GRAIN[S.preset] ? (v ? v.toFixed(2) + '×' : 'off') : 'none for this stone');
  check(su, 'Smooth edges (TAA)', S, 'taa', syncTAA);
  select(su, 'Performance', S, 'perf', [['auto', 'Auto'], ['high', 'High'], ['low', 'Low (phones)']], () => { autoLow = false; applyPerf(); buildPanels(); });
  h2(su, 'Light');
  select(su, 'Sky and lighting', S, 'sky', Object.entries(SKIES).map(([k, v]) => [k, v.name]), applySky);
  check(su, 'Sun orbits', S, 'orbit', () => { placeSun(); buildPanels(); });
  if (S.orbit) { slider(su, 'Orbit speed', S, 'orbitSpeed', 0, 6, .1, placeSun, (v) => v ? v.toFixed(1) + ' laps a minute' : 'paused'); slider(su, 'Sun height', S, 'sunHeight', 25, 85, 1, placeSun, (v) => v + '°'); }
  check(su, 'Sun halo', S, 'halo', placeSun);
  slider(su, 'Wetness', S, 'wet', 0, 1, .01, syncPost);
  slider(su, 'Ice clarity', S, 'clarity', 0, 1, .01, syncPost);
  slider(su, 'Lava glow', S, 'glow', 0, 5, .05, syncPost);
  slider(su, 'Crystal glow', S, 'cglow', 0, 3, .05, syncPost);
  slider(su, 'Bloom', S, 'bloom', 0, 2, .05, syncPost);
  note(su, 'Ice clarity sets how much light passes through clear ice. Lava glow is the emissive layer on molten cracks, fracture faces and fresh hits.');

  const sm = $('#p-smash');
  h2(sm, 'Hits');
  slider(sm, 'Hit power', S, 'power', .15, 1, .01, () => {});
  slider(sm, 'Toughness', S, 'tough', .3, 3, .05, () => { for (const p of pieces) { const f = p.hp / p.hpMax; p.hpMax = hpFor(p.meas.vol); p.hp = p.hpMax * f; } updateHud(); });
  slider(sm, 'Crack spread', S, 'spread', .3, 2, .05, () => {});
  slider(sm, 'Shards per break', S, 'shards', 2, 12, 1, () => {});
  slider(sm, 'Rough break faces', S, 'roughBreak', 0, 2, .05, () => {}, (v) => v ? v.toFixed(2) + '×' : 'flat');
  check(sm, 'Slow motion when something breaks', S, 'slowmo', () => {});
  check(sm, 'Sound', S, 'sound', () => {});
  note(sm, 'Hammer: balanced cracks and breaks. Pick: deep, narrow cracks that split off big chunks. Blast: tap to set a charge; it goes off a second later and shatters and throws everything nearby. Replay shows the last break in slow motion.');
  note(sm, 'Each tap grows a branching crack from the impact. When a piece runs out of integrity it splits round the point you hit: small shards near the impact, bigger chunks further away. Keep hitting the pieces to break them down further.');

  const ex = $('#p-export');
  h2(ex, 'Export');
  const nid = 'c' + (seq++), nm = el('input', { type: 'text', id: nid, value: S.name, maxLength: 40 }); nm.addEventListener('input', () => { S.name = nm.value; });
  ex.append(el('div', { className: 'row' }, el('label', { htmlFor: nid, textContent: 'File name' }), el('span'), nm));
  select(ex, 'Texture atlas', S, 'atlas', [[1024, '1024 px'], [2048, '2048 px'], [4096, '4096 px']], () => {});
  check(ex, 'Include the broken pieces', S, 'pieces', () => {});
  check(ex, 'Pre-fractured version (cut, not moved)', S, 'prefrac', () => {});
  check(ex, 'LODs (full, half, quarter detail)', S, 'lods', () => {});
  check(ex, 'Collision hulls (UCX)', S, 'hulls', () => {});
  slider(ex, 'Hulls for the whole rock', S, 'hullCount', 1, 16, 1, () => {});
  const go = el('button', { className: 'btn primary exportgo', type: 'button', textContent: 'Download .zip' }); go.addEventListener('click', exportZip); ex.append(go);
  note(ex, 'The zip holds the rock as a GLB (with LODs and collision hulls if ticked), baked albedo, normal and occlusion/roughness maps, a 16-bit height map for parallax, and a manifest. Cracks you made are baked in. Broken pieces and a pre-fractured version come as extra GLBs, each piece with its own hull.');
  h2(ex, 'Batch');
  select(ex, 'Variations', S, 'batchN', [[5, '5'], [10, '10'], [20, '20']], () => {});
  const gb = el('button', { className: 'btn exportgo', type: 'button', textContent: 'Download batch .zip' }); gb.addEventListener('click', exportBatch); ex.append(gb);
  note(ex, 'Makes that many new variations of the current rock type and stone (shape and seed varied, no cracks), each a self-contained GLB with embedded 1024 px textures, LODs and hulls as ticked above.');
}
function buildTexParams() {
  texBox.replaceChildren(); const p = presetOf(S.preset), P = S.par[S.preset];
  for (const a of p.sel || []) select(texBox, a[1], P, a[0], a[2], () => regenMaps(10));
  for (const a of p.p) slider(texBox, a[1], P, a[0], a[2], a[3], a[4], () => regenMaps(180));
  slider(texBox, 'Pattern seed', S, 'texSeed', 1, 99, 1, () => regenMaps(180));
}
const panel = $('#panel'), bPanel = $('#bPanel');
function openPanel(on, tab) {
  panel.classList.toggle('open', on); $('#app').classList.toggle('sheet', on); bPanel.setAttribute('aria-expanded', on);
  if (tab) for (const b of document.querySelectorAll('#tabs [data-t]')) { const sel = b.dataset.t === tab; b.setAttribute('aria-selected', sel); $('#p-' + b.dataset.t).classList.toggle('on', sel); }
}
for (const b of document.querySelectorAll('#tabs [data-t]')) b.addEventListener('click', () => openPanel(true, b.dataset.t));
bPanel.addEventListener('click', () => openPanel(!panel.classList.contains('open')));
$('#close').addEventListener('click', () => openPanel(false));
$('#bNew').addEventListener('click', randomRock);
for (const b of document.querySelectorAll('#tools [data-tool]')) b.addEventListener('click', () => { S.tool = b.dataset.tool; for (const x of document.querySelectorAll('#tools [data-tool]')) x.setAttribute('aria-pressed', x === b); });
$('#bReplay').addEventListener('click', () => (replay ? endReplay() : startReplay()));
$('#bReset').addEventListener('click', () => rebuildRock());
$('#bExport').addEventListener('click', () => openPanel(true, 'export'));

/* ---------- start ---------- */
(async function start() {
  applyPerf(); syncTAA(); syncUniforms(); applySky(); doRebuild(); requestAnimationFrame(frame);
  try {
    const meta = await call(pool[0], { type: 'meta' }); PRESETS = meta.presets; CAVITY = meta.cavity;
    for (const [n, ids] of meta.biomes) for (const id of ids) BIO_OF[id] = n;
    for (const p of PRESETS) if (p.p) S.par[p.id] = defaultsOf(p);
    const mine = ['bgranite', 'bsand', 'bbasalt', 'blime', 'bslate', 'bmoss', 'briver', 'bgold', 'bobsid', 'bclear', 'bglacier', 'bfrost', 'bmagma', 'bveins', 'bquartz', 'bamethyst', 'bberyl', 'bfluorite', 'bselenite', 'bgem', 'bpyrite', 'bbismuth', 'btourm', 'bstib', 'bshale', 'bgneiss', 'bschist', 'bconglom', 'bbreccia', 'bpumice', 'btuff', 'bdiorite', 'bquartzite', 'bserp'];
    const want = [...mine, ...(meta.biomes.find((b) => b[0] === 'Rock and mountain')?.[1] || []).filter((id) => !mine.includes(id)), 'rocky', 'granite', 'marble', 'travertine', 'glacier', 'fracturedice'];
    ROCKS = want.map(presetOf).filter((p) => p && p.id !== 'gravel');
    S.par.marble.tiles = 1; S.par.travertine.tiles = 1;
    if (!presetOf(S.preset)) S.preset = ROCKS[0].id;
    S.depth = presetOf(S.preset).look.depth * DEPTH_K; syncUniforms(); buildPanels(); regenMaps(0);
  } catch (e) { console.error(e); toast('Could not start the texture library: ' + e.message); }
})();
window.__rock = { get phys() { return !!phys; }, syncGrain, taa, halo, camera, S, U, hitAt, exportBatch, scatterField, applySky, get replaying() { return !!replay; }, startReplay, applyType, randomRock, TYPES, get pieces() { return pieces; }, exportZip, rebuildRock };
