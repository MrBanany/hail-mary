import * as THREE from './vendor/three.module.min.js';
import { holeModell } from './laden.mjs';

// Andere Sitzungen, die gerade laufen, fliegen eine Weile nebenher: jede ein kleines Fadenschiff
// aus goldenen Stäben, in der Mitte ein kleines Menschenschiff. So wie das große, nur klein.

export const MAX_BEGLEITER = 4;
const ANFLUG_S = 12;
const ABFLUG_S = 10;
const LANG = 7.5; // halbe Länge der Fäden
const ABSTAND = 1.35; // so weit liegen die beiden Hälften über und unter der Mitte
const BOOT_MASS = 0.4;
const MASS = 1.5;
// Seite (oben oder unten) und Platz entlang des Schiffs, in halben Schiffslängen
const PLAETZE = [[1, -0.52], [-1, 0.5], [1, 0.5], [-1, -0.52]];
const TOENE = [0x4a2512, 0x6b3517, 0x8a4a1f, 0x2c1a14, 0xb8702f, 0xe0a552];
const weich = (p) => p * p * (3 - 2 * p);
const zufall = (i) => Math.abs((Math.sin(i * 127.1 + 11.7) * 43758.5453) % 1);

/** Zwei Spindeln aus langen Stäben, in der Mitte von goldenen Rippen gehalten. Ein einziges Netz. */
function fadenForm() {
  const [pos, normal, farben] = [[], [], []];
  const [m, o, farbe] = [new THREE.Matrix4(), new THREE.Object3D(), new THREE.Color()];
  const dazu = (form, ton, hell) => {
    o.updateMatrix();
    const g = form.toNonIndexed().applyMatrix4(m.copy(o.matrix));
    pos.push(...g.attributes.position.array);
    normal.push(...g.attributes.normal.array);
    farbe.set(ton).multiplyScalar(hell);
    for (let i = 0; i < g.attributes.position.count; i += 1) farben.push(farbe.r, farbe.g, farbe.b);
    g.dispose();
  };
  const stab = new THREE.BoxGeometry(1, 1, 1);
  for (const seite of [-1, 1]) {
    for (let i = 0; i < 170; i += 1) {
      const n = i + (seite + 1) * 500;
      const x = (zufall(n) * 2 - 1) * LANG * 0.86;
      const dick = 0.95 * (1 - Math.abs(x / LANG) ** 1.5) + 0.05;
      const w = zufall(n + 0.31) * Math.PI * 2;
      const weit = dick * (0.55 + zufall(n + 0.47) * 0.45);
      o.position.set(x, seite * (ABSTAND + 0.15 * (1 - Math.abs(x / LANG)) * 2 - Math.abs(x / LANG) * 0.75) + Math.sin(w) * weit * 0.72, Math.cos(w) * weit);
      o.rotation.set(w, 0, seite * -Math.sign(x) * 0.05);
      const d = 0.035 + zufall(n + 0.63) * 0.06;
      o.scale.set(1.2 + zufall(n + 0.79) * 2.6 * (1.1 - Math.abs(x / LANG)), d, d);
      dazu(stab, TOENE[Math.floor(zufall(n + 0.91) ** 1.4 * TOENE.length)], 0.8 + zufall(n + 0.13) * 0.4);
    }
    const rippe = new THREE.TorusGeometry(1, 0.045, 4, 20);
    for (let i = 0; i < 4; i += 1) {
      o.position.set((i - 1.5) * 0.62, seite * (ABSTAND + 0.28), 0);
      o.rotation.set(0, Math.PI / 2, 0);
      o.scale.set(1.12, 0.92, 1);
      dazu(rippe, 0xd99a45, 1);
    }
    rippe.dispose();
  }
  stab.dispose();
  // Zwei schlanke Streben halten die Hälften zusammen
  const strebe = new THREE.BoxGeometry(0.12, ABSTAND * 2, 0.12);
  for (const x of [-1.5, 1.5]) {
    o.position.set(x, 0, -0.5);
    o.rotation.set(0, 0, 0);
    o.scale.set(1, 1, 1);
    dazu(strebe, 0x7d4f2b, 1);
  }
  strebe.dispose();
  const form = new THREE.BufferGeometry();
  form.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  form.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  form.setAttribute('color', new THREE.Float32BufferAttribute(farben, 3));
  return form;
}

/** holeGrenzen liefert { minX, maxX, minY, maxY } des großen Schiffs. */
export function erstelleBegleiter(eltern, holeGrenzen) {
  const schiffe = new Map(); // id -> { gruppe, daten, platz, phase, zeit, von }
  const matFaden = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.45, metalness: 0.35, emissive: 0x2a1006, emissiveIntensity: 0.6 });
  const matRumpf = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.12 });
  const matLicht = new THREE.MeshBasicMaterial({ vertexColors: true });
  const matStrahl = new THREE.MeshBasicMaterial({ color: 0x8fc4ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
  const strahlForm = new THREE.ConeGeometry(0.17, 1.5, 10, 1, true).rotateZ(Math.PI / 2).translate(-3.1, 0, 0);
  let faden = null; // erst bauen, wenn wirklich jemand kommt
  const ziel = new THREE.Vector3();

  function baue() {
    faden ??= fadenForm();
    const gruppe = new THREE.Group();
    gruppe.name = 'begleiter';
    gruppe.scale.setScalar(MASS);
    const boot = new THREE.Group();
    boot.scale.setScalar(BOOT_MASS);
    boot.add(new THREE.Mesh(holeModell('beiboot'), matRumpf), new THREE.Mesh(holeModell('beibootLicht'), matLicht));
    const strahlen = [-1.12, 1.12].map((y) => {
      const s = new THREE.Mesh(strahlForm, matStrahl);
      s.position.y = y;
      boot.add(s);
      return s;
    });
    gruppe.add(new THREE.Mesh(faden, matFaden), boot);
    gruppe.userData = { boot, strahlen };
    eltern.add(gruppe);
    return gruppe;
  }

  /** Wer neu ist, fliegt heran. Wer fehlt, fliegt nach vorn davon. */
  function setzeListe(liste) {
    const da = liste.slice(0, MAX_BEGLEITER);
    for (const [id, s] of schiffe) {
      if (s.phase !== 'geht' && !da.some((d) => d.id === id)) Object.assign(s, { phase: 'geht', zeit: 0, von: s.gruppe.position.clone() });
    }
    for (const daten of da) {
      const alt = schiffe.get(daten.id);
      if (alt && alt.phase !== 'geht') {
        alt.daten = daten;
        continue;
      }
      const platz = PLAETZE.findIndex((_, i) => ![...schiffe.values()].some((s) => s.platz === i && s.phase !== 'geht'));
      schiffe.set(daten.id, { gruppe: alt?.gruppe ?? baue(), daten, platz, phase: 'kommt', zeit: 0, von: alt?.gruppe.position.clone() ?? null });
    }
  }

  function aktualisiere(dt, zeit, reduziert) {
    const g = holeGrenzen();
    const [mitteX, halbX] = [(g.minX + g.maxX) / 2, (g.maxX - g.minX) / 2];
    for (const [id, s] of schiffe) {
      const [seite, laengs] = PLAETZE[s.platz];
      const t = reduziert ? 0 : zeit;
      const i = s.platz * 1.9;
      ziel.set(
        mitteX + halbX * laengs + Math.sin(t * 0.09 + i) * 1.6,
        (seite > 0 ? g.maxY + 4.4 : g.minY - 4.4) + Math.sin(t * 0.23 + i) * 0.4,
        2 + Math.sin(t * 0.13 + i) * 0.9
      );
      s.zeit += dt;
      let neigung = 0;
      if (s.phase === 'kommt') {
        // Weiter Bogen von hinten, erst schnell, dann sanft auf gleiche Höhe
        s.von ??= new THREE.Vector3(g.minX - halbX * 1.6, ziel.y + seite * halbX * 0.5, 12);
        const p = reduziert ? 1 : Math.min(1, s.zeit / ANFLUG_S);
        const q = 1 - (1 - p) ** 3;
        s.gruppe.position.lerpVectors(s.von, ziel, q);
        neigung = -seite * 0.4 * (1 - q);
        if (p === 1) s.phase = 'bleibt';
      } else if (s.phase === 'bleibt') {
        s.gruppe.position.copy(ziel);
      } else {
        const p = reduziert ? 1 : Math.min(1, s.zeit / ABFLUG_S);
        s.gruppe.position.copy(s.von);
        s.gruppe.position.x += p ** 3 * halbX * 3.6;
        s.gruppe.position.y += seite * weich(p) * halbX * 0.4;
        s.gruppe.position.z += weich(p) * 5;
        neigung = seite * 0.3 * p;
        if (p === 1) {
          eltern.remove(s.gruppe);
          schiffe.delete(id);
          continue;
        }
      }
      s.gruppe.rotation.set(Math.sin(t * 0.31 + i) * 0.12 + neigung, Math.sin(t * 0.17 + i) * 0.06 - 0.08, neigung * 0.4 + Math.sin(t * 0.23 + i) * 0.025);
      // Das kleine Schiff schwebt frei zwischen den beiden Hälften
      const { boot, strahlen } = s.gruppe.userData;
      boot.position.set(Math.sin(t * 0.21 + i) * 0.35, Math.sin(t * 0.37 + i) * 0.1, 0.45);
      const schub = (s.phase === 'bleibt' ? 0.55 : 1.5) * (1 + Math.sin(t * 5 + i) * 0.06);
      for (const strahl of strahlen) strahl.scale.x = schub;
    }
  }

  return {
    schiffe,
    setzeListe,
    aktualisiere,
    entsorge() {
      for (const { gruppe } of schiffe.values()) eltern.remove(gruppe);
      schiffe.clear();
      for (const r of [matFaden, matRumpf, matLicht, matStrahl, strahlForm, faden]) r?.dispose();
    },
  };
}
