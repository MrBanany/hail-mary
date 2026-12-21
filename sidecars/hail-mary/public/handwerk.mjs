import * as THREE from './vendor/three.module.min.js';

// Was die Wesen bei der Arbeit tun, neben Tippen, Hämmern und Zeigen: schrauben, bauen, schreiben und sägen.
// Alles liegt vor ihnen auf dem Boden, Hand 0 ist rechts (+x), Hand 1 links.

const holz = new THREE.MeshStandardMaterial({ color: 0x9a6f45, flatShading: true, roughness: 0.8 });
const metall = new THREE.MeshStandardMaterial({ color: 0xb98048, metalness: 0.4, roughness: 0.4, flatShading: true });
const tafel = new THREE.MeshStandardMaterial({ color: 0x24303a, flatShading: true, roughness: 0.6 });

// Woran man in welchem Raum arbeitet. Alle paar Sekunden kommt das Nächste dran.
const FOLGEN = {
  technik: ['tippen', 'schrauben', 'haemmern', 'saegen'],
  labor: ['tragen', 'schreiben', 'tippen', 'schrauben'],
  atelier: ['schreiben', 'tragen', 'saegen', 'bauen'],
  musik: ['tragen', 'schrauben', 'tippen', 'schreiben'],
  karten: ['schreiben', 'tragen', 'bauen', 'tippen'],
  zahlen: ['tippen', 'bauen', 'schreiben', 'tragen'],
  bibliothek: ['tragen', 'schreiben', 'tippen', 'bauen'],
};
const OHNE_RAUM = ['tippen', 'schreiben', 'bauen', 'schrauben'];
export const WECHSEL_S = 11;

/** Die Arbeit zur Zeit zeit. Es beginnt mit der gemeldeten arbeitsArt. */
export function welcheArbeit(arbeitsArt, bereich, zeit) {
  const folge = [arbeitsArt, ...(FOLGEN[bereich] ?? OHNE_RAUM).filter((a) => a !== arbeitsArt)];
  return folge[Math.floor(zeit / WECHSEL_S) % folge.length];
}

const glatt = (x) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

const BLOECKE = 4;
const PRO_BLOCK = 2.1;
const HOCH = 0.13;

/** stein, dunkel und glimmen sind die Materialien des Wesens, merke gibt die Formen später frei. */
export function erstelleHandwerk(eltern, merke, { stein, dunkel, glimmen }) {
  const gruppen = {};
  const neu = (art) => {
    const g = new THREE.Group();
    g.visible = false;
    eltern.add(g);
    gruppen[art] = g;
    return g;
  };
  const teil = (ziel, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(merke(geo), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    ziel.add(m);
    return m;
  };
  const kiste = (...m) => new THREE.BoxGeometry(...m);

  // Schrauben: eine dicke Mutter auf einem Steinsockel, der Schlüssel dreht sie Stück für Stück fest
  const schrauben = neu('schrauben');
  teil(schrauben, new THREE.CylinderGeometry(0.17, 0.2, 0.16, 7), dunkel, 0, 0.08, 0.66);
  const mutter = teil(schrauben, new THREE.CylinderGeometry(0.1, 0.1, 0.09, 6), metall, 0, 0.21, 0.66);
  teil(schrauben, new THREE.CylinderGeometry(0.035, 0.035, 0.12, 8), glimmen, 0, 0.25, 0.66);
  const schluessel = new THREE.Group();
  schluessel.position.set(0, 0.24, 0.66);
  teil(schluessel, new THREE.TorusGeometry(0.115, 0.03, 4, 6), metall, 0, 0, 0, Math.PI / 2);
  teil(schluessel, kiste(0.32, 0.04, 0.06), metall, 0.26, 0, 0);
  schrauben.add(schluessel);

  // Bauen: vier Steine werden gestapelt, danach geht es von vorn los
  const bauen = neu('bauen');
  const bloecke = Array.from({ length: BLOECKE }, (_, i) => teil(bauen, kiste(0.26 - i * 0.03, HOCH, 0.22 - i * 0.02), [stein, holz, stein, glimmen][i]));

  // Schreiben: eine schräge Schiefertafel, auf der Zeile um Zeile wächst
  const schreiben = neu('schreiben');
  const brett = new THREE.Group();
  brett.position.set(-0.02, 0.36, 0.64);
  brett.rotation.x = 0.95;
  teil(brett, kiste(0.62, 0.4, 0.03), holz);
  teil(brett, kiste(0.56, 0.34, 0.035), tafel, 0, 0, 0.002);
  const zeilen = [0.1, 0.02, -0.06].map((y) => {
    const z = new THREE.Group();
    z.position.set(-0.22, y, 0.024);
    teil(z, kiste(1, 0.022, 0.008), glimmen, 0.5);
    brett.add(z);
    return z;
  });
  schreiben.add(brett);
  const griffel = new THREE.Group();
  teil(griffel, new THREE.CylinderGeometry(0.018, 0.018, 0.24, 5), metall, 0, 0.12, 0);
  teil(griffel, new THREE.ConeGeometry(0.018, 0.05, 5), glimmen, 0, -0.02, 0, Math.PI);
  griffel.rotation.set(0.5, 0, -0.4);
  schreiben.add(griffel);

  // Sägen: ein Balken auf zwei Steinen, dazu Späne
  const saegen = neu('saegen');
  for (const x of [-0.2, 0.14]) teil(saegen, kiste(0.1, 0.12, 0.24), dunkel, x, 0.06, 0.66);
  teil(saegen, kiste(0.62, 0.11, 0.13), holz, -0.02, 0.175, 0.66);
  const saege = new THREE.Group();
  teil(saege, kiste(0.018, 0.09, 0.46), metall, 0, 0, 0);
  teil(saege, kiste(0.05, 0.12, 0.09), dunkel, 0, 0.03, 0.24);
  saegen.add(saege);
  const spaene = Array.from({ length: 3 }, () => teil(saegen, kiste(0.03, 0.02, 0.03), holz));

  /** Zeigt nur das Werkzeug von art, bei null keines. */
  function zeige(art) {
    for (const [name, g] of Object.entries(gruppen)) g.visible = name === art;
  }

  /**
   * Bewegt Werkzeug und Hände. koerper(dy, rx, rz) neigt den Panzer, hand(index, x, y, z) führt eine Hand.
   * Liefert false, wenn art hier nicht vorkommt.
   */
  function arbeite(art, t, koerper, hand) {
    if (!gruppen[art]) return false;
    zeige(art);
    if (art === 'schrauben') {
      // Kräftig anziehen, locker zurück, die Mutter dreht nur beim Anziehen mit
      const u = (t * 0.62) % 1;
      const zug = u < 0.55 ? glatt(u / 0.55) : 1 - glatt((u - 0.55) / 0.45);
      const w = 0.75 - zug * 1.3;
      schluessel.rotation.y = w;
      mutter.rotation.y = -(Math.floor(t * 0.62) + glatt(u / 0.55)) * 1.3;
      const [x, z] = [Math.cos(w) * 0.42, 0.66 - Math.sin(w) * 0.42];
      koerper(-0.05 * zug, 0.2 + zug * 0.06, 0.08 - zug * 0.16);
      hand(0, x, 0.28, z);
      hand(1, -0.3, 0.16, 0.66);
    } else if (art === 'bauen') {
      const runde = t % (BLOECKE * PRO_BLOCK + 2.4);
      const nr = Math.min(BLOECKE, Math.floor(runde / PRO_BLOCK));
      const u = nr < BLOECKE ? (runde - nr * PRO_BLOCK) / PRO_BLOCK : 0;
      const weg = nr < BLOECKE ? 0 : glatt((runde - BLOECKE * PRO_BLOCK - 1.7) / 0.6);
      const [holX, holY, holZ] = [0.66, 0.1, 0.5];
      const oben = HOCH / 2 + nr * HOCH;
      // Hand: hinüber zum Vorrat, im Bogen zum Stapel, absetzen
      const k = glatt((u - 0.35) / 0.4);
      const hin = u < 0.35 ? glatt(u / 0.35) : 1 - k;
      const bogen = Math.sin((u < 0.35 ? hin : k) * Math.PI) * 0.16;
      const hx = nr < BLOECKE ? 0.08 + (holX - 0.08) * hin : 0.42;
      const hy = nr < BLOECKE ? oben + 0.1 + (holY - oben) * hin + bogen : 0.5;
      const hz = nr < BLOECKE ? 0.66 + (holZ - 0.66) * hin : 0.6;
      bloecke.forEach((b, i) => {
        b.visible = i <= nr && weg < 1;
        b.scale.setScalar(Math.max(0.01, 1 - weg));
        b.rotation.y = (i % 2 ? 0.25 : -0.15) + (i === nr ? hin * 0.8 : 0);
        if (i < nr || u > 0.75) b.position.set(0, HOCH / 2 + i * HOCH, 0.68);
        else if (u < 0.35) b.position.set(holX, holY - 0.03, holZ);
        else b.position.set(hx - 0.08 * (1 - hin), hy - 0.1, hz + 0.02);
      });
      const stolz = nr === BLOECKE ? Math.sin(Math.min(1, (runde - BLOECKE * PRO_BLOCK) / 1.7) * Math.PI) : 0;
      koerper(stolz * 0.06, 0.12 - stolz * 0.2, -hin * 0.14);
      hand(0, Math.max(0.28, hx + 0.1), Math.max(0.12, hy + 0.02) + stolz * 0.25, hz);
      hand(1, -0.32, 0.14 + Math.min(nr, 3) * 0.09 + stolz * 0.3, 0.64);
    } else if (art === 'schreiben') {
      const v = (t * 0.3) % 3.6;
      const zeile = Math.min(2, Math.floor(v));
      const u = v < 3 ? Math.min(1, (v - zeile) * 1.15) : 1;
      zeilen.forEach((z, i) => {
        const lang = [0.44, 0.36, 0.4][i];
        z.scale.x = Math.max(0.001, lang * (i < zeile ? 1 : i === zeile ? u : 0));
      });
      const kritzel = v < 3 ? Math.sin(t * 13) * 0.016 : 0.05;
      griffel.position.set(-0.24 + u * [0.44, 0.36, 0.4][zeile], 0.08 - zeile * 0.08 + kritzel, 0.05).applyEuler(brett.rotation).add(brett.position);
      koerper(-0.02, 0.17, (0.5 - u) * 0.1);
      hand(0, Math.max(0.2, griffel.position.x + 0.2), griffel.position.y + 0.12, griffel.position.z - 0.02);
      hand(1, -0.38, 0.3, 0.6);
    } else {
      const zug = Math.sin(t * 4.2);
      const tief = 0.05 * ((t * 0.16) % 1);
      saege.position.set(0.18, 0.27 - tief, 0.7 + zug * 0.09);
      koerper(-0.02 + zug * 0.01, 0.2 + zug * 0.07, 0.04);
      hand(0, 0.24, 0.32 - tief, 0.86 + zug * 0.09);
      hand(1, -0.3, 0.25, 0.62);
      spaene.forEach((s, i) => {
        const p = (t * 1.4 + i / 3) % 1;
        s.position.set(0.2 + p * 0.1 * (i - 1), 0.16 - p * 0.14, 0.74 + p * 0.08);
        s.scale.setScalar(1 - p * 0.6);
      });
    }
    return true;
  }
  return { zeige, arbeite };
}
