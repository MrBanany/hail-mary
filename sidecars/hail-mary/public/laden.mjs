import * as THREE from './vendor/three.module.min.js';
import { MODELLE } from './modelle.mjs';

const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const fertig = new Map();

/** Packt ein Blender-Modell aus. Alle Nutzer teilen sich dieselbe Geometrie, bitte nicht dispose() aufrufen. */
export function holeModell(name) {
  if (fertig.has(name)) return fertig.get(name);
  const { masstab, pos, farbe } = MODELLE[name];
  const ganz = new Int16Array(bytes(pos).buffer);
  const punkte = Float32Array.from(ganz, (v) => (v / 32767) * masstab);
  // Eine Farbe je Dreieck, hier auf seine drei Ecken verteilt (sRGB nach linear)
  const f = bytes(farbe);
  const farben = new Float32Array(ganz.length);
  for (let i = 0; i < farben.length; i += 1) farben[i] = Math.pow(f[Math.floor(i / 9) * 3 + (i % 3)] / 255, 2.2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(punkte, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(farben, 3));
  geo.computeVertexNormals();
  fertig.set(name, geo);
  return geo;
}
