import * as THREE from './vendor/three.module.min.js';

// Kommt ein neuer Raum dazu, steckt er erst voller Geröll. Von der Mitte aus brechen die Brocken heraus,
// fliegen nach vorn und fallen weg, bis die Höhle frei liegt.

const PRO_RAUM = 90;
const MAX_RAEUME = 24;
export const BUDDEL_S = 5;

/** Wann ein Brocken losbricht (Sekunden), je weiter außen desto später. mitte: 0 innen bis 1 am Rand. */
export function losbruch(mitte, zufall) {
  return 0.7 + mitte * (BUDDEL_S - 2.4) + zufall * 0.6;
}

export function erstelleBuddeln(eltern) {
  const form = new THREE.DodecahedronGeometry(1, 0);
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
  const mesh = new THREE.InstancedMesh(form, material, PRO_RAUM * MAX_RAEUME);
  mesh.name = 'geroell';
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.count = 0;
  eltern.add(mesh);
  const farbe = new THREE.Color();
  // Fast alles ist Fels, dazwischen blitzen ein paar goldene Stücke
  for (let i = 0; i < mesh.instanceMatrix.count; i += 1) mesh.setColorAt(i, farbe.set((i * 7919) % 41 > 1 ? [0x4a3527, 0x3a2a20, 0x5b4332][i % 3] : 0xe0a040));

  let brocken = [];
  let zeit = 0;
  const obj = new THREE.Object3D();

  function starte(raeume) {
    if (zeit > BUDDEL_S) brocken = [];
    // Buddelt noch jemand, laufen die alten Brocken mit ihrer eigenen Uhr weiter
    for (const b of brocken) b.los -= zeit;
    zeit = 0;
    for (const r of raeume) {
      for (let i = 0; i < PRO_RAUM && brocken.length < PRO_RAUM * MAX_RAEUME; i += 1) {
        const w = i * 2.39996;
        const m = Math.sqrt((i + 0.5) / PRO_RAUM);
        brocken.push({
          x: r.cx + Math.cos(w) * m * r.breite * 0.5,
          y: r.cy + Math.sin(w) * m * r.hoehe * 0.5,
          z: 0.95 + Math.random() * 0.35,
          gross: 0.36 + Math.random() * 0.22,
          dreh: Math.random() * 6,
          vx: Math.cos(w) * (0.4 + Math.random()),
          vy: 0.8 + Math.random() * 1.6,
          vz: 1.2 + Math.random() * 1.6,
          los: losbruch(m, Math.random()),
        });
      }
    }
  }

  function aktualisiere(dt) {
    mesh.visible = brocken.length > 0;
    if (!mesh.visible) return;
    zeit += dt;
    mesh.count = brocken.length;
    brocken.forEach((b, i) => {
      const t = zeit - b.los;
      const flug = Math.max(0, t);
      const ruettel = t < 0 && t > -0.5 ? Math.sin(zeit * 60 + i) * 0.04 : 0;
      obj.position.set(b.x + b.vx * flug + ruettel, b.y + b.vy * flug - flug * flug * 3.2, b.z + b.vz * flug);
      obj.rotation.set(b.dreh + flug * 4, b.dreh * 2 + flug * 3, 0);
      obj.scale.setScalar(b.gross * Math.max(0.0001, 1 - flug / 1.1));
      obj.updateMatrix();
      mesh.setMatrixAt(i, obj.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (brocken.every((b) => zeit - b.los > 1.1)) brocken = [];
  }

  return {
    starte,
    aktualisiere,
    entsorge() {
      eltern.remove(mesh);
      for (const r of [mesh, form, material]) r.dispose();
    },
  };
}
