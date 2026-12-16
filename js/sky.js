// Sky and lighting presets: a sky dome plus the light, ambient and reflection colours the rock shader uses.
import * as THREE from 'three';

// colours are linear. sun: direction, colour (intensity folded in); sky: top, horizon, below; torch: a warm light near the rock (cave)
export const SKIES = {
  day: { name: 'Day', sun: [3.2, 6, 2.6], sunCol: [2.15, 1.95, 1.7], top: [.17, .32, .7], hor: [.62, .7, .8], low: [.16, .14, .12], amb: 1, ground: 0xffffff, stars: 0, torch: 0 },
  sunset: { name: 'Sunset', sun: [5, 1.1, -2.2], sunCol: [2.6, 1.25, .5], top: [.1, .12, .32], hor: [1, .48, .22], low: [.12, .08, .07], amb: .85, ground: 0xd8c0b0, stars: 0, torch: 0 },
  night: { name: 'Night', sun: [-2, 5, 3], sunCol: [.32, .4, .62], top: [.006, .01, .028], hor: [.03, .04, .075], low: [.015, .015, .02], amb: .7, ground: 0x8890a0, stars: 1, torch: 0 },
  cave: { name: 'Cave', sun: [1, 6, 1], sunCol: [.05, .05, .06], top: [.012, .011, .01], hor: [.025, .021, .018], low: [.01, .009, .008], amb: .5, ground: 0xa09080, stars: 0, torch: 1 },
};

export function makeSkyDome(scene) {
  const u = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, low: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, stars: { value: 0 }, cave: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 top, hor, low, sunCol, sunDir; uniform float stars, cave; varying vec3 vD;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      void main(){
        vec3 d = normalize(vD); float y = d.y;
        vec3 c = y > 0.0 ? mix(hor, top, pow(clamp(y, 0.0, 1.0), 0.55)) : mix(hor, low, clamp(-y * 4.0, 0.0, 1.0));
        float sd = max(dot(d, normalize(sunDir)), 0.0);
        c += sunCol * (pow(sd, 900.0) * 6.0 + pow(sd, 12.0) * 0.12) * (1.0 - cave);
        if(stars > 0.0 && y > 0.0){ vec3 g = floor(d * 300.0); float s = step(0.9975, h(g)) * h(g + 1.0); c += vec3(0.9, 0.95, 1.0) * s * 1.6 * smoothstep(0.0, 0.25, y); }
        if(cave > 0.0){ float n = h(floor(d * 18.0)) * 0.5 + h(floor(d * 47.0)) * 0.3; c *= 0.7 + 0.6 * n; }
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(80, 32, 16), mat); dome.frustumCulled = false; dome.renderOrder = -1; scene.add(dome);
  return { dome, u };
}
