import { LICHT_HOEHE, RUNDUNG } from './masse.mjs';
import * as THREE from './vendor/three.module.min.js';

// Die Steinmasse in der Schiffsmitte. Alle Höhlen und Gänge sind Mulden in EINER Fläche,
// deshalb gehen Räume, Gänge und Hülle ohne Kanten ineinander über.

const klemme = (v, a, b) => Math.max(a, Math.min(b, v));
const weich = (a, b, v) => {
  const t = klemme((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Wertrauschen 0..1, überall gleich (keine Zufallsquelle nötig)
function streu(ix, iy) {
  const s = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function rauschen(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = weich(0, 1, x - ix);
  const fy = weich(0, 1, y - iy);
  const a = streu(ix, iy) * (1 - fx) + streu(ix + 1, iy) * fx;
  const b = streu(ix, iy + 1) * (1 - fx) + streu(ix + 1, iy + 1) * fx;
  return a * (1 - fy) + b * fy;
}
// Lange, schräg gezogene Falten wie zerknittertes Gestein
function falten(x, y) {
  const k = 1 - Math.abs(rauschen(x * 0.42 + y * 0.35, y * 1.5 - x * 0.2) * 2 - 1);
  return k * 0.65 + rauschen(x * 1.7 + 9, y * 2.3 + 4) * 0.35;
}

/**
 * Beschreibt Außenform und Hohlräume des Schiffs.
 * hohl(x, y): negativ = in einer Kammer oder einem Gang, positiv = Abstand im festen Stein.
 * huelle(x): halbe Schiffshöhe an der Stelle x.
 */
export function erstelleFeld({ raeume, verbindungen }) {
  const minX = Math.min(...raeume.map((r) => r.cx - r.breite * 0.5));
  const maxX = Math.max(...raeume.map((r) => r.cx + r.breite * 0.5));
  const minY = Math.min(...raeume.map((r) => r.cy - r.hoehe * 0.5));
  const maxY = Math.max(...raeume.map((r) => r.cy + r.hoehe * 0.5));
  // Der Kommandoraum ist immer die Mitte, das Schiff wächst nach allen Seiten gleich
  const cx = 0;
  const cy = 0;
  const halbB = Math.max(maxX, -minX);
  const halbH = Math.max(maxY, -minY);
  // BAUPLAN, gleich bei jeder Größe: ein riesiges, langes Schiff aus zwei gespiegelten Fadenflügeln mit offenem Spalt dazwischen.
  // Mitten im Spalt schwebt das Hauptschiff, die Höhlen liegen in den Flügeln. Um jeden Flügel biegen sich in der Mitte
  // ein paar dicke Goldrippen. Mehr Räume nebeneinander: längeres Schiff. Mehr Etagen: dickere Flügel.
  const spitze = 76 + halbB * 1.25;

  /** Innenkante der Flügel: ein fast gerader, offener Spalt. */
  const spalt = (x) => 4.6 - 3.2 * Math.min(1, Math.abs(x) / spitze);
  /** Außenkante: in der Mitte lange fast gerade, dann zu den Spitzen hin dünner. Um jede Höhle bleibt Platz. */
  const huelle = (x) => {
    const a = Math.abs(x);
    const u = Math.min(1, a / spitze);
    let dick = 12.5 * (1 - u ** 1.25);
    for (const r of raeume) {
      const rand = Math.abs(r.cx) + r.breite * 0.5;
      dick = Math.max(dick, (Math.abs(r.cy) + r.hoehe * 0.5 + 2.4 - 4.6) * (1 - weich(rand + 1, rand + 34, a)));
    }
    return spalt(x) + dick + 0.5;
  };
  const dicke = huelle(0);
  const stein = halbH + 2.4; // so weit reicht der Fels um die Höhlen

  // Der Fels liegt nur als Schale um die Höhlen, alles andere ist Fadenwerk
  const imStein = (x, y, franse = 0) => hohl(x, y) < 0.8 + franse * 0.35;

  function strecke(x, y, v, radius) {
    const heb = radius * 0.86;
    const ax = v.ax;
    const ay = v.ay + heb;
    const dx = v.bx - ax;
    const dy = v.by + heb - ay;
    const t = klemme(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return Math.hypot(x - ax - dx * t, y - ay - dy * t) - radius;
  }

  // Hier fressen die Mikroben: im oberen Flügel, gleich neben den Höhlen
  const lochX = halbB + 9;
  const befallsort = { x: lochX, y: (spalt(lochX) + huelle(lochX)) / 2 };

  function hohl(x, y) {
    let d = Infinity;
    for (const r of raeume) {
      if (Math.abs(x - r.cx) > r.breite * 0.5 + 3 || Math.abs(y - r.cy) > r.hoehe * 0.5 + 3) continue;
      const a = r.breite * 0.5;
      const b = r.hoehe * 0.5;
      const px = Math.abs(x - r.cx) / a;
      const py = Math.abs(y - r.cy) / b;
      const oval = (Math.pow(Math.pow(px, RUNDUNG) + Math.pow(py, RUNDUNG), 1 / RUNDUNG) - 1) * Math.min(a, b);
      d = Math.min(d, Math.max(oval, r.floorY - 0.34 - y));
    }
    for (const v of verbindungen) {
      if (v.offen) continue;
      if (x < v.ax - 3 || x > v.bx + 3) continue;
      const gang = v.typ === 'gang';
      let e = strecke(x, y, v, gang ? 1.25 : 1.1);
      if (gang) e = Math.max(e, v.ay - 0.34 - y);
      d = Math.min(d, e);
    }
    return d;
  }

  return { cx, cy, halbB, halbH, spitze, dicke, stein, spalt, huelle, hohl, imStein, befallsort };
}

/** Baut die Steinfläche. Ein einziges Netz, ein Zeichenaufruf. */
export function baueFels(feld, raeume) {
  const zelle = 0.27; // Größe der Facetten
  const rand = 4.2;
  const x0 = -feld.halbB - rand;
  const y0 = feld.cy - feld.stein - 0.4;
  const nx = Math.ceil((feld.halbB + rand) * 2 / zelle);
  const ny = Math.ceil((feld.stein + 0.4) * 2 / zelle);

  const pos = [];
  const farben = [];
  const drin = [];
  const farbe = new THREE.Color();
  const obsidian = new THREE.Color(0x241e1b);
  const kupfer = new THREE.Color(0x5a493c);
  const kante = new THREE.Color(0x8a6a4a);
  const golden = new THREE.Color(0xd98f42);
  // Jede Etage leuchtet in ihrer eigenen Farbe durch den Stein
  const toene = raeume.map((r) => ({ r, fels: new THREE.Color(r.thema.fels), glanz: new THREE.Color(r.thema.glanz) }));
  const weite = (r, x, y) => Math.hypot(Math.max(0, Math.abs(x - r.cx) - r.breite * 0.5), (y - r.cy) * 1.3);

  for (let j = 0; j <= ny; j += 1) {
    for (let i = 0; i <= nx; i += 1) {
      // Gitterpunkte verrücken, damit unregelmäßige Facetten entstehen
      const x = x0 + (i + (streu(i, j) - 0.5) * 0.75) * zelle;
      const y = y0 + (j + (streu(j + 57, i) - 0.5) * 0.75) * zelle;
      const d = feld.hohl(x, y) + (rauschen(x * 1.3, y * 1.3) - 0.5) * 0.24;
      const f = falten(x, y);

      const tief = klemme(-d / 1.3, 0, 1);
      const hinten = -1.5 - tief * 0.75 + f * 0.34;
      const vorn = 0.35 + f * 0.75;
      const offen = 1 - weich(-0.42, 0.16, d);
      pos.push(x, y, vorn + (hinten - vorn) * offen);

      // Farbe: außen dunkler Obsidian mit Kupferadern, am Rand Goldkante, innen warmes Durchleuchten
      farbe.copy(obsidian).lerp(kupfer, Math.pow(f, 3) * 0.55);
      if (offen > 0.02) {
        const licht = Math.pow(rauschen(x * 0.55 + 3, y * 0.7 + 8), 2);
        const ton = toene.reduce((a, b) => (weite(b.r, x, y) < weite(a.r, x, y) ? b : a));
        const innen = ton.fels.clone().lerp(ton.glanz, licht * 0.4 * (1 - tief * 0.45));
        innen.multiplyScalar(0.75 + f * 0.5);
        // Das runde Licht an der Rückwand färbt den Stein ringsum golden
        const schein = Math.max(...raeume.map((r) => (r.arm && !r.bereich ? 0 : Math.exp(-(((x - r.cx) / 2.1) ** 2) - ((y - r.floorY - LICHT_HOEHE) / 1.5) ** 2))));
        innen.lerp(golden, schein * 0.6);
        farbe.lerp(innen, offen);
      }
      farbe.lerp(kante, Math.max(0, 1 - Math.abs(d - 0.02) / 0.15) * 0.35);
      farben.push(farbe.r, farbe.g, farbe.b);

      // Ausgefranster Außenrand, der unter Rippen und Fäden verschwindet
      const franse = (rauschen(x * 0.3, y * 2.4) - 0.5) * 3.4;
      drin.push(feld.imStein(x, y, franse));
    }
  }

  const index = [];
  const n = nx + 1;
  for (let j = 0; j < ny; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      const a = j * n + i;
      const [b, c, e] = [a + 1, a + n, a + n + 1];
      if (!(drin[a] && drin[b] && drin[c] && drin[e])) continue;
      if (streu(i + 3, j + 11) > 0.5) index.push(a, b, e, a, e, c);
      else index.push(a, b, c, b, e, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(farben, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/** Sammelt feste Teile und fasst sie je Material zu einem Netz zusammen (wenige Zeichenaufrufe). */
export function erstelleSammler() {
  const proMaterial = new Map();
  const obj = new THREE.Object3D();
  return {
    dazu(geo, material, x, y, z, { rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
      obj.position.set(x, y, z);
      obj.rotation.set(rx, ry, rz);
      obj.scale.set(sx, sy, sz);
      obj.updateMatrix();
      const flach = geo.index ? geo.toNonIndexed() : geo;
      flach.applyMatrix4(obj.matrix);
      if (!proMaterial.has(material)) proMaterial.set(material, []);
      proMaterial.get(material).push(flach.attributes.position.array);
      flach.dispose();
      geo.dispose();
    },
    fertig(ziel, merke) {
      for (const [material, teile] of proMaterial) {
        const alle = new Float32Array(teile.reduce((s, t) => s + t.length, 0));
        let o = 0;
        for (const t of teile) {
          alle.set(t, o);
          o += t.length;
        }
        const geo = merke(new THREE.BufferGeometry());
        geo.setAttribute('position', new THREE.BufferAttribute(alle, 3));
        geo.computeVertexNormals();
        ziel.add(new THREE.Mesh(geo, material));
      }
      proMaterial.clear();
    },
  };
}
