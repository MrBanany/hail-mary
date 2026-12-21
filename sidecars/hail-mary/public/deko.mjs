import { RUNDUNG } from './masse.mjs';
import * as THREE from './vendor/three.module.min.js';

// Eigener Schmuck für Garten und Ausguck. Alles wandert in den Sammler, kostet also kaum Zeichenaufrufe.
// Die Mitte bleibt frei für Wesen und Bildschirme: Schmuck hängt an der Decke oder steht am Rand.

const anker = (r) => ({
  decke: (u) => r.cy + r.hoehe * 0.5 * Math.pow(1 - Math.pow(Math.abs(u) * 2, RUNDUNG), 1 / RUNDUNG) - 0.02,
  x: (u) => r.cx + u * r.breite,
});

function pflanze(s, f, x, y, z, hoehe, i) {
  s.dazu(new THREE.CylinderGeometry(0.015, 0.03, hoehe, 4), f.stiel, x, y + hoehe * 0.5, z);
  for (let k = 0; k < 5; k += 1) {
    const d = k * 2.4 + i;
    s.dazu(new THREE.OctahedronGeometry(0.17, 0), f.blatt, x + Math.cos(d) * 0.13, y + hoehe * (0.45 + k * 0.14), z + Math.sin(d) * 0.1, { rz: Math.cos(d) * 0.9, ry: d, sx: 1.25, sy: 0.32, sz: 0.6 });
  }
}

function garten({ s, mat, w }, r, f) {
  const a = anker(r);
  // Ranken von der Decke
  for (let i = 0; i < 8; i += 1) {
    const u = (i / 7 - 0.5) * 0.78;
    const l = 0.3 + w(i) * 0.75;
    const [x, y, z] = [a.x(u), a.decke(u), -0.75 + w(i + 30) * 0.6];
    s.dazu(new THREE.CylinderGeometry(0.014, 0.014, l, 3), f.stiel, x, y - l * 0.5, z);
    for (let k = 0; k * 0.16 < l; k += 1) {
      s.dazu(new THREE.OctahedronGeometry(0.1, 0), k % 4 === 3 ? f.kristall : f.blatt, x + (k % 2 ? 0.07 : -0.07), y - 0.1 - k * 0.16, z, { rz: k % 2 ? -0.6 : 0.6, sx: 1.2, sy: 0.4, sz: 0.7 });
    }
  }
  for (const seite of [-1, 1]) {
    for (let i = 0; i < 3; i += 1) pflanze(s, f, a.x(seite * (0.36 + i * 0.035)), r.floorY, -0.95 + i * 0.4, 0.45 + w(i + seite * 5 + 50) * 0.5, i);
  }
  // Der Garten im Arm: ein Baum mit Leuchtfrüchten und ein Beet
  const x = a.x(0.02);
  s.dazu(new THREE.CylinderGeometry(0.07, 0.15, 1.25, 6), mat.bronze, x, r.floorY + 0.6, -1.15, { rz: 0.08 });
  for (let i = 0; i < 7; i += 1) {
    const d = i * 2.4;
    const [bx, by] = [x + Math.cos(d) * 0.5, r.floorY + 1.45 + Math.sin(d) * 0.24];
    s.dazu(new THREE.DodecahedronGeometry(0.34, 0), f.blatt, bx, by, -1.15 + (i % 3) * 0.12, { ry: d, sy: 0.75 });
    if (i % 2) s.dazu(new THREE.OctahedronGeometry(0.07, 0), f.leiste, bx, by - 0.28, -0.85);
  }
  s.dazu(new THREE.BoxGeometry(2.1, 0.2, 0.5), mat.basalt, x, r.floorY + 0.1, -1.1);
}

function ausguck({ s, mat, w, linien }, r, f) {
  const a = anker(r);
  // Ein großes, rundes Fenster ins All
  for (const [u, gross, hoch] of [[0, 1.02, 1.25]]) {
    const [fx, y] = [a.x(u), r.floorY + hoch];
    s.dazu(new THREE.CircleGeometry(gross, 28), f.nacht, fx, y, -1.3);
    s.dazu(new THREE.TorusGeometry(gross, 0.07, 6, 28), mat.bronzeHell, fx, y, -1.28);
    s.dazu(new THREE.TorusGeometry(gross - 0.1, 0.014, 4, 28), f.leiste, fx, y, -1.24);
    const punkte = [];
    for (let i = 0; i < 14; i += 1) {
      const d = i * 2.4 + u * 9;
      const q = Math.sqrt((i + 0.5) / 14) * gross * 0.8;
      const p = new THREE.Vector3(fx + Math.cos(d) * q, y + Math.sin(d) * q, -1.26);
      s.dazu(new THREE.OctahedronGeometry(0.015 + w(i) * 0.026, 0), f.leiste, p.x, p.y, p.z);
      if (i % 3 === 0) punkte.push(p);
    }
    for (let i = 1; i < punkte.length; i += 1) linien.push(punkte[i - 1], punkte[i]);
  }
  // Planeten-Mobile
  for (const [i, u] of [-0.33, -0.2, 0.2, 0.33].entries()) {
    const l = 0.3 + w(i + 30) * 0.4;
    const [x, oben] = [a.x(u), a.decke(u)];
    linien.push(new THREE.Vector3(x, oben, -0.6), new THREE.Vector3(x, oben - l, -0.6));
    s.dazu(new THREE.IcosahedronGeometry(0.11 + w(i + 40) * 0.08, 1), i % 2 ? f.kristall : mat.bronze, x, oben - l - 0.1, -0.6);
    if (i % 2) s.dazu(new THREE.TorusGeometry(0.27, 0.014, 4, 20), f.leiste, x, oben - l - 0.1, -0.6, { rx: 1.25, ry: 0.3 });
  }
  // Fernrohr
  const x = a.x(-0.3);
  for (let i = 0; i < 3; i += 1) s.dazu(new THREE.CylinderGeometry(0.022, 0.03, 0.8, 5), mat.technik, x + (i - 1) * 0.17, r.floorY + 0.38, -0.7 + (i % 2) * 0.2, { rz: (i - 1) * 0.42 });
  s.dazu(new THREE.CylinderGeometry(0.13, 0.09, 0.95, 10), mat.bronzeHell, x + 0.1, r.floorY + 0.95, -0.65, { rz: -0.9 });
}

const DEKO = { garten, ausguck };

/** werkzeug: { s, mat, linien, w(i) → 0..1 }, f: Farbmaterialien der Etage */
export function schmuecke(werkzeug, r, f) {
  DEKO[r.typ]?.(werkzeug, r, f);
}
