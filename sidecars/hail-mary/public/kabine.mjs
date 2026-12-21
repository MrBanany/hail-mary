import * as THREE from './vendor/three.module.min.js';
import { beginneSchirm } from './einrichtung.mjs';
import { erstelleAstronaut } from './astronaut.mjs';
import { KUGEL_RADIUS } from './masse.mjs';
import { erstelleWesen } from './wesen.mjs';

// Maße im Hauptschiff-Modell: Das Wohnmodul liegt entlang x, y ist oben, +z zeigt zur Kamera.
const MITTE_X = 5.675;
const HALB = 1.84;
const RADIUS = 1.66;
const WESEN_MASS = 0.34;
const ROHR_Z = 0.55;
const ROHR_R = 0.43;
const OBEN = 0.99;
const BODEN = -1.13;
const LINKS = MITTE_X - 1.38;
const RECHTS = MITTE_X + 1.38;
const PLATZ_WECHSEL_S = 9;
const ARBEITEN = ['tippen', 'haemmern', 'tragen'];
const PLAETZE = [0, -1.06, 1.06, -0.53, 0.53].map((x) => MITTE_X + x); // in der Röhre, Mitte zuerst
const WERKBANK_X = MITTE_X - 1.05;
const FERNROHR_X = MITTE_X + 1.1;
const ROLLER_Z = 0.5;

const imRohr = (x, y) => ({ x: x / WESEN_MASS, y: y / WESEN_MASS - KUGEL_RADIUS * 0.96, z: 0 });
const amBoden = (x) => ({ x: x / WESEN_MASS, y: BODEN / WESEN_MASS, z: 0 });

/**
 * Kommandozentrale im Hauptschiff. Kommt die Kamera nah heran, schiebt sich die Außenwand auf.
 * Ein kleiner Astronaut (die Hauptsitzung) werkelt am Pult. Die Wesen brauchen ihre eigene Luft:
 * Subagenten sitzen in der Glasröhre unter der Decke, eines rollt in seiner Kugel über den Boden.
 */
export function erstelleKabine(hauptschiff) {
  // --- Außenwand aufschieben: Das Schiffsmodell bleibt unverändert, der Ausschnitt wird nur nicht gezeichnet ---
  const auf = { value: 0 };
  const gepatcht = new Set();
  hauptschiff.traverse((o) => {
    if (!o.isMesh || gepatcht.has(o.material)) return;
    gepatcht.add(o.material);
    o.material.onBeforeCompile = (shader) => {
      shader.uniforms.auf = auf;
      shader.vertexShader = `varying vec3 vModell;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvModell = position;');
      shader.fragmentShader = `varying vec3 vModell;\nuniform float auf;\n${shader.fragmentShader}`.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        if (abs(vModell.x - ${MITTE_X.toFixed(3)}) < ${HALB.toFixed(3)} * auf
          && (length(vModell.yz) < ${RADIUS.toFixed(2)} || (vModell.z > 0.0 && abs(vModell.y) < 1.46))) discard;`
      );
    };
    o.material.needsUpdate = true;
  });

  const innen = new THREE.Group();
  innen.name = 'kabine';
  innen.visible = false;
  hauptschiff.add(innen);

  const matt = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.22, roughness: 0.75, flatShading: true, ...extra });
  const mat = {
    polster: matt(0xcfc4b0, { side: THREE.BackSide }),
    wand: matt(0xb9ae9b),
    metall: matt(0x5d646c, { roughness: 0.4, metalness: 0.4 }),
    dunkel: matt(0x2b3037),
    orange: matt(0xd9803a),
    licht: new THREE.MeshBasicMaterial({ color: 0xffdfae }),
    naht: new THREE.LineBasicMaterial({ color: 0x8c806c }),
    glas: new THREE.MeshStandardMaterial({ color: 0xffeccf, emissive: 0x3a2a18, roughness: 0.05, metalness: 0.15, flatShading: true, transparent: true, opacity: 0.24, depthWrite: false }),
    kante: new THREE.LineBasicMaterial({ color: 0xffe6bf, transparent: true, opacity: 0.8 }),
  };
  function setze(geo, material, x, y, z, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    innen.add(m);
    return m;
  }
  function mitKanten(mesh, material) {
    const l = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 1), material);
    l.position.copy(mesh.position);
    l.rotation.copy(mesh.rotation);
    innen.add(l);
  }

  // Raum: gepolsterte Rundwand, zwei Schotts mit orangen Luken, Boden, Lichtleiste
  mitKanten(setze(new THREE.CylinderGeometry(RADIUS, RADIUS, HALB * 2, 10, 4, true, Math.PI * 0.42, Math.PI * 1.16), mat.polster, MITTE_X, 0, 0, 0, 0, Math.PI / 2), mat.naht);
  for (const s of [-1, 1]) {
    setze(new THREE.CircleGeometry(RADIUS + 0.06, 14), mat.wand, MITTE_X + s * HALB, 0, 0, 0, -s * Math.PI / 2);
    setze(new THREE.TorusGeometry(0.62, 0.07, 6, 16), mat.orange, MITTE_X + s * (HALB - 0.03), 0, -0.35, 0, Math.PI / 2);
    setze(new THREE.CircleGeometry(0.58, 16), mat.dunkel, MITTE_X + s * (HALB - 0.02), 0, -0.35, 0, -s * Math.PI / 2);
    // Rahmen des Ausschnitts
    setze(new THREE.BoxGeometry(HALB * 2 + 0.1, 0.07, 0.12), mat.orange, MITTE_X, s * 1.47, 0.9);
  }
  setze(new THREE.BoxGeometry(HALB * 2, 0.06, 2.3), mat.metall, MITTE_X, -1.16, -0.1);
  setze(new THREE.BoxGeometry(2.4, 0.04, 0.1), mat.licht, MITTE_X, 1.44, -0.5);

  // Pult mit drei Bildschirmen, davor der leere Pilotensitz
  setze(new THREE.BoxGeometry(2.5, 0.07, 0.5), mat.metall, MITTE_X, -0.36, -0.95, 0.25);
  setze(new THREE.BoxGeometry(2.3, 0.75, 0.12), mat.dunkel, MITTE_X, -0.76, -1.02);
  const texturen = [];
  /** Baut einen Bildschirm und gibt eine Funktion zurück, die ihn neu zeichnet. */
  function schirm(titel, zeichne, x, y, z, b, h, ry) {
    const px = Math.round((512 * b) / h);
    const male = () => {
      const c = beginneSchirm(px, 512, titel, ['#16242a', '#0e1518']);
      if (c) zeichne(c.ctx, px);
      return c?.canvas;
    };
    const bild = male();
    if (!bild) return () => {};
    const textur = new THREE.CanvasTexture(bild);
    textur.colorSpace = THREE.SRGBColorSpace;
    texturen.push(textur);
    setze(new THREE.BoxGeometry(b + 0.05, h + 0.05, 0.04), mat.dunkel, x, y, z, 0, ry);
    setze(new THREE.PlaneGeometry(b, h), new THREE.MeshBasicMaterial({ map: textur }), x + Math.sin(ry) * 0.025, y, z + Math.cos(ry) * 0.025, 0, ry);
    return () => {
      textur.image = male();
      textur.needsUpdate = true;
    };
  }

  // Mitte: wer von den Subagenten gerade woran arbeitet, sonst die Flugkarte
  let liste = [];
  let bildZeit = 0;
  const maleMitte = schirm('Hauptsitzung', (ctx, px) => {
    const passe = (text, breite) => {
      let t = text;
      while (t && ctx.measureText(t).width > breite) t = t.slice(0, -1);
      return t === text ? t : `${t.trimEnd()}…`;
    };
    liste.slice(0, 4).forEach((a, i) => {
      const y = 158 + i * 92;
      ctx.fillStyle = a.zustand === 'arbeitet' ? '#e2ac6c' : '#7cc4b6';
      ctx.beginPath();
      ctx.arc(58, y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#efe6d8';
      ctx.font = '600 38px "Segoe UI", sans-serif';
      ctx.fillText(passe(a.name, px - 130), 92, y - 6);
      ctx.fillStyle = '#9fb3b0';
      ctx.font = '400 30px "Segoe UI", sans-serif';
      ctx.fillText(passe(a.zustand === 'arbeitet' ? a.aktivitaet || 'arbeitet' : '✓ fertig', px - 130), 92, y + 32);
    });
    if (liste.length) return;
    ctx.strokeStyle = '#7cc4b6';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(px * 0.5, 760, 520, Math.PI * 1.16, Math.PI * 1.84);
    ctx.stroke();
    ctx.fillStyle = '#e2ac6c';
    for (let i = 0; i < 26; i += 1) ctx.fillRect(50 + ((i * 197) % (px - 100)), 140 + ((i * 83) % 320), 7, 7);
    ctx.beginPath();
    ctx.arc(px * 0.62, 252, 20, 0, Math.PI * 2);
    ctx.fill();
  }, MITTE_X, 0.24, -1.2, 1.1, 0.6, 0);
  const balken = (ctx, px) => {
    for (let i = 0; i < 6; i += 1) {
      ctx.fillStyle = i % 2 ? '#e2ac6c' : '#7cc4b6';
      ctx.fillRect(40, 150 + i * 56, (px - 80) * (0.55 + Math.sin(bildZeit * 1.3 + i * 2.1) * 0.4), 24);
    }
  };
  const maleSeiten = [
    schirm('Luft', balken, MITTE_X - 0.9, 0.22, -1.04, 0.56, 0.52, 0.5),
    schirm('Funk', balken, MITTE_X + 0.9, 0.22, -1.04, 0.56, 0.52, -0.5),
  ];

  // Drehhocker, Werkbank mit Gerät und das Fernrohr, das zum Fadenschiff zeigt
  setze(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 10), mat.orange, MITTE_X + 0.55, -0.86, -0.4);
  setze(new THREE.CylinderGeometry(0.04, 0.12, 0.26, 6), mat.metall, MITTE_X + 0.55, -1.0, -0.4);
  setze(new THREE.BoxGeometry(0.62, 0.06, 0.4), mat.metall, WERKBANK_X - 0.36, -0.66, -0.5);
  for (const d of [-0.26, 0.26]) setze(new THREE.BoxGeometry(0.05, 0.46, 0.34), mat.dunkel, WERKBANK_X - 0.36 + d, -0.9, -0.5);
  setze(new THREE.BoxGeometry(0.3, 0.2, 0.22), mat.orange, WERKBANK_X - 0.42, -0.53, -0.5);
  const zahnrad = setze(new THREE.TorusGeometry(0.07, 0.028, 4, 8), mat.licht, WERKBANK_X - 0.42, -0.5, -0.37);
  for (let i = 0; i < 3; i += 1) setze(new THREE.CylinderGeometry(0.014, 0.018, 0.62, 5), mat.metall, FERNROHR_X + 0.32 + Math.sin(i * 2.1) * 0.12, -0.86, -0.05 + Math.cos(i * 2.1) * 0.12, Math.cos(i * 2.1) * -0.3, 0, Math.sin(i * 2.1) * 0.3);
  setze(new THREE.CylinderGeometry(0.1, 0.055, 0.56, 10), mat.dunkel, FERNROHR_X + 0.36, -0.46, -0.05, 0, 0, -0.75);
  setze(new THREE.CylinderGeometry(0.108, 0.108, 0.05, 10), mat.orange, FERNROHR_X + 0.54, -0.27, -0.05, 0, 0, -0.75);

  // Fensterband über den Bildschirmen: draußen das goldene Fadenschiff
  const fenster = setze(new THREE.PlaneGeometry(1.7, 0.42), new THREE.MeshBasicMaterial({ color: 0x0c1020 }), MITTE_X, 0.8, -1.34, 0.35);
  for (let i = 0; i < 14; i += 1) setze(new THREE.BoxGeometry(0.75 - Math.abs(i - 6.5) * 0.09, 0.007, 0.004), i % 3 ? mat.orange : mat.licht, MITTE_X + 0.1 + ((i * 7) % 5) * 0.04, 0.72 + i * 0.012, -1.315 + (i - 6.5) * 0.0042);
  mitKanten(fenster, mat.naht);

  // --- Luftröhre: ein geschlossener Ring, in dem die Wesen kreisen ---
  function rohr(x0, y0, x1, y1) {
    const senkrecht = x0 === x1;
    const l = Math.abs(senkrecht ? y1 - y0 : x1 - x0) - 0.74;
    mitKanten(setze(new THREE.CylinderGeometry(ROHR_R, ROHR_R, l, 8, 1, true), mat.glas, (x0 + x1) / 2, (y0 + y1) / 2, ROHR_Z, 0, 0, senkrecht ? 0 : Math.PI / 2), mat.kante);
    for (const s of [-1, 1]) {
      setze(new THREE.TorusGeometry(ROHR_R, 0.03, 4, 8), mat.orange, (x0 + x1) / 2 + (senkrecht ? 0 : (s * l) / 2), (y0 + y1) / 2 + (senkrecht ? (s * l) / 2 : 0), ROHR_Z, senkrecht ? Math.PI / 2 : 0, senkrecht ? 0 : Math.PI / 2);
    }
  }
  rohr(LINKS - 0.28, OBEN, RECHTS + 0.28, OBEN);

  const bewohner = new THREE.Group();
  bewohner.scale.setScalar(WESEN_MASS);
  bewohner.position.z = ROHR_Z;
  innen.add(bewohner);

  // --- Bewohner: der Astronaut ist die Hauptsitzung, in der Röhre sitzen ihre Subagenten ---
  const crew = new Map(); // id -> { wesen, daten, platz }
  let nah = false;
  let runde = 0;
  let zeitJetzt = 0;
  let naechsterWechsel = PLATZ_WECHSEL_S;
  const astronaut = erstelleAstronaut();
  astronaut.gruppe.position.set(MITTE_X, BODEN, -0.28);
  innen.add(astronaut.gruppe);

  // Rocky: immer in seiner Kugel, mit einem sanften Schein drumherum
  const roller = erstelleWesen({ id: '__roller__', name: 'Rocky', zustand: 'fertig', immerKugel: true });
  const rocky = { name: 'Rocky', zustand: 'fertig', text: 'schaut sich um' };
  roller.setzeGroesse(0.95);
  roller.setzePosition(amBoden(MITTE_X + 0.4));
  const rollerPlatz = new THREE.Group();
  rollerPlatz.scale.setScalar(WESEN_MASS);
  rollerPlatz.position.z = ROLLER_Z;
  rollerPlatz.add(roller.gruppe);
  innen.add(rollerPlatz);
  const schein = new THREE.Sprite(new THREE.SpriteMaterial({ map: scheinBild(), color: 0xffc98a, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
  schein.scale.setScalar(KUGEL_RADIUS * WESEN_MASS * 3.6);
  innen.add(schein);
  let rollt = false;
  let rollerWeiter = 3;
  let halt = 0;
  const HALTE = [FERNROHR_X, MITTE_X - 0.35, MITTE_X - 1.2, MITTE_X + 0.3];

  function bewegeRoller(dt, zeit, reduziert) {
    if (!rollt && !reduziert && zeit > rollerWeiter) {
      const x = HALTE[halt];
      halt = (halt + 1) % HALTE.length;
      rollt = true;
      rocky.text = 'rollt herum';
      roller.laufePfad([amBoden(x)], () => {
        rollt = false;
        rocky.text = x === FERNROHR_X ? 'schaut durchs Fernrohr' : 'schaut dem Astronauten zu';
        rollerWeiter = zeitJetzt + (x === FERNROHR_X ? 7 : 3.5);
        // Am Fernrohr schaut er zu den anderen hinüber, sonst winkt ihm der Astronaut zu
        if (x === FERNROHR_X) roller.spieleEinlage('gucken');
        else astronaut.gruesse(zeitJetzt);
      });
    }
    roller.aktualisiere(dt, zeit, reduziert);
    const p = roller.gruppe.position;
    schein.position.set(p.x * WESEN_MASS, BODEN + KUGEL_RADIUS * WESEN_MASS * 0.96, ROLLER_Z - 0.1);
    schein.material.opacity = 0.36 + (reduziert ? 0 : Math.sin(zeit * 1.6) * 0.1);
  }

  /** chef: der Koordinator des Schwarms. Er und der Astronaut sind dieselbe Hauptsitzung. */
  function setzeCrew(neueListe, chef) {
    const geaendert = JSON.stringify(neueListe) !== JSON.stringify(liste);
    liste = neueListe;
    if (geaendert) maleMitte();
    const pilot = { id: '__pilot__', name: 'Hauptsitzung', aktivitaet: chef?.aktivitaet || 'arbeitet', zustand: [chef, ...liste].some((a) => a?.zustand === 'arbeitet') ? 'arbeitet' : 'wartet' };
    crew.set(pilot.id, { wesen: astronaut, daten: pilot, platz: -1 });
    crew.set('__rocky__', { wesen: roller, daten: rocky, platz: -1 });
    const neu = liste.slice(0, PLAETZE.length);
    for (const [id, e] of crew) {
      if (e.platz < 0 || neu.some((a) => a.id === id)) continue;
      bewohner.remove(e.wesen.gruppe);
      e.wesen.entsorge();
      crew.delete(id);
    }
    neu.forEach((daten, i) => {
      let e = crew.get(daten.id);
      if (!e) {
        const belegt = new Set([...crew.values()].map((c) => c.platz));
        const platz = PLAETZE.findIndex((_, p) => !belegt.has(p));
        const wesen = erstelleWesen({ id: daten.id, name: daten.name, zustand: daten.zustand, arbeitsArt: ARBEITEN[i % 3] });
        wesen.setzeGroesse(0.68);
        wesen.setzePosition(imRohr(PLAETZE[platz], OBEN));
        bewohner.add(wesen.gruppe);
        e = { wesen, platz };
        crew.set(daten.id, e);
      }
      e.daten = daten;
      e.wesen.setzeZustand(daten.zustand);
    });
  }

  function aktualisiere(dt, zeit, reduziert, kamera) {
    // Offen, sobald die Kabine groß genug im Bild ist, egal wie breit das Fenster ist
    mitte(tmp);
    const sicht = 2 * kamera.position.distanceTo(tmp) * Math.tan(THREE.MathUtils.degToRad(kamera.fov / 2)) * kamera.aspect;
    const gross = (HALB * 2 * hauptschiff.scale.x) / sicht > (nah ? 0.2 : 0.24);
    // Nur wenn man wirklich hinsieht: Die Höhlen liegen gleich darüber und darunter
    tmp.project(kamera);
    nah = gross && Math.abs(tmp.x) < (nah ? 0.95 : 0.8) && Math.abs(tmp.y) < (nah ? 0.75 : 0.6);
    auf.value = reduziert ? Number(nah) : auf.value + ((nah ? 1 : 0) - auf.value) * (1 - Math.exp(-dt * 5));
    innen.visible = auf.value > 0.02;
    if (!innen.visible) return;
    zeitJetzt = zeit;
    if (!reduziert && zeit > naechsterWechsel) {
      naechsterWechsel = zeit + PLATZ_WECHSEL_S;
      runde += 1;
      // Der Astronaut geht zum nächsten Handgriff, in der Röhre wechselt die Arbeit
      const [x, szene] = [[MITTE_X, 'tippen'], [WERKBANK_X, 'schrauben'], [MITTE_X + 0.55, 'trinken'], [MITTE_X - 0.45, 'tippen'], [MITTE_X - 0.1, 'winken']][runde % 5];
      astronaut.geheZu(x, szene);
      let rueckt = false;
      for (const e of crew.values()) {
        if (e.platz < 0) continue;
        e.wesen.setzeZustand(e.daten.zustand, ARBEITEN[(e.platz + runde) % 3]);
        // Einer rückt auf den freien Platz nebenan
        const neben = PLAETZE.findIndex((x, p) => Math.abs(Math.abs(x - PLAETZE[e.platz]) - 0.53) < 0.01 && ![...crew.values()].some((c) => c.platz === p));
        if (runde % 2 && !rueckt && neben >= 0) {
          rueckt = true;
          e.platz = neben;
          e.wesen.laufePfad([imRohr(PLAETZE[neben], OBEN)]);
        } else if ((e.platz + runde) % 4 === 0) e.wesen.spieleEinlage(e.daten.zustand === 'fertig' ? 'tanzen' : 'gucken');
      }
    }
    bewegeRoller(dt, zeit, reduziert);
    for (const e of crew.values()) if (e.wesen !== roller) e.wesen.aktualisiere(dt, zeit, reduziert);
    if (reduziert) return;
    if (zeit - bildZeit > 0.6) {
      bildZeit = zeit;
      for (const male of maleSeiten) male();
    }
    zahnrad.rotation.z = zeit * 0.8;
  }

  const tmp = new THREE.Vector3();
  function mitte(ziel) {
    return hauptschiff.localToWorld(ziel.set(MITTE_X, 0, 0));
  }

  function entsorge() {
    for (const e of crew.values()) e.wesen.entsorge();
    if (!crew.has('__rocky__')) roller.entsorge();
    crew.clear();
    schein.material.map?.dispose();
    schein.material.dispose();
    innen.traverse((o) => o.geometry?.dispose());
    for (const m of Object.values(mat)) m.dispose();
    for (const t of texturen) t.dispose();
    hauptschiff.remove(innen);
  }

  /** Wer draußen oder in der Station unterwegs ist, steht nicht auch noch hier. */
  function setzeUnterwegs(astronautWeg, rockyWeg) {
    astronaut.gruppe.visible = !astronautWeg;
    roller.gruppe.visible = schein.visible = !rockyWeg;
  }

  return { setzeCrew, setzeUnterwegs, crew, aktualisiere, mitte, istOffen: () => auf.value > 0.6, entsorge };
}

export function scheinBild() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 8, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.7)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
