import * as THREE from './vendor/three.module.min.js';

// Zwei leise Zeichen, wie es läuft: eine Aura wie sanfte Flammen, wenn jemand angestrengt arbeitet,
// und ein winziges Feuerwerk im Raum, wenn eine Aufgabe fertig ist.

const MAX_AUREN = 160;
const FUNKEN = 24 * 60; // auch wenn alle gleichzeitig fertig werden
const PRO_FEUERWERK = 24;
const DAUER = 1.8;

/** Wie angestrengt jemand arbeitet (0..1). Jeder neue Arbeitsschritt heizt an, ohne Neues kühlt es langsam ab. */
export function neueGlut(glut, arbeitet, neuerSchritt, dt) {
  if (!arbeitet) return Math.max(0, glut - dt * 0.5);
  if (neuerSchritt) return Math.min(1, glut + 0.4);
  return glut + (0.3 - glut) * (1 - Math.exp(-dt / 25));
}

export function erstelleEffekte(eltern) {
  const gruppe = new THREE.Group();
  gruppe.name = 'effekte';
  eltern.add(gruppe);

  const zeitWert = { value: 0 };
  const matAura = new THREE.ShaderMaterial({
    uniforms: { uZeit: zeitWert },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute float staerke;
      varying vec2 vUv;
      varying float vStark;
      varying float vLos;
      void main() {
        vUv = uv * 2.0 - 1.0;
        vStark = staerke;
        vLos = instanceMatrix[3].x * 1.7 + instanceMatrix[3].y;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float uZeit;
      varying vec2 vUv;
      varying float vStark;
      varying float vLos;
      float streu(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
      float rausch(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(streu(i), streu(i + vec2(1, 0)), f.x), mix(streu(i + vec2(0, 1)), streu(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        // Zungen wandern langsam nach oben, oben züngelt es mehr als an den Seiten
        float n = rausch(vec2(vUv.x * 4.5 + vLos, vUv.y * 2.6 - uZeit * 0.9)) * 0.65 + rausch(vec2(vUv.x * 9.0 - vLos, vUv.y * 5.0 - uZeit * 1.5)) * 0.35;
        float d = length(vec2(vUv.x, (vUv.y + 0.22) * (vUv.y > -0.22 ? 0.86 : 1.35)));
        float a = smoothstep(0.88, 0.34, d + (n - 0.4) * (0.35 + max(0.0, vUv.y) * 0.55));
        a *= smoothstep(1.0, 0.8, abs(vUv.x)) * smoothstep(1.0, 0.75, vUv.y);
        vec3 farbe = mix(vec3(0.95, 0.32, 0.1), vec3(1.0, 0.76, 0.36), a);
        gl_FragColor = vec4(farbe, a * vStark * 0.6);
      }`,
  });
  const formAura = new THREE.PlaneGeometry(1, 1);
  const staerken = new THREE.InstancedBufferAttribute(new Float32Array(MAX_AUREN), 1);
  formAura.setAttribute('staerke', staerken);
  const auren = new THREE.InstancedMesh(formAura, matAura, MAX_AUREN);

  const matFunke = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const formFunke = new THREE.OctahedronGeometry(1, 0);
  const funken = new THREE.InstancedMesh(formFunke, matFunke, FUNKEN);
  const farbe = new THREE.Color();
  for (let i = 0; i < FUNKEN; i += 1) funken.setColorAt(i, farbe.set([0xffc46a, 0x66d3bf, 0xe07fcb, 0xfff0cf][i % 4]));
  for (const m of [auren, funken]) {
    m.frustumCulled = false;
    m.visible = false;
    gruppe.add(m);
  }
  const teile = Array.from({ length: FUNKEN }, () => ({ alter: DAUER, x: 0, y: 0, vx: 0, vy: 0 }));
  let naechster = 0;
  const obj = new THREE.Object3D();

  function setze(mesh, i, x, y, z, gross) {
    obj.position.set(x, y, z);
    obj.scale.setScalar(gross);
    obj.updateMatrix();
    mesh.setMatrixAt(i, obj.matrix);
  }

  function feuerwerk(x, y) {
    for (let i = 0; i < PRO_FEUERWERK; i += 1) {
      const w = (i / PRO_FEUERWERK) * Math.PI * 2;
      const v = i % 2 ? 1.5 : 0.95;
      teile[naechster] = { alter: 0, x, y, vx: Math.cos(w) * v, vy: Math.sin(w) * v };
      naechster = (naechster + 1) % FUNKEN;
    }
  }

  /** gluehende: [{ x, y, z, mass, glut }] */
  function aktualisiere(dt, zeit, gluehende) {
    zeitWert.value = zeit;
    auren.count = Math.min(MAX_AUREN, gluehende.length);
    auren.visible = auren.count > 0;
    for (let i = 0; i < auren.count; i += 1) {
      const g = gluehende[i];
      setze(auren, i, g.x, g.y + 1.05 * g.mass, g.z ?? -0.75, 3.9 * g.mass);
      staerken.array[i] = g.glut;
    }
    staerken.needsUpdate = true;
    auren.instanceMatrix.needsUpdate = true;

    funken.visible = teile.some((t) => t.alter < DAUER);
    if (!funken.visible) return;
    teile.forEach((t, i) => {
      t.alter = Math.min(DAUER, t.alter + dt);
      const p = t.alter;
      const weg = (1 - Math.exp(-p * 2.6)) / 2.6;
      setze(funken, i, t.x + t.vx * weg * 1.6, t.y + t.vy * weg * 1.6 - p * p * 0.13, 1.2, 0.06 * (1 - p / DAUER) + 0.0001);
    });
    funken.instanceMatrix.needsUpdate = true;
  }

  return {
    gruppe,
    feuerwerk,
    aktualisiere,
    entsorge() {
      eltern.remove(gruppe);
      for (const r of [auren, funken, matAura, matFunke, formAura, formFunke]) r.dispose();
    },
  };
}
