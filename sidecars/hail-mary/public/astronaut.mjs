import * as THREE from './vendor/three.module.min.js';

// Der kleine Astronaut im Hauptschiff steht für die Hauptsitzung. Etwa 1,1 hoch, Füße im Nullpunkt, Blick nach +z.

const WEG_TEMPO = 0.5;
const SZENEN = ['tippen', 'schrauben', 'winken', 'trinken'];

export function erstelleAstronaut() {
  const merke = [];
  const stoff = (color, extra) => {
    const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.18, flatShading: true, roughness: 0.7, ...extra });
    merke.push(m);
    return m;
  };
  const anzug = stoff(0xe9e4d8);
  const falte = stoff(0xb7b1a5);
  const orange = stoff(0xe08a3c);
  const dunkel = stoff(0x2c3138);
  const visier = stoff(0x1c2733, { roughness: 0.12, metalness: 0.5, emissive: 0x16314a, emissiveIntensity: 0.6 });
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
  const rumpf = knoten(gruppe, 0, 0.3, 0);
  teil(rumpf, new THREE.CapsuleGeometry(0.19, 0.12, 3, 9), anzug, 0, 0.17, 0);
  teil(rumpf, new THREE.TorusGeometry(0.19, 0.025, 4, 10), orange, 0, 0.07, 0, Math.PI / 2);
  teil(rumpf, new THREE.BoxGeometry(0.17, 0.11, 0.05), falte, 0, 0.2, 0.18);
  teil(rumpf, new THREE.BoxGeometry(0.04, 0.03, 0.02), licht, -0.04, 0.215, 0.21);
  teil(rumpf, new THREE.BoxGeometry(0.04, 0.03, 0.02), orange, 0.03, 0.215, 0.21);
  teil(rumpf, new THREE.BoxGeometry(0.3, 0.34, 0.14), falte, 0, 0.21, -0.22);
  teil(rumpf, new THREE.CylinderGeometry(0.05, 0.05, 0.3, 7), orange, 0, 0.22, -0.31);

  // Großer runder Helm mit goldenem Rand
  const kopf = knoten(rumpf, 0, 0.36, 0);
  teil(kopf, new THREE.IcosahedronGeometry(0.27, 2), anzug, 0, 0.2, 0);
  teil(kopf, new THREE.SphereGeometry(0.21, 10, 8), visier, 0, 0.2, 0.09).scale.set(1.05, 0.86, 0.95);
  teil(kopf, new THREE.TorusGeometry(0.205, 0.025, 5, 16), orange, 0, 0.2, 0.13).scale.set(1.05, 0.88, 1);
  teil(kopf, new THREE.BoxGeometry(0.08, 0.025, 0.02), licht, -0.07, 0.29, 0.265, -0.35);
  for (const s of [-1, 1]) teil(kopf, new THREE.CylinderGeometry(0.06, 0.06, 0.05, 8), orange, s * 0.27, 0.2, 0, 0, Math.PI / 2);
  teil(kopf, new THREE.CylinderGeometry(0.01, 0.01, 0.16, 4), metall, 0.2, 0.44, -0.05);
  const antenne = teil(kopf, new THREE.SphereGeometry(0.03, 7, 5), licht, 0.2, 0.53, -0.05);

  const [linkerArm, rechterArm] = [-1, 1].map((s) => {
    const arm = knoten(rumpf, s * 0.2, 0.28, 0);
    teil(arm, new THREE.CapsuleGeometry(0.065, 0.16, 2, 7), anzug, 0, -0.12, 0);
    teil(arm, new THREE.CylinderGeometry(0.07, 0.07, 0.03, 7), orange, 0, -0.18, 0);
    teil(arm, new THREE.IcosahedronGeometry(0.075, 1), dunkel, 0, -0.27, 0);
    return arm;
  });
  const beine = [-1, 1].map((s) => {
    const bein = knoten(gruppe, s * 0.1, 0.3, 0);
    teil(bein, new THREE.CapsuleGeometry(0.08, 0.1, 2, 7), anzug, 0, -0.11, 0);
    teil(bein, new THREE.BoxGeometry(0.15, 0.08, 0.22), dunkel, 0, -0.26, 0.03);
    return bein;
  });

  const schluessel = knoten(rechterArm, 0, -0.33, 0.05);
  teil(schluessel, new THREE.BoxGeometry(0.035, 0.22, 0.03), metall, 0, 0, 0.06, Math.PI / 2);
  teil(schluessel, new THREE.TorusGeometry(0.05, 0.02, 4, 7, Math.PI * 1.5), metall, 0, 0, 0.19, Math.PI / 2);
  const becher = knoten(rechterArm, 0, -0.31, 0.06);
  teil(becher, new THREE.CylinderGeometry(0.055, 0.045, 0.11, 8), orange, 0, 0, 0);

  let zustand = 'wartet';
  let ziel = null; // { x, szene }
  let szene = 'tippen';
  let grussBis = 0;
  let drehung = Math.PI;

  /** Geht zu x und macht dort szene ('tippen', 'schrauben', 'winken', 'trinken'). */
  function geheZu(x, neueSzene) {
    ziel = { x, szene: neueSzene };
  }
  /** Hebt kurz beide Arme, etwa wenn das Kugelwesen vorbeirollt. */
  function gruesse(zeit) {
    grussBis = zeit + 2.2;
  }

  let flugRichtung = 1;
  /** Setzt die Haltung sofort, etwa draußen im All: 'fliegen', 'schrauben' oder 'winken'. */
  function haltung(neu, richtung = 1) {
    szene = neu;
    flugRichtung = richtung;
  }

  function aktualisiere(dt, zeit, reduziert) {
    const weich = reduziert ? 1 : 1 - Math.exp(-dt * 8);
    const t = reduziert ? 0 : zeit;
    let laeuft = false;
    if (ziel) {
      const rest = ziel.x - gruppe.position.x;
      const schritt = reduziert ? Infinity : WEG_TEMPO * dt;
      if (Math.abs(rest) <= schritt) {
        gruppe.position.x = ziel.x;
        szene = ziel.szene;
        ziel = null;
      } else {
        gruppe.position.x += Math.sign(rest) * schritt;
        drehung = Math.sign(rest) * Math.PI * 0.5;
        laeuft = true;
      }
    }
    const gruss = zeit < grussBis && !laeuft;
    const s = laeuft ? 'gehen' : gruss ? 'winken' : szene;
    // Am Pult dreht er sich halb weg, so sieht man Helm und Hände
    if (!laeuft) drehung = { tippen: 2.45, schrauben: 0.95, fliegen: flugRichtung * 0.9 }[s] ?? 0;
    gruppe.rotation.y += (drehung - gruppe.rotation.y) * weich;

    const gang = laeuft ? Math.sin(t * 9) : 0;
    beine.forEach((b, i) => (b.rotation.x = s === 'fliegen' ? 0.55 + Math.sin(t * 2 + i * 2) * 0.2 : (i ? 1 : -1) * gang * 0.7));
    const pose = {
      gehen: [gang * 0.6, -gang * 0.6, 0.15, 0.15, 0, 0],
      fliegen: [-0.4 + Math.sin(t * 1.8) * 0.15, -2.5, 0.7, 0.2, -0.25, 0],
      tippen: [-1.25 + Math.sin(t * 9) * 0.13, -1.25 + Math.sin(t * 9 + 2) * 0.13, 0.12, 0.12, 0.12, Math.sin(t * 0.7) * 0.16],
      schrauben: [-0.6, -1.35 + Math.sin(t * 5) * 0.28, 0.35, 0.1, 0.18 + Math.sin(t * 5) * 0.03, 0.12],
      winken: [gruss ? -2.7 : 0, -2.7, gruss ? 0.5 + Math.sin(t * 8) * 0.25 : 0.2, 0.45 + Math.sin(t * 8) * 0.3, -0.12, Math.sin(t * 2) * 0.12],
      trinken: [0, -1.5 - Math.max(0, Math.sin(t * 0.9)) * 0.75, 0.2, -0.25, -Math.max(0, Math.sin(t * 0.9)) * 0.22, 0],
    }[s];
    const [lx, rx, lz, rz, kx, kz] = pose;
    linkerArm.rotation.x += (lx - linkerArm.rotation.x) * weich;
    rechterArm.rotation.x += (rx - rechterArm.rotation.x) * weich;
    linkerArm.rotation.z += (-lz - linkerArm.rotation.z) * weich;
    rechterArm.rotation.z += (rz - rechterArm.rotation.z) * weich;
    kopf.rotation.x += (kx - kopf.rotation.x) * weich;
    kopf.rotation.z += (kz - kopf.rotation.z) * weich;
    rumpf.position.y = 0.3 + Math.abs(gang) * 0.03 + Math.sin(t * 1.7) * 0.006 + (gruss ? Math.abs(Math.sin(t * 6)) * 0.03 : 0);
    schluessel.visible = s === 'schrauben';
    becher.visible = s === 'trinken';
    antenne.scale.setScalar(1 + Math.sin(t * 2.4) * 0.18);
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
    entsorge: () => merke.forEach((m) => m.dispose()),
  };
}
