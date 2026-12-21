import * as THREE from './vendor/three.module.min.js';
import { PLANET, WOLKEN } from './hintergrund.mjs';

// Der Planet dreht sich, die Wolken ziehen darüber, ein kleiner Mond kreist, feiner Staub treibt vorbei.

const LUFT = 1.3; // so weit reicht der Schein über den Rand hinaus
const STAUB = 150;

function ladeKarte(quelle, farbig) {
  const t = new THREE.Texture();
  t.wrapS = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearFilter; // ohne Stufen, sonst zeigt sich hinten die Naht der Karte
  t.generateMipmaps = false;
  if (farbig) t.colorSpace = THREE.SRGBColorSpace;
  if (typeof Image !== 'undefined') {
    const bild = new Image();
    bild.onload = () => {
      t.image = bild;
      t.needsUpdate = true;
    };
    bild.src = quelle;
  }
  return t;
}

const KUGEL_FRAGMENT = `
  uniform sampler2D uKarte;
  uniform sampler2D uWolken;
  uniform float uZeit;
  uniform float uMond;
  uniform vec3 uTon;
  varying vec2 vUv;
  vec2 karteVon(vec3 n) { return vec2(atan(n.x, n.z) / 6.2831853 + 0.5, asin(clamp(n.y, -1.0, 1.0)) / 3.1415927 + 0.5); }
  void main() {
    vec3 licht = normalize(vec3(-0.62, 0.66, 0.42));
    vec2 p = (vUv - 0.5) * 2.0 * ${LUFT.toFixed(2)};
    float r = length(p);
    float innen = 1.0 - smoothstep(1.0 - fwidth(r) * 1.5, 1.0, r);
    vec3 n = vec3(p, sqrt(max(0.0, 1.0 - r * r)));
    float d = dot(n, licht);
    float tag = smoothstep(-0.16, 0.75, d);
    // Achse schräg stellen
    mat3 achse = mat3(0.891, 0.419, -0.174, -0.454, 0.823, -0.342, 0.0, 0.384, 0.923);
    vec2 ort = karteVon(achse * n);
    vec3 farbe;
    if (uMond > 0.5) {
      float grau = texture2D(uWolken, ort + vec2(uZeit * 0.002, 0.0)).r;
      farbe = mix(vec3(0.42, 0.37, 0.33), vec3(0.16, 0.14, 0.14), grau) * tag;
    } else {
      farbe = texture2D(uKarte, ort + vec2(uZeit * 0.0016, 0.0)).rgb;
      vec2 zug = vec2(uZeit * 0.0027, 0.0);
      float wolke = texture2D(uWolken, ort + zug).r;
      float schatten = texture2D(uWolken, ort + zug + vec2(-0.006, 0.008)).r;
      farbe *= 1.0 - schatten * 0.45;
      farbe = mix(farbe, vec3(0.93, 0.95, 0.88), wolke * 0.3) * tag;
      // Warmes Licht an der Grenze zur Nacht, dünne leuchtende Luft am Rand
      farbe += farbe * vec3(1.1, 0.35, -0.1) * (1.0 - smoothstep(0.06, 0.34, abs(d - 0.08)));
      farbe = mix(farbe, vec3(0.3, 0.78, 0.68) * (0.12 + tag), pow(1.0 - n.z, 3.2) * 0.75);
    }
    float hof = uMond > 0.5 ? 0.0 : exp(-(max(r, 1.0) - 1.0) * 22.0) * smoothstep(-0.35, 0.8, dot(p / max(r, 0.001), licht.xy)) * (1.0 - smoothstep(1.12, ${LUFT.toFixed(2)}, r));
    vec3 schein = vec3(0.2, 0.6, 0.52) * hof * 0.34 * (1.0 - innen);
    gl_FragColor = vec4((farbe * innen + schein) * uTon * 0.95, innen);
    #include <colorspace_fragment>
  }`;

/** ton: Farbe des Hintergrundbilds, damit ein Ereignis auch den Planeten einfärbt. */
export function erstelleHimmel(eltern, ton) {
  const karte = ladeKarte(PLANET, true);
  const wolken = ladeKarte(WOLKEN, false);
  const zeit = { value: 0 };
  const flaeche = new THREE.PlaneGeometry(1, 1);
  const kugel = (istMond) => {
    const m = new THREE.Mesh(flaeche, new THREE.ShaderMaterial({
      uniforms: { uKarte: { value: karte }, uWolken: { value: wolken }, uZeit: zeit, uMond: { value: istMond ? 1 : 0 }, uTon: { value: ton } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: KUGEL_FRAGMENT,
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
      toneMapped: false,
    }));
    m.frustumCulled = false;
    eltern.add(m);
    return m;
  };
  const planet = kugel(false);
  planet.renderOrder = -9;
  const mond = kugel(true);

  // Staub: treibt langsam nach hinten, so merkt man, dass das Schiff fliegt
  const form = new THREE.BufferGeometry();
  const streu = (i, k) => Math.abs((Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1);
  form.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: STAUB * 3 }, (_, i) => streu(Math.floor(i / 3), i % 3)), 3));
  const matStaub = new THREE.ShaderMaterial({
    uniforms: { uZeit: zeit, uMitte: { value: new THREE.Vector3() }, uMass: { value: 30 } },
    vertexShader: `
      uniform float uZeit;
      uniform vec3 uMitte;
      uniform float uMass;
      varying float vHell;
      void main() {
        float tempo = 0.006 + position.z * 0.014;
        vec3 k = fract(position + vec3(-uZeit * tempo - uMitte.x * 0.004, uZeit * 0.001, 0.0));
        vec3 ort = uMitte + (k - vec3(0.5, 0.5, 0.0)) * vec3(2.6, 1.3, -0.75) * uMass - vec3(0.0, 0.0, 0.12 * uMass);
        gl_Position = projectionMatrix * viewMatrix * vec4(ort, 1.0);
        float rand = smoothstep(0.0, 0.12, k.x) * (1.0 - smoothstep(0.88, 1.0, k.x));
        vHell = rand * (0.3 + 0.7 * fract(position.x * 7.0)) * (0.75 + 0.25 * sin(uZeit * 0.6 + position.y * 40.0));
        gl_PointSize = 1.5 + fract(position.y * 13.0) * 2.5;
      }`,
    fragmentShader: `
      varying float vHell;
      void main() {
        float a = 1.0 - smoothstep(0.0, 0.5, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(vec3(1.0, 0.82, 0.6) * a * vHell * 0.5, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const staub = new THREE.Points(form, matStaub);
  staub.frustumCulled = false;
  eltern.add(staub);

  /** Der Planet liegt vor dem Sternenbild, wandert beim Schwenken aber etwas mehr mit. breite: Breite des Bildes. */
  function richte(kamera, fern, breite) {
    const [px, py] = [kamera.position.x * 0.74 + breite * 0.2875, kamera.position.y * 0.74 - breite * 0.375];
    const z = kamera.position.z - fern;
    planet.position.set(px, py, z);
    planet.scale.set(breite * 0.75 * LUFT, breite * 0.75 * LUFT, 1);
    // Ein Umlauf dauert gut sieben Minuten, die halbe Zeit steht der Mond hinter dem Planeten
    const w = zeit.value * 0.014 + 2.3;
    mond.position.set(px + Math.cos(w) * breite * 0.56, py + breite * (0.3 + Math.sin(w) * 0.1 - Math.cos(w) * 0.13), z);
    mond.scale.set(breite * 0.05, breite * 0.05, 1);
    mond.renderOrder = Math.sin(w) > 0 ? -9.5 : -8.5;
    matStaub.uniforms.uMitte.value.copy(kamera.position);
    matStaub.uniforms.uMass.value = kamera.position.z;
  }

  return {
    richte,
    aktualisiere: (t) => (zeit.value = t),
    entsorge() {
      for (const o of [planet, mond, staub]) {
        o.material.dispose();
        eltern.remove(o);
      }
      for (const r of [flaeche, form, karte, wolken]) r.dispose();
    },
  };
}
