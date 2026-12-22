import * as THREE from './vendor/three.module.min.js';
import { erstelleHandwerk, welcheArbeit } from './handwerk.mjs';
import { baueWerkzeug } from './werkzeug.mjs';
import { holeModell } from './laden.mjs';
import { KUGEL_RADIUS } from './masse.mjs';

// Deterministischer Hash (FNV-1a 32-Bit) aus dem Namen,
// damit jedes Steinwesen immer dieselbe Farbe und Form hat.
function hashName(text) {
  let h = 2166136261;
  const s = String(text || 'steinwesen');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function zufallAusSeed(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Kuratierte Mineral-Steinfarben (Braun-, Grau- und Schiefertöne)
// mit gutem Kontrast zum dunklen Hintergrund (#130F1E) und warmem Schiffslicht.
const STEIN_PALETTE = [
  { haupt: 0x766c63, akzent: 0x94887d, dunkel: 0x4e4640 }, // Warmer Basalt-Braun
  { haupt: 0x8b7765, akzent: 0xa8927e, dunkel: 0x5c4d40 }, // Sandstein-Ocker
  { haupt: 0x637182, akzent: 0x7f8fa3, dunkel: 0x424c59 }, // Blauer Schiefer
  { haupt: 0x6c7a71, akzent: 0x87988d, dunkel: 0x48544d }, // Moos-Granit
  { haupt: 0x836976, akzent: 0xa08492, dunkel: 0x58454f }, // Porphyr-Stein
  { haupt: 0x7d7a86, akzent: 0x9a97a4, dunkel: 0x53505b }, // Mondstein-Schiefer
  { haupt: 0x7d695b, akzent: 0x9a8474, dunkel: 0x54453b }, // Kupfer-Gneis
  { haupt: 0x6d7288, akzent: 0x898fa8, dunkel: 0x494d5e }, // Sternen-Quarz
];

// Dezente, schlichte Gurt-/Tuchfarben am Panzer

// Ruhige, warme bis violette Ritzen-Glimmfarben (kein schnelles Blinken)
const RITZ_PALETTE = [
  0xc04fc4, // Akzent-Magenta
  0xd468d0, // Hell-Magenta
  0x9e63eb, // Ruhiges Violett
  0xe0709e, // Warmes Rosen-Glimmen
  0xe39659, // Warmes Bernstein-Glimmen
  0xb55ce0, // Kristall-Violett
];

// Fünf gleichmäßige Beine rundum (5-zählige Symmetrie, je 72°):
// 0 & 1 vorne (zum Arbeiten & Zettel tragen), 2 & 3 seitlich-hinten, 4 hinten-mitte.
const BEIN_WINKEL = [
  0.628,     // 0: +36° (vorne-rechts)
  -0.628,    // 1: -36° (vorne-links)
  1.885,     // 2: +108° (mitte-rechts)
  -1.885,    // 3: -108° (mitte-links)
  Math.PI,   // 4: 180° (hinten-mitte)
];

const NACHBAR_BEINE = [
  [1, 2],
  [0, 3],
  [0, 4],
  [1, 4],
  [2, 3],
];

const LAUF_TAKT = [0, 0.6, 0.4, 0.2, 0.8]; // Takt der Beine beim Laufen in der Kugel, Nachbarn nie zugleich

const Y_ACHSE = new THREE.Vector3(0, 1, 0);

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function kuerzesterWinkel(aktuell, ziel) {
  let diff = (ziel - aktuell) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

// Verschiebt Vertices einer Low-Poly-Geometrie leicht deterministisch,
// damit jede Felsplatte organisch-kantig wirkt.
function verformeFelsGeometrie(geo, staerke, rand) {
  const pos = geo.attributes.position;
  const gitter = new Map();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const key = `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
    let delta = gitter.get(key);
    if (!delta) {
      delta = [
        (rand() - 0.5) * 2 * staerke,
        (rand() - 0.5) * 2 * staerke,
        (rand() - 0.5) * 2 * staerke,
      ];
      gitter.set(key, delta);
    }
    pos.setXYZ(i, x + delta[0], y + delta[1], z + delta[2]);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

// Glaskugel, in der die Wesen unterwegs sind: aus Dreiecken wie geschliffenes Kristall. Alle teilen sich Form und Material.
const kugelForm = new THREE.IcosahedronGeometry(KUGEL_RADIUS, 1);
const KUGEL_WESEN = 0.8; // Größe des Wesens in der Kugel
const kugelKanten = new THREE.EdgesGeometry(kugelForm, 1);
const NUR_LAGE = 31; // Ebene, die keine Kamera zeichnet
const gliedFormen = new Map();
/** Eigene Kopie der Form, damit die gezeichneten Beine nicht mit den einzelnen Teilen verwechselt werden. */
function gliedForm(name) {
  if (!gliedFormen.has(name)) gliedFormen.set(name, holeModell(name).clone());
  return gliedFormen.get(name);
}

const kugelGlas = new THREE.MeshStandardMaterial({
  color: 0xffe6c2,
  emissive: 0x4a3018,
  roughness: 0.05,
  metalness: 0.2,
  flatShading: true,
  transparent: true,
  opacity: 0.2,
  depthWrite: false,
});
const kugelLinie = new THREE.LineBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0.6 });

// Aufsteigende Zeichen: Die Wesen sprechen in Klängen, schlafende Wesen schnarchen
function zeichenTextur(zeichen) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffe7c2';
  ctx.font = 'bold 50px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(zeichen, 32, 34);
  return new THREE.CanvasTexture(c);
}
const ZEICHEN = { note: zeichenTextur('♪'), schlaf: zeichenTextur('z') };
const ACHSE_X = new THREE.Vector3(1, 0, 0);
const ACHSE_Z = new THREE.Vector3(0, 0, 1);

const WESEN_TOENUNG = [0xffe8c8, 0xc6d6e8, 0xf2c4a6, 0xc6dabf, 0xe6c4cc, 0xd2cae6];

const EINLAGE_DAUER = {
  jonglieren: 5.5, tanzen: 5, fangen: 1.8, stupsen: 2.2, strecken: 3.4, kratzen: 2.8, gucken: 4.2, trommeln: 3.6, niesen: 2.6, festhalten: 6, graben: 3.6, schreck: 1.5,
};

export function erstelleWesen(daten = {}) {
  const id = String(daten.id || daten.name || 'wesen');
  const name = String(daten.name || id);
  const istKoordinator = daten.rolle === 'koordinator';

  const seed = hashName(name);
  const rand = zufallAusSeed(seed);

  const farbSet = STEIN_PALETTE[seed % STEIN_PALETTE.length];
  const ritzFarbe = istKoordinator
    ? 0xd65fd4
    : RITZ_PALETTE[(seed >>> 5) % RITZ_PALETTE.length];
  // Kompakter Maßstab passend zu bau.mjs (~1.0 hoch, Koordinator ~1.2x)
  const normSkala = 1.36 * (istKoordinator ? 1.2 : 0.93 + rand() * 0.14);
  let grundSkala = normSkala;
  let zielSkala = normSkala; // kleiner, wenn viele im selben Raum stehen
  const ruheBlickY = (rand() - 0.5) * 0.45; // freundliche 3/4-Drehung zur Kamera

  // Ressourcen-Listen für sauberes entsorge()
  const geometrien = [];
  const materialien = [];
  function trackGeo(g) {
    geometrien.push(g);
    return g;
  }
  function trackMat(m) {
    materialien.push(m);
    return m;
  }

  // Materialien (Low-Poly flatShading, rauer Fels + dezentes Tuch + ruhiges Ritzen-Glimmen)
  const hauptSteinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: farbSet.haupt,
      emissive: farbSet.haupt,
      emissiveIntensity: 0.42,
      roughness: 0.88,
      metalness: 0.08,
      flatShading: true,
    })
  );
  const akzentSteinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: farbSet.akzent,
      emissive: farbSet.akzent,
      emissiveIntensity: 0.5,
      roughness: 0.83,
      metalness: 0.1,
      flatShading: true,
    })
  );
  const dunkelSteinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: farbSet.dunkel,
      emissive: farbSet.dunkel,
      emissiveIntensity: 0.3,
      roughness: 0.92,
      metalness: 0.06,
      flatShading: true,
    })
  );
  // Echter Stein aus Blender, je Wesen leicht anders getönt
  const steinMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: WESEN_TOENUNG[seed % WESEN_TOENUNG.length],
      roughness: 0.82,
      metalness: 0.04,
    })
  );
  const ritzMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: ritzFarbe,
      emissive: ritzFarbe,
      emissiveIntensity: 0.9,
      roughness: 0.35,
      metalness: 0.15,
      flatShading: true,
    })
  );
  const zettelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4ead5,
      emissive: 0x3b2c44,
      emissiveIntensity: 0.25,
      roughness: 0.85,
      flatShading: true,
    })
  );
  const zettelPinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc04fc4,
      emissive: 0xc04fc4,
      emissiveIntensity: 0.7,
      roughness: 0.4,
      flatShading: true,
    })
  );
  const auswahlMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xc04fc4,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const trefferMat = trackMat(
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    })
  );

  // Wurzelgruppe
  const gruppe = new THREE.Group();
  gruppe.name = `wesen-${id}`;
  gruppe.userData.helferId = id;

  // Skalierte innere Gruppe für Körper + Beine + Requisiten
  const modellGruppe = new THREE.Group();
  modellGruppe.scale.setScalar(grundSkala);
  gruppe.add(modellGruppe);

  const kugelHalter = new THREE.Group(); // gleicht die Drehung des Wesens aus, damit die Kugel sauber rollt
  const kugel = new THREE.Group();
  kugel.add(new THREE.Mesh(kugelForm, kugelGlas), new THREE.LineSegments(kugelKanten, kugelLinie));
  kugelHalter.add(kugel);
  kugelHalter.position.y = KUGEL_RADIUS * 0.96;
  kugelHalter.visible = false;
  gruppe.add(kugelHalter);
  const zeichen = [0, 1].map(() => {
    const s = new THREE.Sprite(trackMat(new THREE.SpriteMaterial({ transparent: true, depthWrite: false })));
    s.visible = false;
    gruppe.add(s);
    return s;
  });
  function bewegeZeichen(t, reduziert) {
    const schlaeft = zustand === 'wartet';
    // Arbeitende summen ab und zu, nach dem Jubeln wird es still
    const an = !reduziert && !tauchtAuf && (schlaeft || jubelZeit > 0 || (zustand === 'arbeitet' && Math.sin(t * 0.5) > 0.1));
    zeichen.forEach((s, i) => {
      const p = (t * (schlaeft ? 0.28 : 0.5) + i * 0.5) % 1;
      s.visible = an;
      s.material.map = schlaeft ? ZEICHEN.schlaf : ZEICHEN.note;
      s.material.opacity = Math.sin(p * Math.PI);
      s.position.set((0.62 + Math.sin(p * 5 + i) * 0.12) * grundSkala, (0.85 + p * 0.75) * grundSkala, 0.5);
      s.scale.setScalar((schlaeft ? 0.2 + p * 0.18 : 0.34) * grundSkala);
    });
  }

  let kugelGrad = 0; // 0 = keine Kugel, 1 = geschlossen
  let abtauchZiel = null;
  let einlage = null; // { art, seite, zeit }
  let abtauchZeit = 0;

  // Unsichtbare Klick-Hilfe (erleichtert Auswahl im schmalen 450px-Fenster)
  const trefferMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.7, 0.76, 1.12, 8)),
    trefferMat
  );
  trefferMesh.position.set(0, 0.56, 0);
  modellGruppe.add(trefferMesh);

  // Auswahl-Ring am Boden
  const auswahlRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.68, 0.79, 20)),
    auswahlMat
  );
  auswahlRing.rotation.x = -Math.PI / 2;
  auswahlRing.position.y = 0.025;
  auswahlRing.visible = false;
  modellGruppe.add(auswahlRing);

  // =========================================================================
  // KÖRPER: Flacher, kompakter fünfeckiger Felspanzer (kein Gesicht!)
  // mit feinen leuchtenden Ritzen und dezentem Handwerker-Gurt/Tuch.
  // =========================================================================
  const koerperGruppe = new THREE.Group();
  const koerperRuheY = 0.5;
  koerperGruppe.position.set(0, koerperRuheY, 0);
  modellGruppe.add(koerperGruppe);

  const koerperMesh = new THREE.Mesh(holeModell(`koerper${(seed >>> 8) % 3}`), steinMat);
  koerperMesh.scale.setScalar(1.2); // großer runder Körper, wirkt freundlicher
  koerperMesh.rotation.y = BEIN_WINKEL[0] - Math.PI / 2; // Schulterblöcke genau über die Beine
  koerperGruppe.add(koerperMesh);

  // =========================================================================
  // 5 KOMPAKTE, KRÄFTIGE STEINBEINE MIT 3-FINGER-FÜSSEN & 2-BONE-IK
  // (freundlich-handwerklich wie kleiner Seestern/Krabbe, nicht spinnen-dünn!)
  // =========================================================================
  const OBER_LAENGE = 0.42;
  const UNTER_LAENGE = 0.56;
  const HUEFT_RADIUS = 0.31;
  const FUSS_RUHE_RADIUS = 0.64;
  const GELENK_HOEHE = 0.09; // Handgelenk über dem Boden

  const beine = [];
  for (let i = 0; i < 5; i++) {
    const winkel = BEIN_WINKEL[i];
    const dirX = Math.sin(winkel);
    const dirZ = Math.cos(winkel);

    const hueftMesh = new THREE.Mesh(holeModell('knie'), steinMat);
    const oberMesh = new THREE.Mesh(holeModell('ober'), steinMat);
    const knieMesh = new THREE.Mesh(holeModell('knie'), steinMat);
    const unterMesh = new THREE.Mesh(holeModell('unter'), steinMat);
    const fussMesh = new THREE.Mesh(holeModell('hand'), steinMat);
    fussMesh.rotation.y = winkel;

    modellGruppe.add(hueftMesh, oberMesh, knieMesh, unterMesh, fussMesh);

    const ruheFussLokal = new THREE.Vector3(dirX * FUSS_RUHE_RADIUS, 0.03, dirZ * FUSS_RUHE_RADIUS);
    beine.push({
      index: i,
      winkel,
      dirX,
      dirZ,
      hueftOffset: new THREE.Vector3(dirX * HUEFT_RADIUS, -0.02, dirZ * HUEFT_RADIUS),
      ruheFussLokal,
      aktuellFussLokal: ruheFussLokal.clone(),
      // Welt-Fußpunkt für rutschfreies Laufen
      fussWelt: new THREE.Vector3(
        ruheFussLokal.x * grundSkala,
        0,
        ruheFussLokal.z * grundSkala
      ),
      imSchritt: false,
      schrittStart: new THREE.Vector3(),
      schrittZiel: new THREE.Vector3(),
      schrittFortschritt: 0,
      hueftMesh,
      oberMesh,
      knieMesh,
      unterMesh,
      fussMesh,
    });
  }

  // Die 25 Teile der Beine zeichnen sich in vier Aufrufen statt in 25. Die einzelnen Teile bleiben unsichtbar
  // im Baum und geben nur ihre Lage vor.
  const glieder = [['knie', ['hueftMesh', 'knieMesh']], ['ober', ['oberMesh']], ['unter', ['unterMesh']], ['hand', ['fussMesh']]].map(([modell, felder]) => {
    const teile = beine.flatMap((b) => felder.map((f) => b[f]));
    for (const t of teile) t.layers.set(NUR_LAGE);
    const mesh = new THREE.InstancedMesh(gliedForm(modell), steinMat, teile.length);
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), 2.4); // fest, sonst gälte die Pose vom ersten Bild
    modellGruppe.add(mesh);
    return { mesh, teile };
  });
  function zeichneGlieder() {
    for (const { mesh, teile } of glieder) {
      teile.forEach((t, i) => {
        t.updateMatrix();
        mesh.setMatrixAt(i, t.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // Temporäre Vektoren für IK (vermeidet Garbage Collection im Render-Loop)
  const tmpHip = new THREE.Vector3();
  const tmpGelenk = new THREE.Vector3();
  const tmpDiff = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpPole = new THREE.Vector3();
  const tmpSide = new THREE.Vector3();
  const tmpBend = new THREE.Vector3();
  const tmpKnee = new THREE.Vector3();
  const tmpMid = new THREE.Vector3();
  const tmpSegDir = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpFootTarget = new THREE.Vector3();
  const tmpIdealWelt = new THREE.Vector3();
  const tmpLokal = new THREE.Vector3();

  function platziereSegment(mesh, von, bis, laenge) {
    tmpMid.addVectors(von, bis).multiplyScalar(0.5);
    mesh.position.copy(tmpMid);
    tmpSegDir.subVectors(bis, von);
    const len = tmpSegDir.length();
    if (len > 0.0001) {
      tmpSegDir.divideScalar(len);
      tmpQuat.setFromUnitVectors(Y_ACHSE, tmpSegDir);
      mesh.quaternion.copy(tmpQuat);
    }
    mesh.scale.set(1, Math.max(0.05, len || laenge), 1);
  }

  // Weiche Übergänge zwischen den Posen im Stand: 1 = sofort
  let weichK = 1;
  function stelleKoerper(x, y, z, rx, rz, atem = 0) {
    const k = koerperGruppe;
    k.position.lerp(tmpMid.set(x, y, z), weichK);
    k.rotation.set(k.rotation.x + (rx - k.rotation.x) * weichK, 0, k.rotation.z + (rz - k.rotation.z) * weichK);
    k.scale.lerp(tmpMid.set(1 - atem * 0.015, 1 + atem * 0.03, 1 - atem * 0.015), weichK);
  }
  // nachVorn: Hand zeigt nach vorn zum Werkstück statt vom Körper weg
  function stelleHand(bein, x, y, z, nachVorn = false) {
    tmpFootTarget.copy(bein.aktuellFussLokal).lerp(tmpMid.set(x, y, z), weichK);
    const r = bein.fussMesh.rotation;
    r.y += ((nachVorn ? 0 : bein.winkel) - r.y) * weichK;
    loeseBeinIK(bein, tmpFootTarget);
  }
  function stelleFuss(bein, weite = 1) {
    stelleHand(bein, bein.ruheFussLokal.x * weite, 0.03, bein.ruheFussLokal.z * weite);
  }

  function loeseBeinIK(bein, fussLokal) {
    tmpHip.copy(bein.hueftOffset);
    tmpHip.applyEuler(koerperGruppe.rotation);
    tmpHip.multiply(koerperGruppe.scale);
    tmpHip.add(koerperGruppe.position);

    bein.hueftMesh.position.copy(tmpHip);

    tmpGelenk.copy(fussLokal);
    tmpGelenk.y += GELENK_HOEHE;
    tmpDiff.subVectors(tmpGelenk, tmpHip);
    let dist = tmpDiff.length();
    const minDist = Math.abs(OBER_LAENGE - UNTER_LAENGE) + 0.03;
    const maxDist = OBER_LAENGE + UNTER_LAENGE - 0.015;

    if (dist < 0.0001) {
      tmpDir.set(bein.dirX, -1, bein.dirZ).normalize();
      dist = minDist;
    } else {
      tmpDir.copy(tmpDiff).divideScalar(dist);
    }
    const clampedDist = clamp(dist, minDist, maxDist);

    const cosAlpha = clamp(
      (OBER_LAENGE * OBER_LAENGE + clampedDist * clampedDist - UNTER_LAENGE * UNTER_LAENGE) /
        (2 * OBER_LAENGE * clampedDist),
      -1,
      1
    );
    const alpha = Math.acos(cosAlpha);

    // Knie knickt kompakt nach oben-außen (freundliche Krabben-/Handwerker-Haltung)
    // Ist die Hand über der Schulter, zeigt der Ellbogen seitlich nach außen statt über den Panzer
    const hoch = clamp((tmpGelenk.y - tmpHip.y + 0.25) / 0.4, 0, 1);
    tmpPole.set(bein.dirX * (0.35 + hoch * 0.6), 1 - hoch * 1.2, bein.dirZ * (0.35 - hoch * 0.95)).normalize();
    tmpSide.crossVectors(tmpDir, tmpPole);
    if (tmpSide.lengthSq() < 0.0001) {
      tmpSide.set(-bein.dirZ, 0, bein.dirX).normalize();
    } else {
      tmpSide.normalize();
    }
    tmpBend.crossVectors(tmpSide, tmpDir).normalize();

    tmpKnee
      .copy(tmpHip)
      .addScaledVector(tmpDir, OBER_LAENGE * Math.cos(alpha))
      .addScaledVector(tmpBend, OBER_LAENGE * Math.sin(alpha));

    bein.knieMesh.position.copy(tmpKnee);
    bein.fussMesh.position.copy(fussLokal);
    bein.aktuellFussLokal.copy(fussLokal);

    platziereSegment(bein.oberMesh, tmpHip, tmpKnee, OBER_LAENGE);
    platziereSegment(bein.unterMesh, tmpKnee, tmpGelenk, UNTER_LAENGE);
  }

  // =========================================================================
  // ARBEITS-REQUISITEN (Hämmern, Tippen, Steine tragen, Zettel, Auftauch-Steine)
  // =========================================================================

  // 1. Hämmern: kleiner Steinhammer + Werkstein + ruhige Funken
  const hammerGruppe = new THREE.Group();
  const hammerStiel = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.024, 0.028, 0.34, 5)),
    dunkelSteinMat
  );
  hammerStiel.position.set(0, 0.14, 0);
  const hammerKopf = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.18, 0.1, 0.1)),
    akzentSteinMat
  );
  hammerKopf.position.set(0, 0.3, 0);
  const hammerBand = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.05, 0.11, 0.11)),
    ritzMat
  );
  hammerBand.position.set(0, 0.3, 0);
  hammerGruppe.add(hammerStiel, hammerKopf, hammerBand);
  hammerGruppe.visible = false;
  modellGruppe.add(hammerGruppe);

  const werkStein = new THREE.Mesh(
    trackGeo(verformeFelsGeometrie(new THREE.DodecahedronGeometry(0.14, 0), 0.02, rand)),
    dunkelSteinMat
  );
  werkStein.position.set(0.08, 0.09, 0.64);
  werkStein.scale.set(1.2, 0.72, 1.0);
  werkStein.visible = false;
  modellGruppe.add(werkStein);

  const funken = [];
  const funkeGeo = trackGeo(new THREE.OctahedronGeometry(0.032, 0));
  for (let f = 0; f < 3; f++) {
    const fm = new THREE.Mesh(funkeGeo, ritzMat);
    fm.visible = false;
    modellGruppe.add(fm);
    funken.push(fm);
  }

  // 2. Tippen: kleine schräge Stein-/Schiffs-Konsole mit feinen Leuchtzeilen
  const tabletGruppe = new THREE.Group();
  const tabletPlatte = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.86, 0.022, 0.34)), kugelGlas);
  tabletPlatte.position.y = 0.3;
  tabletGruppe.add(tabletPlatte);
  for (let z = 0; z < 3; z++) {
    const zeile = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.62 - z * 0.14, 0.008, 0.018)), ritzMat);
    zeile.position.set(-z * 0.07, 0.316, (z - 1) * 0.09);
    tabletGruppe.add(zeile);
  }
  tabletGruppe.position.set(0, 0, 0.64);
  tabletGruppe.visible = false;
  modellGruppe.add(tabletGruppe);

  // 3. Steine / Bauteile tragen: kantiger Kristall-Felsbrocken zwischen den Vorderbeinen
  const trageSteinGruppe = new THREE.Group();
  const trageFels = new THREE.Mesh(
    trackGeo(verformeFelsGeometrie(new THREE.DodecahedronGeometry(0.2, 0), 0.026, rand)),
    akzentSteinMat
  );
  const trageKristall = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.11, 0)),
    ritzMat
  );
  trageKristall.position.set(0.06, 0.12, 0.04);
  trageKristall.scale.set(0.7, 1.35, 0.7);
  trageSteinGruppe.add(trageFels, trageKristall);
  trageSteinGruppe.position.set(0, 0.74, 0.42);
  trageSteinGruppe.visible = false;
  modellGruppe.add(trageSteinGruppe);

  // 4. Pinnwand-Zettel
  const handwerk = erstelleHandwerk(modellGruppe, trackGeo, { stein: akzentSteinMat, dunkel: dunkelSteinMat, glimmen: ritzMat });
  const zettelGruppe = new THREE.Group();
  const zettelBlatt = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.26, 0.3, 0.022)),
    zettelMat
  );
  const zettelPin = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.036, 0)),
    zettelPinMat
  );
  zettelPin.position.set(0, 0.12, 0.02);
  const zettelZeile1 = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.17, 0.018, 0.008)),
    dunkelSteinMat
  );
  zettelZeile1.position.set(0, 0.03, 0.015);
  const zettelZeile2 = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.13, 0.018, 0.008)),
    dunkelSteinMat
  );
  zettelZeile2.position.set(-0.02, -0.04, 0.015);
  zettelGruppe.add(zettelBlatt, zettelPin, zettelZeile1, zettelZeile2);
  zettelGruppe.position.set(0.02, 0.82, 0.48);
  zettelGruppe.visible = false;
  modellGruppe.add(zettelGruppe);

  // 5. Auftauch-Kiesel (beim aus dem Boden krabbeln)
  const auftauchSteine = [];
  const kieselGeo = trackGeo(new THREE.DodecahedronGeometry(0.072, 0));
  for (let p = 0; p < 4; p++) {
    const km = new THREE.Mesh(kieselGeo, p % 2 === 0 ? dunkelSteinMat : hauptSteinMat);
    km.visible = false;
    modellGruppe.add(km);
    auftauchSteine.push({
      mesh: km,
      winkel: (p / 4) * Math.PI * 2 + 0.35,
      dist: 0.45 + (p % 2) * 0.22,
    });
  }

  // Alle klickbaren Meshes mit userData.helferId markieren
  gruppe.traverse((obj) => {
    obj.userData.helferId = id;
  });

  // =========================================================================
  // ZUSTANDS- & ANIMATIONS-VARIABLEN
  // =========================================================================
  let zustand = daten.zustand || 'wartet';
  let arbeitsArt = daten.arbeitsArt || 'tippen';
  let letzteArbeit = null;
  let bereich = null; // Themenraum, in dem das Wesen arbeitet
  let hervorgehoben = false;
  let traegtZettel = false;

  // Pfad-Laufen
  let laufPfad = null;
  let pfadIndex = 0;
  let onPfadFertig = null;
  let laeuftBeladen = false;
  const laufGeschwindigkeit = 2.3;
  let zielBlickY = ruheBlickY;
  gruppe.rotation.y = ruheBlickY;

  // Auftauchen aus dem Boden
  let tauchtAuf = false;
  let auftauchZeit = 0;
  const AUFTAUCH_DAUER = 1.35;

  // Zettel aufhängen
  let haengtZettelAuf = false;
  let aufhaengZeit = 0;
  const AUFHAENG_DAUER = 0.85;
  let onAufhaengFertig = null;

  // Jubel-Timer beim Wechsel auf "fertig"
  let jubelZeit = zustand === 'fertig' ? 3.2 : 0;

  // Aktuelle Körperhöhe für holeKopfPosition
  let aktuelleKopfHoehe = 1.12;

  function setzeFuesseAufRuheWelt() {
    const cosY = Math.cos(gruppe.rotation.y);
    const sinY = Math.sin(gruppe.rotation.y);
    for (const b of beine) {
      const rx = b.ruheFussLokal.x * grundSkala;
      const rz = b.ruheFussLokal.z * grundSkala;
      b.fussWelt.set(
        gruppe.position.x + rx * cosY + rz * sinY,
        gruppe.position.y,
        gruppe.position.z - rx * sinY + rz * cosY
      );
      b.imSchritt = false;
      b.schrittFortschritt = 0;
    }
  }

  function weltNachModellLokal(weltPunkt, ziel) {
    const dx = weltPunkt.x - gruppe.position.x;
    const dy = weltPunkt.y - gruppe.position.y;
    const dz = weltPunkt.z - gruppe.position.z;
    const cosY = Math.cos(-gruppe.rotation.y);
    const sinY = Math.sin(-gruppe.rotation.y);
    const lx = (dx * cosY + dz * sinY) / grundSkala;
    const ly = dy / grundSkala;
    const lz = (-dx * sinY + dz * cosY) / grundSkala;
    ziel.set(lx, ly + 0.03, lz);
    return ziel;
  }

  function versteckeAlleRequisiten() {
    hammerGruppe.visible = false;
    werkStein.visible = false;
    for (const f of funken) f.visible = false;
    tabletGruppe.visible = false;
    trageSteinGruppe.visible = false;
    handwerk.zeige(null);
  }

  // Initiale Pose einmal sauber berechnen
  setzeFuesseAufRuheWelt();
  for (const b of beine) {
    loeseBeinIK(b, b.ruheFussLokal);
  }

  // =========================================================================
  // ÖFFENTLICHE METHODEN (nach SCHNITTSTELLEN.md 6.2)
  // =========================================================================

  function setzePosition(pos) {
    if (!pos) return;
    laufPfad = null;
    onPfadFertig = null;
    gruppe.position.set(pos.x || 0, pos.y || 0, pos.z || 0);
    setzeFuesseAufRuheWelt();
  }

  function starteAuftauchen(zielPos) {
    if (zielPos) {
      setzePosition(zielPos);
    }
    tauchtAuf = true;
    auftauchZeit = 0;
    modellGruppe.position.y = -0.8 * grundSkala;
    for (const k of auftauchSteine) {
      k.mesh.visible = true;
      k.mesh.scale.setScalar(0.01);
    }
  }

  /** Verschwindet hier im Boden und taucht am neuen Platz wieder auf. */
  function wechslePlatz(pos) {
    beendeEinlage();
    if (!abtauchZiel) abtauchZeit = 0;
    abtauchZiel = pos;
  }

  /** Kleine Szene zwischendurch, siehe EINLAGE_DAUER (seite: 1 rechts, -1 links). */
  function spieleEinlage(art, seite = 1) {
    if (!EINLAGE_DAUER[art] || laufPfad || abtauchZiel || tauchtAuf || haengtZettelAuf) return;
    beendeEinlage();
    einlage = { art, seite, zeit: 0 };
  }

  function beendeEinlage() {
    if (!einlage) return;
    einlage = null;
    modellGruppe.rotation.set(0, 0, 0);
    modellGruppe.position.y = 0;
    for (const k of auftauchSteine) k.mesh.visible = false;
  }

  function bewegeEinlage(delta) {
    const { art, seite } = einlage;
    const dauer = EINLAGE_DAUER[art];
    einlage.zeit += delta;
    const z = einlage.zeit;
    if (z >= dauer) {
      beendeEinlage();
      return;
    }
    versteckeAlleRequisiten();
    const an = Math.min(1, z * 4, (dauer - z) * 4); // weich hinein und hinaus
    let huepf = 0;
    if (art === 'jonglieren') {
      const takt = Math.sin(z * 9);
      stelleKoerper(takt * 0.03, koerperRuheY + Math.abs(takt) * 0.02, 0, -0.14 * an, takt * 0.05);
      for (const b of beine) {
        if (b.index < 2) stelleHand(b, b.index ? -0.4 : 0.4, 0.58 + (b.index ? takt : -takt) * 0.05, 0.48, true);
        else stelleFuss(b);
      }
      for (let i = 0; i < 3; i += 1) {
        const q = (z * 0.75 + i / 3) % 1;
        const { mesh } = auftauchSteine[i];
        mesh.visible = true;
        mesh.scale.setScalar(1.7 * an);
        // Hoher Bogen von rechts nach links, flach zurück
        if (q < 0.72) mesh.position.set(0.4 - (q / 0.72) * 0.8, 0.72 + Math.sin((q / 0.72) * Math.PI) * 0.85, 0.52);
        else mesh.position.set(-0.4 + ((q - 0.72) / 0.28) * 0.8, 0.72, 0.56);
        mesh.rotation.set(z * 5 + i, z * 4, 0);
      }
    } else if (art === 'tanzen') {
      const takt = Math.sin(z * 7);
      huepf = Math.abs(takt) * 0.09 * an;
      stelleKoerper(takt * 0.07 * an, koerperRuheY + huepf, 0, 0, takt * 0.16 * an);
      for (const b of beine) {
        const hoch = b.index < 2 && (b.index ? takt < 0 : takt > 0);
        if (hoch) stelleHand(b, b.index ? -0.62 : 0.62, 0.86, 0.36, true);
        else stelleFuss(b);
      }
      // Zum Schluss eine Drehung
      const d = clamp((z - dauer + 1.5) / 1.1, 0, 1);
      modellGruppe.rotation.y = d * d * (3 - 2 * d) * Math.PI * 2;
    } else if (art === 'fangen') {
      huepf = Math.sin(Math.min(1, z / 0.55) * Math.PI) * 0.22;
      stelleKoerper(0, koerperRuheY + huepf * 0.4, 0.03, -0.16 * an, Math.sin(z * 10) * 0.05 * an);
      for (const b of beine) {
        if (b.index < 2) stelleHand(b, b.index ? -0.36 : 0.36, 0.95, 0.42, true);
        else stelleFuss(b);
      }
    } else if (art === 'schreck') {
      // Hüpft vor Schreck hoch, landet weich und schüttelt sich kurz
      const hoch = z < 0.5 ? Math.sin((z / 0.5) * Math.PI) : 0;
      const landung = z >= 0.5 ? Math.exp(-(z - 0.5) * 7) * Math.sin((z - 0.5) * 16) : 0;
      stelleKoerper(z > 0.7 ? Math.sin(z * 40) * 0.02 * an : 0, koerperRuheY - landung * 0.16, 0, -0.22 * hoch, 0);
      for (const b of beine) {
        if (b.index < 2) stelleHand(b, (b.index ? -1 : 1) * 0.55, 0.12 + hoch * 0.85, 0.4, true);
        else stelleFuss(b, 1 - hoch * 0.25);
      }
      modellGruppe.position.y = hoch * 0.36;
    } else if (art === 'strecken') {
      // Ganz lang machen, zittern und wieder zusammensacken
      const hoch = Math.sin(Math.min(1, z / dauer) * Math.PI);
      const zittern = hoch > 0.85 ? Math.sin(z * 34) * 0.012 : 0;
      stelleKoerper(zittern, koerperRuheY + hoch * 0.14, 0, -0.26 * hoch, zittern * 2);
      for (const b of beine) {
        if (b.index < 2) stelleHand(b, (b.index ? -1 : 1) * (0.5 + hoch * 0.16), 0.35 + hoch * 0.75, 0.42, true);
        else stelleFuss(b, 1 + hoch * 0.08);
      }
    } else if (art === 'kratzen') {
      // Kratzt sich ratlos oben am Panzer
      const kratz = Math.sin(z * 16) * 0.05 * an;
      stelleKoerper(0, koerperRuheY - 0.02, 0, 0.05, -0.2 * an);
      for (const b of beine) {
        if (b.index === 0) stelleHand(b, 0.42 + kratz, 0.9, 0.24, true);
        else stelleFuss(b);
      }
    } else if (art === 'gucken') {
      // Hand über den Panzer, erst zur einen, dann zur anderen Seite spähen
      const blick = Math.sin((z / dauer) * Math.PI * 2) * an * (seite || 1);
      modellGruppe.rotation.y = blick * 0.7;
      stelleKoerper(blick * 0.05, koerperRuheY + 0.07 * an, 0.05 * an, -0.22 * an, -blick * 0.08);
      for (const b of beine) {
        if (b.index === 0) stelleHand(b, 0.3, 0.8, 0.56, true);
        else stelleFuss(b);
      }
    } else if (art === 'trommeln') {
      const takt = Math.sin(z * 13);
      stelleKoerper(0, koerperRuheY - 0.05, 0.03, 0.14, takt * 0.06 * an);
      for (const b of beine) {
        if (b.index < 2) stelleHand(b, b.index ? -0.36 : 0.36, 0.05 + Math.max(0, b.index ? takt : -takt) * 0.3 * an, 0.58, true);
        else stelleFuss(b);
      }
    } else if (art === 'niesen') {
      // Ausholen … hatschi! Der Rückstoß schiebt es nach hinten, zwei Krümel fliegen
      const holt = clamp(z / 1.3, 0, 1);
      const stoss = z > 1.3 ? Math.exp(-(z - 1.3) * 4) : 0;
      huepf = stoss * 0.12;
      stelleKoerper(0, koerperRuheY + holt * 0.08 * an - stoss * 0.12, -stoss * 0.14, z < 1.3 ? -holt * 0.34 : stoss * 0.42, 0);
      for (const b of beine) stelleFuss(b, 1 + stoss * 0.12);
      for (let i = 0; i < 2; i += 1) {
        const { mesh } = auftauchSteine[i];
        const flug = z - 1.3;
        mesh.visible = flug > 0 && flug < 0.7;
        mesh.position.set((i ? -1 : 1) * flug * 0.4, 0.55 + flug * 0.9 - flug * flug * 2, 0.45 + flug * 1.3);
        mesh.scale.setScalar(0.8);
      }
    } else if (art === 'graben') {
      // Schaufelt abwechselnd mit beiden Händen, Steinchen fliegen über den Rücken
      const takt = Math.sin(z * 9);
      stelleKoerper(0, koerperRuheY - 0.06 * an, 0.05 * an, 0.24 * an, takt * 0.12 * an);
      for (const b of beine) {
        const hub = Math.max(0, b.index ? takt : -takt);
        if (b.index < 2) stelleHand(b, b.index ? -0.34 : 0.34, 0.1 + hub * 0.5 * an, 0.66 - hub * 0.2, true);
        else stelleFuss(b, 1.04);
      }
      auftauchSteine.forEach(({ mesh }, i) => {
        const q = (z * 1.4 + i / auftauchSteine.length) % 1;
        mesh.visible = true;
        mesh.scale.setScalar(an * (1 - q * 0.6));
        mesh.position.set((i % 2 ? -1 : 1) * (0.3 + q * 0.7), 0.2 + Math.sin(q * Math.PI) * 1.1, 0.6 - q * 0.7);
      });
    } else if (art === 'festhalten') {
      // Es schaukelt: flach machen, breit stehen, mitwippen
      const schwank = Math.sin(z * 2.1);
      stelleKoerper(schwank * 0.09 * an, koerperRuheY - 0.12 * an, 0, 0.04, -schwank * 0.15 * an);
      for (const b of beine) stelleFuss(b, 1 + 0.1 * an);
    } else {
      // Faust an Faust mit dem Nachbarn: ausholen, zweimal antippen
      const stoss = Math.max(0, Math.sin((z - 0.5) * 6)) * (z > 0.5 && z < 1.6 ? 1 : 0);
      stelleKoerper(seite * (0.05 + stoss * 0.1) * an, koerperRuheY, 0, 0, -seite * (0.06 + stoss * 0.1) * an);
      for (const b of beine) {
        if (b.index === (seite > 0 ? 0 : 1)) stelleHand(b, seite * (0.72 + stoss * 0.3), 0.6, 0.3, true);
        else stelleFuss(b);
      }
    }
    modellGruppe.position.y = huepf * grundSkala;
    ritzMat.emissiveIntensity = 0.75;
    aktuelleKopfHoehe = 1.2 + huepf;
  }

  function setzeZustand(neuerZustand, neueArbeitsArt) {
    const voriger = zustand;
    if (neuerZustand) zustand = neuerZustand;
    if (neueArbeitsArt) arbeitsArt = neueArbeitsArt;
    if (zustand === 'fertig' && voriger !== 'fertig') {
      jubelZeit = 3.6;
    }
  }

  function setzeBereich(art) {
    if (art === bereich) return;
    bereich = art;
    trageSteinGruppe.clear();
    trageSteinGruppe.add(...(art ? baueWerkzeug(art, trackGeo) : [trageFels, trageKristall]));
  }

  /** beladen: trägt dabei seinen Gegenstand. */
  function laufePfad(wegpunkte, onAngekommen, beladen = false) {
    beendeEinlage();
    laeuftBeladen = beladen;
    if (!Array.isArray(wegpunkte) || wegpunkte.length === 0) {
      laufPfad = null;
      onPfadFertig = null;
      if (typeof onAngekommen === 'function') onAngekommen();
      return;
    }
    laufPfad = wegpunkte.map((p) => ({
      x: Number(p.x) || 0,
      y: Number(p.y) || 0,
      z: Number(p.z) || 0,
    }));
    pfadIndex = 0;
    while (pfadIndex < laufPfad.length - 1) {
      const p = laufPfad[pfadIndex];
      const dx = p.x - gruppe.position.x;
      const dy = p.y - gruppe.position.y;
      const dz = p.z - gruppe.position.z;
      if (dx * dx + dy * dy + dz * dz < 0.04) {
        pfadIndex++;
      } else {
        break;
      }
    }
    onPfadFertig = typeof onAngekommen === 'function' ? onAngekommen : null;
    setzeFuesseAufRuheWelt();
  }

  function setzeGroesse(faktor) {
    zielSkala = normSkala * faktor;
  }

  function setzeZettel(sichtbar) {
    traegtZettel = Boolean(sichtbar);
    zettelGruppe.visible = traegtZettel;
  }

  function spieleZettelAufhaengen(onFertig) {
    beendeEinlage();
    haengtZettelAuf = true;
    aufhaengZeit = 0;
    onAufhaengFertig = typeof onFertig === 'function' ? onFertig : null;
    traegtZettel = true;
    zettelGruppe.visible = true;
  }

  function setzeHervorgehoben(aktiv) {
    hervorgehoben = Boolean(aktiv);
    auswahlRing.visible = hervorgehoben;
  }

  function holeKopfPosition(zielVektor) {
    const out = zielVektor || new THREE.Vector3();
    gruppe.updateMatrixWorld(false);
    out.set(0, aktuelleKopfHoehe * grundSkala, 0);
    out.applyMatrix4(gruppe.matrixWorld);
    return out;
  }

  // =========================================================================
  // FRAME-UPDATE (max. 30 FPS freundlich, bis 20 Wesen, respektiert reduziert)
  // =========================================================================
  function aktualisiere(dt, zeit, reduziert = false) {
    bewege(dt, zeit, reduziert);
    zeichneGlieder();
  }

  function bewege(dt, zeit, reduziert) {
    const delta = clamp(Number(dt) || 0, 0, 0.1);
    const t = Number(zeit) || 0;
    const phaseOffset = (seed % 100) * 0.17;
    const tp = t + phaseOffset;

    if (hervorgehoben) {
      auswahlMat.opacity = reduziert ? 0.72 : 0.65 + Math.sin(t * 1.8) * 0.1;
    }

    // Ruhiges Ritzen-Glimmen (nie schnelles Blinken)
    let zielGlimmen = 0.45 + (reduziert ? 0 : Math.sin(tp * 1.3) * 0.13);
    if (hervorgehoben) zielGlimmen += 0.32;

    // Neugieriges Eulenküken-Panzerkippen (sehr sanft, ausdrucksstark ohne Gesicht)
    const neugierNeig = reduziert
      ? (hervorgehoben ? 0.14 : 0)
      : Math.sin(tp * 0.85) * Math.pow(Math.max(0, Math.sin(tp * 0.42)), 2) * 0.18 +
        (hervorgehoben ? 0.12 : 0);

    // -----------------------------------------------------------------------
    // 1. AUFTAUCHEN AUS DEM BODEN
    // -----------------------------------------------------------------------
    if (tauchtAuf) {
      versteckeAlleRequisiten();
      const dauer = reduziert ? 0.45 : AUFTAUCH_DAUER;
      auftauchZeit += delta;
      const p = clamp(auftauchZeit / dauer, 0, 1);
      const ease = 1 - Math.pow(1 - p, 3);

      modellGruppe.position.y = (ease - 1) * 0.8 * grundSkala;
      const wackel = reduziert ? 0 : Math.sin(p * Math.PI * 5) * (1 - p) * 0.14;
      koerperGruppe.position.set(0, koerperRuheY - (1 - ease) * 0.14, 0);
      koerperGruppe.rotation.set(wackel * 0.6, 0, wackel);
      koerperGruppe.scale.set(1, 1, 1);

      for (const b of beine) {
        const einzug = 0.45 + 0.55 * ease;
        tmpFootTarget.set(
          b.ruheFussLokal.x * einzug,
          0.03 + (1 - ease) * 0.16,
          b.ruheFussLokal.z * einzug
        );
        loeseBeinIK(b, tmpFootTarget);
      }

      for (const k of auftauchSteine) {
        if (reduziert) {
          k.mesh.visible = false;
        } else {
          const kp = clamp(p * 1.15, 0, 1);
          const radius = 0.22 + kp * k.dist;
          const bogenY = Math.sin(kp * Math.PI) * 0.32;
          k.mesh.position.set(Math.sin(k.winkel) * radius, bogenY + 0.04, Math.cos(k.winkel) * radius);
          const s = kp < 0.8 ? 1 : (1 - kp) / 0.2;
          k.mesh.scale.setScalar(Math.max(0.01, s));
          k.mesh.visible = kp < 1;
        }
      }

      aktuelleKopfHoehe = Math.max(0.42, 1.14 * ease);
      ritzMat.emissiveIntensity = zielGlimmen;

      if (p >= 1) {
        tauchtAuf = false;
        modellGruppe.position.y = 0;
        for (const k of auftauchSteine) k.mesh.visible = false;
        setzeFuesseAufRuheWelt();
      }
      return;
    }

    modellGruppe.position.y = 0;

    // -----------------------------------------------------------------------
    // 2. ZETTEL AN PINNWAND AUFHÄNGEN
    // -----------------------------------------------------------------------
    if (haengtZettelAuf) {
      versteckeAlleRequisiten();
      const dauer = reduziert ? 0.35 : AUFHAENG_DAUER;
      aufhaengZeit += delta;
      const p = clamp(aufhaengZeit / dauer, 0, 1);

      const drehZiel = Math.PI * 0.72;
      gruppe.rotation.y += kuerzesterWinkel(gruppe.rotation.y, drehZiel) * Math.min(1, delta * 9);

      const streck = Math.sin(p * Math.PI);
      koerperGruppe.position.set(0, koerperRuheY + streck * 0.12, streck * 0.08);
      koerperGruppe.rotation.set(-streck * 0.24, 0, 0);
      koerperGruppe.scale.set(1, 1, 1);

      for (const b of beine) {
        if (b.index === 0 || b.index === 1) {
          const seite = b.index === 0 ? 0.22 : -0.22;
          tmpFootTarget.set(seite, 0.52 + streck * 0.38, 0.48 + streck * 0.16);
        } else {
          tmpFootTarget.copy(b.ruheFussLokal);
        }
        loeseBeinIK(b, tmpFootTarget);
      }

      if (p < 0.62) {
        zettelGruppe.visible = true;
        zettelGruppe.position.set(0, 0.76 + streck * 0.34, 0.54 + streck * 0.18);
        zettelGruppe.rotation.set(-0.18, 0, 0);
      } else {
        zettelGruppe.visible = false;
        traegtZettel = false;
      }

      aktuelleKopfHoehe = 1.24;
      ritzMat.emissiveIntensity = zielGlimmen + 0.15;

      if (p >= 1) {
        haengtZettelAuf = false;
        zettelGruppe.visible = false;
        traegtZettel = false;
        const cb = onAufhaengFertig;
        onAufhaengFertig = null;
        if (cb) cb();
      }
      return;
    }

    // -----------------------------------------------------------------------
    // 3. LAUFEN ENTLANG EINES PFADES (5 Beine abwechselnd, kein Rutschen)
    // -----------------------------------------------------------------------
    if (laufPfad && pfadIndex < laufPfad.length) {
      versteckeAlleRequisiten();
      const ziel = laufPfad[pfadIndex];
      const dx = ziel.x - gruppe.position.x;
      const dy = ziel.y - gruppe.position.y;
      const dz = ziel.z - gruppe.position.z;
      const dist = Math.hypot(dx, dy, dz);
      const schrittDist = laufGeschwindigkeit * delta;

      let bewegX = 0;
      let bewegY = 0;
      let bewegZ = 0;
      let angekommenAmEnde = false;

      if (dist <= schrittDist + 0.001) {
        bewegX = dx;
        bewegY = dy;
        bewegZ = dz;
        gruppe.position.set(ziel.x, ziel.y, ziel.z);
        pfadIndex++;
        if (pfadIndex >= laufPfad.length) {
          angekommenAmEnde = true;
        }
      } else {
        const faktor = schrittDist / dist;
        bewegX = dx * faktor;
        bewegY = dy * faktor;
        bewegZ = dz * faktor;
        gruppe.position.x += bewegX;
        gruppe.position.y += bewegY;
        gruppe.position.z += bewegZ;
      }

      if (Math.abs(dx) > 0.02 || Math.abs(dz) > 0.02) {
        const echteRichtung = Math.atan2(dx, dz);
        zielBlickY = dx >= 0 ? Math.min(echteRichtung, 1.05) : Math.max(echteRichtung, -1.05);
      }
      gruppe.rotation.y += kuerzesterWinkel(gruppe.rotation.y, zielBlickY) * Math.min(1, delta * 8);

      // Spürbares Gewicht & ausdrucksstarkes Panzer-Wippen beim Laufen
      const bob = reduziert ? 0 : Math.sin(t * 11) * 0.035;
      const neigung = reduziert ? 0 : Math.cos(t * 5.5) * 0.065;
      koerperGruppe.position.set(0, koerperRuheY + bob, 0);
      koerperGruppe.rotation.set(0.08, 0, neigung);
      koerperGruppe.scale.set(1, 1, 1);

      const cosY = Math.cos(gruppe.rotation.y);
      const sinY = Math.sin(gruppe.rotation.y);
      const vorlauf = 0.15 * grundSkala;
      const horizLen = Math.hypot(bewegX, bewegZ) || 1;
      const dirWX = horizLen > 0.0001 ? bewegX / horizLen : 0;
      const dirWZ = horizLen > 0.0001 ? bewegZ / horizLen : 0;
      const steigung = horizLen > 0.0001 ? clamp(bewegY / horizLen, -0.8, 0.8) : 0;

      const schrittSchwelle = 0.24 * grundSkala;
      const notfallSchwelle = 0.54 * grundSkala;
      const schrittDauer = reduziert ? 0.28 : 0.19;
      const schrittHoehe = (reduziert ? 0.07 : 0.17) * grundSkala;

      let aktiveSchritte = 0;
      for (const b of beine) {
        if (b.imSchritt) {
          b.schrittFortschritt += delta / schrittDauer;
          if (b.schrittFortschritt >= 1) {
            b.imSchritt = false;
            b.schrittFortschritt = 0;
            b.fussWelt.copy(b.schrittZiel);
          } else {
            const p = b.schrittFortschritt;
            const s = p * p * (3 - 2 * p);
            b.fussWelt.lerpVectors(b.schrittStart, b.schrittZiel, s);
            b.fussWelt.y += Math.sin(p * Math.PI) * schrittHoehe;
            aktiveSchritte++;
          }
        }
      }

      for (const b of beine) {
        if (b.imSchritt) continue;

        const rx = b.ruheFussLokal.x * grundSkala;
        const rz = b.ruheFussLokal.z * grundSkala;
        const offsetWX = rx * cosY + rz * sinY + dirWX * vorlauf;
        const offsetWZ = -rx * sinY + rz * cosY + dirWZ * vorlauf;
        const rampenY = clamp((offsetWX * dirWX + offsetWZ * dirWZ) * steigung, -0.25, 0.25);

        tmpIdealWelt.set(
          gruppe.position.x + offsetWX,
          gruppe.position.y + rampenY,
          gruppe.position.z + offsetWZ
        );

        const abstand = b.fussWelt.distanceTo(tmpIdealWelt);
        const nachbarInLuft = NACHBAR_BEINE[b.index].some((ni) => beine[ni].imSchritt);

        if (abstand > notfallSchwelle || (abstand > schrittSchwelle && aktiveSchritte < 2 && !nachbarInLuft)) {
          b.imSchritt = true;
          b.schrittFortschritt = 0;
          b.schrittStart.copy(b.fussWelt);
          b.schrittZiel.copy(tmpIdealWelt);
          aktiveSchritte++;
        }
      }

      for (const b of beine) {
        weltNachModellLokal(b.fussWelt, tmpLokal);
        // In der Kugel zieht es die Hände ein, damit nichts durchs Glas ragt
        tmpFootTarget.copy(b.ruheFussLokal).multiplyScalar(0.84).add(tmpDiff.set(0, 0.03 + Math.max(0, tmpLokal.y) * 0.5, 0));
        tmpLokal.lerp(tmpFootTarget, Math.min(1, kugelGrad * 1.6) * 0.85);
        loeseBeinIK(b, tmpLokal);
      }

      if (traegtZettel) {
        zettelGruppe.visible = true;
        zettelGruppe.position.set(0, 0.86 + bob * 1.2, 0.36);
        zettelGruppe.rotation.set(-0.2, 0, neigung * 1.4);
      }

      if (laeuftBeladen) {
        trageSteinGruppe.visible = true;
        trageSteinGruppe.position.set(0, 0.98 + bob * 1.4, 0.3);
        trageSteinGruppe.rotation.set(0.1, 0, neigung * 2);
      }

      aktuelleKopfHoehe = traegtZettel ? 1.28 : 1.15;
      ritzMat.emissiveIntensity = zielGlimmen;

      if (angekommenAmEnde) {
        laufPfad = null;
        setzeFuesseAufRuheWelt();
        const cb = onPfadFertig;
        onPfadFertig = null;
        if (cb) cb();
      }
      return;
    }

    // -----------------------------------------------------------------------
    // 4. STAND-ZUSTÄNDE: arbeitet / wartet / fertig / gestoppt
    // -----------------------------------------------------------------------
    weichK = reduziert ? 1 : 1 - Math.exp(-delta * 9);
    gruppe.rotation.y += kuerzesterWinkel(gruppe.rotation.y, ruheBlickY) * Math.min(1, delta * 5);

    if (traegtZettel) {
      zettelGruppe.visible = true;
      zettelGruppe.position.set(0, 0.86, 0.38);
      zettelGruppe.rotation.set(-0.18, 0, 0);
    } else {
      zettelGruppe.visible = false;
    }

    if (einlage) {
      bewegeEinlage(delta);
      return;
    }

    if (zustand === 'wartet' || zustand === 'gestoppt') {
      // SCHLAFEN / WARTEN: eng zusammengerollt, ruhiges Atmen
      versteckeAlleRequisiten();
      const istGestoppt = zustand === 'gestoppt';
      const atem = reduziert || istGestoppt ? 0 : Math.sin(tp * 1.3);

      // Hockt gemütlich: Körper tief, Hände breit genug, dass sie sich nie berühren
      const wiege = reduziert || istGestoppt ? 0 : Math.sin(tp * 0.45);
      stelleKoerper(wiege * 0.015, (istGestoppt ? 0.36 : 0.4) + atem * 0.014, 0, 0.05, wiege * 0.035, atem);
      for (const b of beine) stelleFuss(b, 0.84);

      if (istGestoppt) {
        ritzMat.emissiveIntensity = hervorgehoben ? 0.45 : 0.16;
      } else {
        ritzMat.emissiveIntensity = (hervorgehoben ? 0.65 : 0.36) + atem * 0.08;
      }
      aktuelleKopfHoehe = 1.02;
      return;
    }

    if (zustand === 'fertig') {
      // JUBELN: fröhliches Wippen/Hüpfen & zwei Beine hochstrecken
      versteckeAlleRequisiten();
      if (jubelZeit > 0) {
        jubelZeit = Math.max(0, jubelZeit - delta);
      }
      const aktivJubel = jubelZeit > 0;
      const huepf = aktivJubel && !reduziert ? (0.5 - Math.cos(tp * 7) * 0.5) * 0.13 : 0;
      const wiege = reduziert ? 0 : Math.sin(tp * 0.9);
      // Nach dem Jubeln steht es ruhig da und winkt nur ab und zu
      const winkPause = reduziert ? 0 : Math.pow(Math.max(0, Math.sin(tp * 0.38)), 12);
      const winken = Math.sin(tp * 8) * 0.09;

      stelleKoerper(wiege * 0.03, koerperRuheY + huepf + wiege * 0.012, 0, -0.06, wiege * 0.04 + neugierNeig * 0.4);
      for (const b of beine) {
        if (b.index < 2 && (aktivJubel || (b.index === 0 && winkPause > 0.3))) {
          const seite = b.index ? -1 : 1;
          stelleHand(b, seite * (0.56 + winken), 0.74 + huepf, 0.44, true);
        } else {
          stelleFuss(b);
        }
      }

      ritzMat.emissiveIntensity = zielGlimmen + (aktivJubel ? 0.32 : 0.18);
      aktuelleKopfHoehe = 1.2 + huepf * 0.6;
      return;
    }

    // ARBEITEN (zustand === 'arbeitet'): alle paar Sekunden etwas anderes, passend zum Raum (handwerk.mjs)
    const ta = tp + (seed % 47); // versetzt, damit Nachbarn nicht im Gleichtakt arbeiten
    const jetzt = welcheArbeit(arbeitsArt, bereich, ta);
    if (jetzt !== letzteArbeit) versteckeAlleRequisiten();
    letzteArbeit = jetzt;
    const koerper = (dy, rx, rz) => stelleKoerper(0, koerperRuheY + dy, 0.03, rx, rz + neugierNeig * 0.3);
    if (handwerk.arbeite(jetzt, reduziert ? 1 : ta, koerper, (i, x, y, z) => stelleHand(beine[i], x, y, z, true))) {
      for (const b of beine) if (b.index > 1) stelleFuss(b);
      ritzMat.emissiveIntensity = zielGlimmen + 0.1;
      aktuelleKopfHoehe = 1.16;
      return;
    }
    if (jetzt === 'haemmern') {
      tabletGruppe.visible = false;
      trageSteinGruppe.visible = false;
      hammerGruppe.visible = true;
      werkStein.visible = true;

      const zyklus = reduziert ? 0.25 : (tp * 1.9) % 1;
      let schlagWinkel;
      if (zyklus < 0.55) {
        schlagWinkel = (zyklus / 0.55) * 1.0;
      } else if (zyklus < 0.75) {
        schlagWinkel = 1.0 - ((zyklus - 0.55) / 0.2) * 1.0;
      } else {
        schlagWinkel = Math.sin(((zyklus - 0.75) / 0.25) * Math.PI) * 0.16;
      }

      stelleKoerper(0, koerperRuheY - 0.02 + schlagWinkel * 0.05, 0.04, 0.18 - schlagWinkel * 0.14, neugierNeig * 0.4 - schlagWinkel * 0.06);
      for (const b of beine) {
        if (b.index === 0) stelleHand(b, 0.32, 0.24 + schlagWinkel * 0.4, 0.56 - schlagWinkel * 0.12, true);
        else if (b.index === 1) stelleHand(b, -0.26, 0.16, 0.6, true);
        else stelleFuss(b);
      }

      hammerGruppe.position.copy(beine[0].aktuellFussLokal);
      hammerGruppe.rotation.set(0.35 + (1 - schlagWinkel) * 1.15, 0, -0.22);

      const trefferPhase = (zyklus - 0.72 + 1) % 1;
      for (let f = 0; f < funken.length; f++) {
        const fm = funken[f];
        if (!reduziert && trefferPhase < 0.22) {
          const fp = trefferPhase / 0.22;
          const a = f * 2.1 + 0.4;
          fm.visible = true;
          fm.position.set(
            0.08 + Math.cos(a) * fp * 0.22,
            0.16 + Math.sin(fp * Math.PI) * 0.22,
            0.64 + Math.sin(a) * fp * 0.16
          );
          fm.scale.setScalar(Math.max(0.01, 1 - fp));
        } else {
          fm.visible = false;
        }
      }

      ritzMat.emissiveIntensity = zielGlimmen + 0.1;
      aktuelleKopfHoehe = 1.16;
      return;
    }

    if (jetzt === 'tragen') {
      hammerGruppe.visible = false;
      werkStein.visible = false;
      for (const f of funken) f.visible = false;
      tabletGruppe.visible = false;
      trageSteinGruppe.visible = true;

      const wiegen = reduziert ? 0 : Math.sin(tp * 2.4);
      const schrittHeb = reduziert ? 0 : Math.abs(Math.sin(tp * 2.4)) * 0.05;

      stelleKoerper(wiegen * 0.06, koerperRuheY - 0.03 + schrittHeb, 0, -0.08, neugierNeig * 0.35 - wiegen * 0.09);

      trageSteinGruppe.position.set(wiegen * 0.07, 0.74 + schrittHeb * 1.4, 0.42);
      if (bereich) trageSteinGruppe.rotation.set(0.1, reduziert ? 0 : Math.sin(tp * 0.9) * 0.45, -wiegen * (bereich === 'labor' ? 0.4 : 0.16)); // Kolben wird geschwenkt
      else trageSteinGruppe.rotation.set(0.2, tp * (reduziert ? 0 : 0.25), -wiegen * 0.12);

      for (const b of beine) {
        if (b.index < 2) stelleHand(b, (b.index ? -0.32 : 0.32) + wiegen * 0.06, 0.6 + schrittHeb, 0.46, true);
        else stelleFuss(b);
      }

      ritzMat.emissiveIntensity = zielGlimmen + 0.08;
      aktuelleKopfHoehe = 1.26;
      return;
    }

    // Standard-Arbeit: 'tippen'
    hammerGruppe.visible = false;
    werkStein.visible = false;
    for (const f of funken) f.visible = false;
    trageSteinGruppe.visible = false;
    tabletGruppe.visible = true;

    const tippRechts = reduziert ? 0.04 : Math.max(0, Math.sin(tp * 7.5)) * 0.1;
    const tippLinks = reduziert ? 0.04 : Math.max(0, Math.sin(tp * 7.5 + Math.PI)) * 0.1;
    const nick = reduziert ? 0 : Math.sin(tp * 3.75) * 0.03;
    const wippe = reduziert ? 0 : Math.sin(tp * 1.9) * 0.07;

    stelleKoerper(0, koerperRuheY - 0.02 + nick, 0.03, 0.16 + nick * 0.8, neugierNeig * 0.5 + wippe);
    for (const b of beine) {
      if (b.index < 2) stelleHand(b, b.index ? -0.27 : 0.27, 0.33 + (b.index ? tippLinks : tippRechts), 0.62, true);
      else stelleFuss(b);
    }

    ritzMat.emissiveIntensity = zielGlimmen + 0.1;
    aktuelleKopfHoehe = 1.15;
  }

  function aktualisiereMitKugel(dt, zeit, reduziert = false) {
    const { x, y, z } = gruppe.position;
    grundSkala += (zielSkala - grundSkala) * (reduziert ? 1 : 1 - Math.exp(-dt * 4));
    aktualisiere(dt, zeit, reduziert);
    if (daten.immerKugel) {
      const [dx, dz] = [gruppe.position.x - x, gruppe.position.z - z];
      if (Math.abs(dx) + Math.abs(dz) > 0.0001) {
        gangWeg += Math.hypot(dx, dz);
        gangBlick = Math.atan2(dx, dz);
      }
      laufeInKugel(dt);
    }
    bewegeZeichen(zeit + (seed % 100) * 0.17, reduziert);
    const unterwegs = daten.immerKugel || (daten.inKugel && laufPfad && pfadIndex < laufPfad.length) ? 1 : 0;
    kugelGrad = reduziert ? unterwegs : kugelGrad + (unterwegs - kugelGrad) * (1 - Math.exp(-dt * 6));
    kugelHalter.visible = kugelGrad > 0.03;
    modellGruppe.scale.setScalar(grundSkala * (1 - (1 - (daten.immerKugel ? 1.1 : KUGEL_WESEN) / grundSkala) * Math.max(0, kugelGrad)));
    if (abtauchZiel) {
      abtauchZeit += dt;
      modellGruppe.scale.multiplyScalar(Math.max(0.01, 1 - abtauchZeit / 0.45));
      if (reduziert || abtauchZeit >= 0.45) {
        const ziel = abtauchZiel;
        abtauchZiel = null;
        starteAuftauchen(ziel);
      }
    }
    if (!kugelHalter.visible) return;
    // Das Wesen zieht die Beine ein und schwebt leicht in der Kugelmitte
    modellGruppe.position.y += ((daten.immerKugel ? 0.36 : 0.52) + (reduziert ? 0 : Math.sin(zeit * 2.2) * 0.04)) * kugelGrad;
    kugelHalter.scale.setScalar(Math.min(1, kugelGrad * 1.6));
    kugelHalter.rotation.y = -gruppe.rotation.y;
    const p = gruppe.position;
    kugel.rotateOnWorldAxis(ACHSE_Z, (x - p.x + (y - p.y) * 0.4) / KUGEL_RADIUS);
    kugel.rotateOnWorldAxis(ACHSE_X, (p.z - z) / KUGEL_RADIUS);
  }

  // Laufrad: Rollt die Kugel, laufen die Beine passend zum Weg darin mit
  let gang = 0; // 0 steht, 1 läuft
  let gangPhase = 0;
  let gangBlick = 0;
  let gangWeg = 0;
  const arm = { staerke: 0, winkel: 0, seite: 1 };

  function laufeInKugel(dt) {
    const weg = gangWeg / grundSkala;
    gangWeg = 0;
    gang += (clamp(weg / Math.max(dt, 0.001) / 0.6, 0, 1) - gang) * (1 - Math.exp(-dt * 9));
    gangPhase += weg * 1.25;
    if (gang < 0.01 && arm.staerke < 0.01) return;
    const k = koerperGruppe;
    gruppe.rotation.y += kuerzesterWinkel(gruppe.rotation.y, gangBlick) * gang;
    gruppe.rotation.y *= 1 - arm.staerke;
    k.position.y += (koerperRuheY + Math.abs(Math.sin(gangPhase * Math.PI * 2)) * 0.04 - k.position.y) * gang;
    k.rotation.x += (0.16 - k.rotation.x) * gang;
    k.rotation.z += (Math.sin(gangPhase * Math.PI * 2) * 0.08 - k.rotation.z) * gang;
    k.rotation.z += (arm.seite * (arm.winkel - 0.9) * 0.17 - k.rotation.z) * arm.staerke;
    for (const b of beine) {
      const u = (gangPhase + LAUF_TAKT[b.index]) % 1;
      const luft = Math.max(0, (u - 0.6) / 0.4);
      const vor = u < 0.6 ? 0.24 - (u / 0.6) * 0.48 : -0.24 + luft * luft * (3 - 2 * luft) * 0.48;
      tmpFootTarget.set(b.ruheFussLokal.x * 0.9, 0.03 + Math.sin(luft * Math.PI) * 0.22 + vor * vor * 0.6, b.ruheFussLokal.z * 0.9 + vor);
      tmpLokal.copy(b.aktuellFussLokal).lerp(tmpFootTarget, gang);
      if (b.index === (arm.seite > 0 ? 0 : 1)) {
        tmpFootTarget.set(arm.seite * (0.25 + Math.cos(arm.winkel) * 0.8), 0.62 + Math.sin(arm.winkel) * 0.8, 0.35);
        tmpLokal.lerp(tmpFootTarget, arm.staerke);
      }
      loeseBeinIK(b, tmpFootTarget.copy(tmpLokal));
    }
  }

  /** Hebt den Arm auf der Seite (1 rechts, -1 links). winkel: 0 nach vorn, PI/2 nach oben, darüber nach hinten. */
  function hebeArm(staerke, winkel, seite) {
    Object.assign(arm, { staerke, winkel, seite });
  }
  function holeHand(ziel) {
    return beine[arm.seite > 0 ? 0 : 1].fussMesh.getWorldPosition(ziel);
  }

  /** Dreht die Kugel, wenn jemand von außen das Wesen bewegt. */
  function rolle(dx, dz) {
    const weit = Math.hypot(dx, dz);
    gangWeg += weit;
    if (weit > 0.0001) gangBlick = Math.atan2(dx, dz);
    kugel.rotateOnWorldAxis(ACHSE_Z, -dx / KUGEL_RADIUS);
    kugel.rotateOnWorldAxis(ACHSE_X, dz / KUGEL_RADIUS);
  }

  function entsorge() {
    for (const { mesh } of glieder) mesh.dispose();
    laufPfad = null;
    onPfadFertig = null;
    onAufhaengFertig = null;
    for (const g of geometrien) {
      g.dispose();
    }
    for (const m of materialien) {
      m.dispose();
    }
    geometrien.length = 0;
    materialien.length = 0;
  }

  return {
    id,
    gruppe,
    setzePosition,
    starteAuftauchen,
    wechslePlatz,
    spieleEinlage,
    setzeZustand,
    setzeBereich,
    laufePfad,
    rolle,
    hebeArm,
    holeHand,
    setzeGroesse,
    setzeZettel,
    spieleZettelAufhaengen,
    setzeHervorgehoben,
    holeKopfPosition,
    aktualisiere: aktualisiereMitKugel,
    entsorge,
  };
}
