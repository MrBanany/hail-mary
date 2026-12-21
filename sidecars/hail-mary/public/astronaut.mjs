import * as THREE from './vendor/three.module.min.js';

// Der kleine Astronaut im Hauptschiff steht für die Hauptsitzung. Etwa 1,2 hoch, Füße im Nullpunkt, Blick nach +z.

const WEG_TEMPO = 0.42;
const SCHRITT_WEIT = 0.62; // Weg für einen Doppelschritt
const HUEFTE = 0.43; // Höhe der Hüfte über den Sohlen
const SZENEN = ['tippen', 'schrauben', 'winken', 'trinken'];

export function erstelleAstronaut() {
  const merke = [];
  const stoff = (color, extra) => {
    const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.18, flatShading: true, roughness: 0.7, ...extra });
    merke.push(m);
    return m;
  };
  const anzug = stoff(0xeeeae0);
  const helm = stoff(0xf4f1ea, { flatShading: false, roughness: 0.35 });
  const falte = stoff(0xa9a59b);
  const orange = stoff(0xd98a45);
  const dunkel = stoff(0x343a42);
  const spiegelung = visierBild();
  const visier = stoff(0xffffff, { flatShading: false, roughness: 0.18, metalness: 0.25, map: spiegelung, emissiveMap: spiegelung, emissiveIntensity: 0.55 });
  if (!spiegelung) for (const f of [visier.color, visier.emissive]) f.set(0xc98a3a);
  const metall = stoff(0x9aa0a6, { metalness: 0.4, roughness: 0.4 });
  const licht = new THREE.MeshBasicMaterial({ color: 0x8fe3d2 });
  merke.push(licht);

  function teil(ziel, geo, material, x, y, z, rx = 0, rz = 0) {
    const m = new THREE.Mesh(geo, material);
    merke.push(geo);
    m.position.set(x, y, z);
    m.rotation.set(rx, 0, rz);
    ziel.add(m);
    return m;
  }
  const knoten = (ziel, x, y, z) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    ziel.add(g);
    return g;
  };

  const gruppe = new THREE.Group();
  gruppe.name = 'astronaut';
  const rumpf = knoten(gruppe, 0, HUEFTE, 0);
  teil(rumpf, new THREE.CapsuleGeometry(0.16, 0.15, 5, 14), anzug, 0, 0.2, 0).scale.z = 0.86;
  teil(rumpf, new THREE.CapsuleGeometry(0.135, 0.03, 4, 12), falte, 0, 0.07, 0).scale.z = 0.9;
  teil(rumpf, new THREE.TorusGeometry(0.145, 0.02, 5, 16), dunkel, 0, 0.085, 0, Math.PI / 2);
  for (const s of [-1, 1]) teil(rumpf, new THREE.BoxGeometry(0.07, 0.075, 0.05), falte, s * 0.1, 0.06, 0.12);
  // Brustgerät mit zwei Lämpchen und Schläuchen zum Rucksack
  teil(rumpf, new THREE.BoxGeometry(0.17, 0.11, 0.06), falte, 0, 0.24, 0.145);
  teil(rumpf, new THREE.BoxGeometry(0.13, 0.05, 0.02), dunkel, 0, 0.255, 0.175);
  teil(rumpf, new THREE.BoxGeometry(0.03, 0.018, 0.01), licht, -0.035, 0.258, 0.188);
  teil(rumpf, new THREE.BoxGeometry(0.03, 0.018, 0.01), orange, 0.025, 0.258, 0.188);
  for (const s of [-1, 1]) {
    const bogen = [[0.075, 0.21, 0.165], [0.165, 0.15, 0.13], [0.19, 0.17, -0.02], [0.12, 0.2, -0.17]];
    const schlauch = new THREE.CatmullRomCurve3(bogen.map(([x, y, z]) => new THREE.Vector3(s * x, y, z)));
    teil(rumpf, new THREE.TubeGeometry(schlauch, 12, 0.013, 5), s > 0 ? orange : dunkel, 0, 0, 0);
  }
  // Rucksack aus zwei runden Tanks mit Deckel
  for (const s of [-1, 1]) teil(rumpf, new THREE.CapsuleGeometry(0.075, 0.2, 4, 10), anzug, s * 0.078, 0.21, -0.2);
  teil(rumpf, new THREE.BoxGeometry(0.2, 0.2, 0.09), falte, 0, 0.2, -0.165);
  teil(rumpf, new THREE.BoxGeometry(0.3, 0.035, 0.12), orange, 0, 0.27, -0.21);

  // Runder Helm mit goldenem Visier, darin spiegelt sich der Horizont
  teil(rumpf, new THREE.TorusGeometry(0.115, 0.025, 6, 18), metall, 0, 0.4, 0, Math.PI / 2);
  const kopf = knoten(rumpf, 0, 0.42, 0);
  teil(kopf, new THREE.SphereGeometry(0.195, 24, 18), helm, 0, 0.14, 0);
  teil(kopf, new THREE.SphereGeometry(0.17, 24, 16), visier, 0, 0.145, 0.055).scale.set(1, 0.84, 0.95);
  teil(kopf, new THREE.TorusGeometry(0.158, 0.016, 6, 26), falte, 0, 0.145, 0.105).scale.set(1.02, 0.86, 1);
  for (const s of [-1, 1]) {
    teil(kopf, new THREE.CylinderGeometry(0.045, 0.05, 0.04, 12), orange, s * 0.19, 0.14, 0, 0, Math.PI / 2);
    teil(kopf, new THREE.BoxGeometry(0.035, 0.03, 0.06), dunkel, s * 0.165, 0.26, 0.07);
  }
  const antenne = teil(kopf, new THREE.SphereGeometry(0.016, 8, 6), licht, -0.165, 0.262, 0.105);

  // Arme und Beine haben Ellbogen und Knie
  const [linkerArm, rechterArm] = [-1, 1].map((s) => {
    const arm = knoten(rumpf, s * 0.185, 0.32, 0);
    teil(arm, new THREE.SphereGeometry(0.073, 12, 9), anzug, 0, 0, 0);
    teil(arm, new THREE.CapsuleGeometry(0.056, 0.1, 3, 10), anzug, 0, -0.08, 0);
    teil(arm, new THREE.TorusGeometry(0.058, 0.01, 4, 12), orange, 0, -0.06, 0, Math.PI / 2);
    const unten = knoten(arm, 0, -0.17, 0);
    teil(unten, new THREE.SphereGeometry(0.054, 10, 8), falte, 0, 0, 0);
    teil(unten, new THREE.CapsuleGeometry(0.052, 0.07, 3, 10), anzug, 0, -0.075, 0);
    teil(unten, new THREE.CylinderGeometry(0.055, 0.055, 0.025, 12), orange, 0, -0.135, 0);
    teil(unten, new THREE.SphereGeometry(0.052, 10, 8), dunkel, 0, -0.18, 0.005).scale.set(0.9, 1.15, 0.8);
    teil(unten, new THREE.CapsuleGeometry(0.017, 0.035, 2, 6), dunkel, -s * 0.045, -0.17, 0.02, 0, -s * 0.6);
    return Object.assign(arm, { unten });
  });
  const beine = [-1, 1].map((s) => {
    const bein = knoten(gruppe, s * 0.082, HUEFTE, 0);
    teil(bein, new THREE.CapsuleGeometry(0.073, 0.09, 3, 10), anzug, 0, -0.08, 0);
    const unten = knoten(bein, 0, -0.19, 0);
    teil(unten, new THREE.SphereGeometry(0.066, 10, 8), falte, 0, 0, 0);
    teil(unten, new THREE.CapsuleGeometry(0.066, 0.06, 3, 10), anzug, 0, -0.08, 0);
    teil(unten, new THREE.CylinderGeometry(0.072, 0.072, 0.03, 12), orange, 0, -0.125, 0);
    teil(unten, new THREE.CapsuleGeometry(0.062, 0.075, 4, 10), dunkel, 0, -0.178, 0.035, Math.PI / 2);
    return Object.assign(bein, { unten });
  });

  const schluessel = knoten(rechterArm.unten, 0, -0.2, 0.03);
  teil(schluessel, new THREE.BoxGeometry(0.03, 0.2, 0.025), metall, 0, 0, 0.06, Math.PI / 2);
  teil(schluessel, new THREE.TorusGeometry(0.042, 0.017, 5, 10, Math.PI * 1.5), metall, 0, 0, 0.18, Math.PI / 2);
  const becher = knoten(rechterArm.unten, 0, -0.2, 0.055);
  teil(becher, new THREE.CylinderGeometry(0.045, 0.038, 0.1, 12), orange, 0, 0, 0, Math.PI / 2);

  let zustand = 'wartet';
  let ziel = null; // { x, szene }
  let szene = 'tippen';
  let grussBis = 0;
  let drehung = Math.PI;

  /** Geht zu x und macht dort szene ('tippen', 'schrauben', 'winken', 'trinken'). */
  function geheZu(x, neueSzene) {
    ziel = { x, szene: neueSzene };
  }
  /** Winkt kurz, etwa wenn das Kugelwesen vorbeirollt. */
  function gruesse(zeit) {
    grussBis = zeit + 2.2;
  }

  let flugRichtung = 1;
  let tempo = WEG_TEMPO;
  let schritt = 0; // Takt der Beine, wächst mit dem Weg, so rutscht nichts
  /** Setzt die Haltung sofort, etwa draußen im All: 'fliegen', 'gehen', 'gucken', 'ausschau', 'zeigen', 'schrauben' oder 'winken'. gehTempo: Weg pro Sekunde. */
  function haltung(neu, richtung = 1, gehTempo = WEG_TEMPO) {
    tempo = gehTempo;
    szene = neu;
    flugRichtung = richtung;
  }

  function aktualisiere(dt, zeit, reduziert) {
    const weich = reduziert ? 1 : 1 - Math.exp(-dt * 5);
    const t = reduziert ? 0 : zeit;
    let laeuft = !ziel && szene === 'gehen'; // von außen bewegt, siehe rundgang.mjs
    if (laeuft) drehung = flugRichtung * 1.35;
    if (ziel) {
      const rest = ziel.x - gruppe.position.x;
      const weit = reduziert ? Infinity : WEG_TEMPO * dt;
      if (Math.abs(rest) <= weit) {
        gruppe.position.x = ziel.x;
        szene = ziel.szene;
        ziel = null;
      } else {
        gruppe.position.x += Math.sign(rest) * weit;
        drehung = Math.sign(rest) * Math.PI * 0.5;
        laeuft = true;
      }
    }
    const gruss = zeit < grussBis && !laeuft;
    const s = laeuft ? 'gehen' : gruss ? 'winken' : szene;
    // Am Pult dreht er sich halb weg, so sieht man Helm und Hände
    if (!laeuft) drehung = { tippen: 2.45, schrauben: 0.95, fliegen: flugRichtung * 0.9, gucken: flugRichtung * 1.9, zeigen: flugRichtung * 0.9, ausschau: Math.sin(t * 0.7) * 0.9 }[s] ?? 0;
    gruppe.rotation.y += (drehung - gruppe.rotation.y) * weich;

    if (laeuft && !reduziert) schritt += ((dt * tempo) / SCHRITT_WEIT) * Math.PI * 2;
    const gang = laeuft ? Math.sin(schritt) : 0;
    const flott = reduziert ? 1 : 1 - Math.exp(-dt * (laeuft ? 20 : 6));
    beine.forEach((b, i) => {
      const phase = schritt + i * Math.PI;
      const [huefte, knie] = s === 'fliegen' ? [0.25 + Math.sin(t * 1.1 + i * 2) * 0.12, 0.55 + i * 0.25] : laeuft ? [-Math.sin(phase) * 0.55 - 0.08, 0.1 + Math.max(0, Math.cos(phase + 0.35)) ** 1.5 * 0.95] : [0, 0];
      b.rotation.x += (huefte - b.rotation.x) * flott;
      b.unten.rotation.x += (knie - b.unten.rotation.x) * flott;
    });
    const schluck = Math.max(0, Math.sin(t * 0.7));
    // Schulter links und rechts, abgespreizt links und rechts, Kopf nicken und neigen, Ellbogen links und rechts
    const pose = {
      gehen: [-gang * 0.6, gang * 0.6, 0.12, 0.12, -0.05, -gang * 0.04, -0.55 - gang * 0.25, -0.55 + gang * 0.25],
      fliegen: [-0.35 + Math.sin(t * 0.9) * 0.12, -2.3, 0.6, 0.15, -0.3, 0, -0.5, -0.25],
      zeigen: [0.1, -1.35 + Math.sin(t * 2.2) * 0.08, 0.1, flugRichtung > 0 ? -0.1 : 0.35, 0.05, Math.sin(t * 1.1) * 0.1, -0.35, -0.12],
      ausschau: [0.15, -2.15, 0.1, 0.35, -0.06, Math.sin(t * 0.9) * 0.08, -0.3, -1.35],
      gucken: [0.35, 0.35, -0.05, -0.05, 0.1 + Math.sin(t * 0.5) * 0.08, Math.sin(t * 0.8) * 0.14, -0.5, -0.5],
      tippen: [-0.7 + Math.sin(t * 4) * 0.05, -0.7 + Math.sin(t * 4 + 2) * 0.05, 0.1, 0.1, 0.12, Math.sin(t * 0.4) * 0.1, -0.75, -0.75],
      schrauben: [-0.55, -0.85 + Math.sin(t * 2.6) * 0.16, 0.3, 0.08, 0.2, 0.1, -0.7, -0.7 + Math.sin(t * 2.6) * 0.14],
      winken: [gruss ? -0.2 : 0, -0.35, 0.12, 2.3 + Math.sin(t * 4) * 0.16, -0.08, Math.sin(t * 1.2) * 0.08, -0.15, 0],
      trinken: [0, -0.55 - schluck * 0.45, 0.12, -0.12, -schluck * 0.18, 0, -0.15, -1.15 - schluck * 0.75],
    }[s];
    const [lx, rx, lz, rz, kx, kz, le, re] = pose;
    for (const [teilchen, achse, soll] of [
      [linkerArm, 'x', lx], [rechterArm, 'x', rx], [linkerArm, 'z', -lz], [rechterArm, 'z', rz],
      [linkerArm.unten, 'x', le], [rechterArm.unten, 'x', re], [kopf, 'x', kx], [kopf, 'z', kz],
    ]) teilchen.rotation[achse] += (soll - teilchen.rotation[achse]) * (laeuft ? flott : weich);
    // Beim Gehen federt und dreht sich der Rumpf mit, im Stand verlagert er langsam das Gewicht
    const steht = laeuft || s === 'fliegen' ? 0 : Math.sin(t * 0.8);
    rumpf.position.y = HUEFTE + (laeuft ? Math.cos(schritt * 2) * 0.018 : Math.sin(t * 1.3) * 0.006);
    rumpf.position.x += (steht * 0.012 - rumpf.position.x) * weich;
    rumpf.rotation.x += ((laeuft ? 0.07 : 0) - rumpf.rotation.x) * weich;
    rumpf.rotation.y += (gang * 0.16 - rumpf.rotation.y) * flott;
    rumpf.rotation.z += ((laeuft ? Math.cos(schritt) * 0.045 : steht * 0.03) - rumpf.rotation.z) * flott;
    schluessel.visible = s === 'schrauben';
    becher.visible = s === 'trinken';
    antenne.scale.setScalar(1 + Math.sin(t * 1.6) * 0.15);
  }

  return {
    gruppe,
    SZENEN,
    geheZu,
    haltung,
    gruesse,
    aktualisiere,
    setzeZustand: (neu) => (zustand = neu),
    arbeitet: () => zustand === 'arbeitet',
    entsorge: () => [...merke, spiegelung].forEach((m) => m?.dispose()),
  };
}

/** Was sich im goldenen Visier spiegelt: heller Himmel, eine Horizontlinie, dunkler Boden und ein Fensterglanz. */
function visierBild() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  [c.width, c.height] = [512, 256];
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 40, 0, 216);
  g.addColorStop(0, '#ffe2a0');
  g.addColorStop(0.42, '#d8923c');
  g.addColorStop(0.56, '#7a4218');
  g.addColorStop(0.62, '#2a1a14');
  g.addColorStop(1, '#5a3216');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  // Vorn liegt bei einem Viertel der Bildbreite
  ctx.fillStyle = 'rgba(255, 246, 220, 0.75)';
  ctx.beginPath();
  ctx.ellipse(94, 92, 20, 9, -0.5, 0, Math.PI * 2);
  ctx.fill();
  const bild = new THREE.CanvasTexture(c);
  bild.colorSpace = THREE.SRGBColorSpace;
  return bild;
}
