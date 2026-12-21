import { LIEGE_HOEHE } from './masse.mjs';
import { erstelleBuddeln } from './buddeln.mjs';
import * as THREE from './vendor/three.module.min.js';
import { erstelleSchiff } from './schiff.mjs';
import { EREIGNISSE, erstelleEreignisse } from './ereignisse.mjs';
import { erstelleBegleiter } from './begleiter.mjs';
import { NOTFAELLE, erstelleNotfaelle } from './notfall.mjs';
import { erstelleEinrichtung } from './einrichtung.mjs';
import { erstelleLicht } from './licht.mjs';
import { erstelleFeld } from './fels.mjs';
import { planeRaeume } from './raumplan.mjs';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Erstellt den Raumschiff-Querschnitt (Puppenhaus-Schnitt + Steinwesen-Bereich),
 * verwaltet dynamische Räume, Ankerpunkte, Wege/Leitern/Tunnel, Kamera
 * und bindet schiff.mjs, einrichtung.mjs sowie licht.mjs ein.
 */
const WESEN_BREITE = 2.62; // Handspanne eines Wesens in Normalgröße

export function erstelleBau(scene, camera, domElement, optionen = {}) {
  scene.background = new THREE.Color(0x130f1e);

  const wurzel = new THREE.Group();
  wurzel.name = 'hail-mary-wurzel';
  scene.add(wurzel);

  const schiffGruppe = new THREE.Group();
  schiffGruppe.name = 'bau-schiff';
  wurzel.add(schiffGruppe);

  const einrichtungGruppe = new THREE.Group();
  einrichtungGruppe.name = 'bau-einrichtung';
  wurzel.add(einrichtungGruppe);

  const lichtGruppe = new THREE.Group();
  lichtGruppe.name = 'bau-licht';
  wurzel.add(lichtGruppe);

  // Eingebundene Module
  const schiff = erstelleSchiff(schiffGruppe, optionen);
  const einrichtung = erstelleEinrichtung(einrichtungGruppe, optionen);
  const licht = erstelleLicht(scene, lichtGruppe, optionen);

  // Aktueller Layout-Zustand
  let layoutSignatur = null;
  let zuordnung = new Map(); // helferId -> raumId
  let raeumeListe = [];
  let raeumeMap = new Map(); // id -> Raum-Objekt
  let ausgabeMap = new Map(); // id -> { id, titel, mittelpunkt: { x, y, z } }
  let verbindungenListe = [];
  let bauGrenzen = { minX: -11, maxX: 13.5, minY: -6.5, maxY: 6.5 };

  // Ressourcen der eigenen Raum-Böden/Decks
  const strukturRessourcen = [];

  // --- Kamera-Steuerung (Mausrad, Ziehen, Doppelklick, 450px-tauglich) ---

  let breite = Math.max(1, domElement ? domElement.clientWidth : window.innerWidth);
  let hoehe = Math.max(1, domElement ? domElement.clientHeight : window.innerHeight);

  const zielTarget = new THREE.Vector3(1.0, 0.0, 0);
  const aktuellTarget = new THREE.Vector3(1.0, 0.0, 0);
  let zielDist = 26;
  let aktuellDist = 26;
  let uebersichtDist = 26;
  let uebersichtMitte = new THREE.Vector3(1.0, 0.0, 0);
  const minDist = 3.4;
  let maxDist = 62;
  let istFokussiert = false;

  function berechneUebersicht() {
    const aspect = Math.max(0.3, breite / Math.max(1, hoehe));
    const fovRad = THREE.MathUtils.degToRad(camera.fov || 40);
    const tanHalfV = Math.tan(fovRad * 0.5);
    const tanHalfH = tanHalfV * aspect;

    // Extra Platz links für das Triebwerk
    const bBreite = (aspect < 0.85 && bauGrenzen.schmalX ? bauGrenzen.schmalX * 2 : bauGrenzen.maxX - bauGrenzen.minX) + 2.4;
    const bHoehe = (bauGrenzen.maxY - bauGrenzen.minY) + 2.2;

    const distFuerHoehe = (bHoehe * 0.5) / tanHalfV;
    const distFuerBreite = (bBreite * 0.5) / tanHalfH;

    if (aspect < 0.85) {
      // Schmal (z. B. 450px Seitenfenster): gesamten Querschnitt lesbar einrahmen
      uebersichtDist = Math.max(distFuerHoehe * 1.04, distFuerBreite * 0.96);
    } else {
      uebersichtDist = Math.max(distFuerHoehe, distFuerBreite) * 1.05;
    }

    maxDist = uebersichtDist * 1.6;
    uebersichtMitte.set(
      (bauGrenzen.minX + bauGrenzen.maxX) * 0.5 - 0.35,
      (bauGrenzen.minY + bauGrenzen.maxY) * 0.5,
      0
    );
  }

  function klemmeKameraZiel() {
    const padX = (bauGrenzen.maxX - bauGrenzen.minX) * 0.52;
    const padY = (bauGrenzen.maxY - bauGrenzen.minY) * 0.52;
    zielTarget.x = clamp(zielTarget.x, uebersichtMitte.x - padX, uebersichtMitte.x + padX);
    zielTarget.y = clamp(zielTarget.y, uebersichtMitte.y - padY, uebersichtMitte.y + padY);
    zielDist = clamp(zielDist, minDist, maxDist);
  }

  let schwebeZeit = 0;
  let sparsam = false;
  let ereignis = { art: null, staerke: 0, neu: false };
  const ereignisse = erstelleEreignisse(wurzel, EREIGNISSE[optionen.ereignis] ? optionen.ereignis : null);
  const notfaelle = erstelleNotfaelle(wurzel, schiff.hauptschiff, () => raeumeListe.filter((r) => r.typ === 'gruppe' || r.typ === 'garten'), NOTFAELLE[optionen.notfall] ? optionen.notfall : null, schiff.befall, () => fluegel);
  let fluegel = { x: 12, y: 5 }; // wo die Mikroben das Schiff anfressen
  let notfall = { art: null };
  const begleiter = erstelleBegleiter(wurzel, () => bauGrenzen);
  let folgt = null; // liefert den Punkt, an dem die Kamera gerade dranbleibt
  let kinoAn = false;
  let kino = 0; // 0..1: Schaut nur jemand zu, fährt die Kamera weiter und näher

  // Weit herausgezoomt: nur das Schiff zeigen, keine Schilder
  const istWeit = () => aktuellDist > uebersichtDist * 1.45;

  function wendeKameraAn() {
    // Schwebende Kamera: ruhiges Gleiten auf zwei verschieden langen Bahnen
    const weite = kino * (istFokussiert ? 0.25 : 1);
    const x = Math.sin(schwebeZeit * 0.13) * aktuellDist * (0.045 + weite * 0.09);
    const y = Math.sin(schwebeZeit * 0.19 + 1) * aktuellDist * (0.025 + weite * 0.03);
    const naeher = weite * (0.5 - 0.5 * Math.cos(schwebeZeit * 0.08)) * 0.2;
    // Zieht der große Strom vorbei, geht die Kamera nah heran und fährt langsam mit
    const mit = ereignis.art === 'strom' && !istFokussiert ? ereignis.staerke : 0;
    const fahrt = mit * (0.5 - ereignis.verlauf) * aktuellDist * 0.34;
    camera.position.set(aktuellTarget.x + x + fahrt, aktuellTarget.y + aktuellDist * 0.03 + y, aktuellDist * (1 - mit * 0.2 - naeher));
    camera.lookAt(aktuellTarget.x + x * 0.12 + fahrt, aktuellTarget.y + y * 0.3, 0);
    // Im Sturm schaukelt alles sanft
    const sturm = ereignis.art === 'sturm' ? ereignis.staerke : 0;
    camera.rotateZ(sturm * (Math.sin(schwebeZeit * 1.05) * 0.014 + Math.sin(schwebeZeit * 2.3) * 0.005));
    camera.position.y += sturm * Math.sin(schwebeZeit * 1.7) * aktuellDist * 0.004;
    schiff.richteHintergrund(camera);
  }

  function zeigeAlles(sofort = false) {
    istFokussiert = false;
    folgt = null;
    berechneUebersicht();
    zielTarget.copy(uebersichtMitte);
    zielDist = uebersichtDist;
    klemmeKameraZiel();
    if (sofort) {
      aktuellTarget.copy(zielTarget);
      aktuellDist = zielDist;
      wendeKameraAn();
    }
  }

  /** folge liefert den Punkt jedes Bild neu, für alles, was sich bewegt. */
  function fokussierePunkt(pos, breiteWelt = 0, folge = null) {
    if (!pos) return;
    istFokussiert = true;
    folgt = folge;
    zielTarget.set(pos.x, pos.y + 0.45, 0);
    const aspect = Math.max(0.3, breite / Math.max(1, hoehe));
    zielDist = aspect < 0.85 ? 14.5 : 10.2;
    // Ein Ausschnitt mit fester Breite, z. B. die Kabine im Hauptschiff (sie schwebt bei pos.z)
    if (breiteWelt) zielDist = Math.max(minDist, 0.6 + pos.z + breiteWelt / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * aspect));
    klemmeKameraZiel();
  }

  function anpassenGroesse(b, h) {
    breite = Math.max(1, b);
    hoehe = Math.max(1, h);
    camera.aspect = breite / hoehe;
    camera.updateProjectionMatrix();
    const vorherUebersicht = uebersichtDist;
    berechneUebersicht();
    if (!istFokussiert && Math.abs(zielDist - vorherUebersicht) < 2.5) {
      zielDist = uebersichtDist;
      zielTarget.copy(uebersichtMitte);
    }
    klemmeKameraZiel();
  }

  // Pointer- & Mausrad-Events (kurzer Klick ohne Drag bleibt frei für app.mjs)
  const pointerState = {
    aktiv: false,
    id: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    gezogen: false,
    touches: new Map(),
    pinchDist: 0,
  };

  function onWheel(e) {
    e.preventDefault();
    const faktor = e.deltaY > 0 ? 1.15 : 0.87;
    const vorher = zielDist;
    zielDist = clamp(zielDist * faktor, minDist, maxDist);
    folgt = null;
    // Der Punkt unter dem Mauszeiger bleibt dort: So zoomt man genau dorthin, wohin man zeigt
    const rand = domElement.getBoundingClientRect();
    const proPx = (2 * (vorher - zielDist) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / hoehe;
    zielTarget.x += (e.clientX - rand.left - breite / 2) * proPx;
    zielTarget.y -= (e.clientY - rand.top - hoehe / 2) * proPx;
    klemmeKameraZiel();
    istFokussiert = true;
  }

  function onPointerDown(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    pointerState.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointerState.touches.size === 2) {
      const pts = Array.from(pointerState.touches.values());
      pointerState.pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pointerState.aktiv = false;
      return;
    }

    pointerState.aktiv = true;
    pointerState.id = e.pointerId;
    pointerState.startX = e.clientX;
    pointerState.startY = e.clientY;
    pointerState.lastX = e.clientX;
    pointerState.lastY = e.clientY;
    pointerState.gezogen = false;
  }

  function onPointerMove(e) {
    if (pointerState.touches.has(e.pointerId)) {
      pointerState.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pointerState.touches.size === 2) {
      const pts = Array.from(pointerState.touches.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pointerState.pinchDist > 4 && dist > 4) {
        zielDist = clamp(zielDist * (pointerState.pinchDist / dist), minDist, maxDist);
        istFokussiert = true;
      }
      pointerState.pinchDist = dist;
      return;
    }

    if (!pointerState.aktiv || e.pointerId !== pointerState.id) return;

    const totalDx = e.clientX - pointerState.startX;
    const totalDy = e.clientY - pointerState.startY;
    if (!pointerState.gezogen && Math.hypot(totalDx, totalDy) < 5) {
      return;
    }
    pointerState.gezogen = true;
    istFokussiert = true;
    folgt = null;

    const dx = e.clientX - pointerState.lastX;
    const dy = e.clientY - pointerState.lastY;
    pointerState.lastX = e.clientX;
    pointerState.lastY = e.clientY;

    const fovRad = THREE.MathUtils.degToRad(camera.fov || 40);
    const sichtHoehe = 2 * aktuellDist * Math.tan(fovRad * 0.5);
    const einheitenProPx = sichtHoehe / Math.max(1, hoehe);

    zielTarget.x -= dx * einheitenProPx;
    zielTarget.y += dy * einheitenProPx;
    klemmeKameraZiel();
  }

  function onPointerUp(e) {
    pointerState.touches.delete(e.pointerId);
    if (e.pointerId === pointerState.id) {
      pointerState.aktiv = false;
      pointerState.id = null;
    }
    if (pointerState.touches.size < 2) {
      pointerState.pinchDist = 0;
    }
  }

  function onDblClick() {
    zeigeAlles(false);
  }

  if (domElement) {
    domElement.addEventListener('wheel', onWheel, { passive: false });
    domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    domElement.addEventListener('dblclick', onDblClick);
  }

  // --- Plätze der Wesen ---

  let belegung = new Map();

  function holeAnker(kammerId, slotIndex = 0) {
    const r = raeumeMap.get(kammerId) || raeumeMap.get('koordinator');
    if (!r) return { x: 0, y: 0, z: 0 };

    // Vor der Pinnwand: Mitte, links, rechts
    if (r.id === 'pinnwand') {
      return { x: r.cx + [0, -1.9, 1.9][slotIndex % 3], y: r.floorY, z: 0, mass: 0.75 };
    }

    // Gleichmäßig nebeneinander. Sind es viele, werden alle etwas kleiner, damit sich nie Hände berühren.
    // Im Schlafraum gibt es zusätzlich das obere Liegebrett.
    const anzahl = Math.max(belegung.get(r.id) || 1, slotIndex + 1);
    const ebenen = r.typ === 'schlafhoehle' && anzahl > 2 ? 2 : 1;
    const proEbene = Math.ceil(anzahl / ebenen);
    const ebene = Math.floor(slotIndex / proEbene);
    const hier = ebene ? anzahl - proEbene : proEbene;
    // Zu zweit rücken sie im Themenraum zusammen, damit man die Einrichtung links und rechts sieht
    const seiten = r.bereich && proEbene === 2 ? (r.arm ? 0.5 : 1.3) : 0;
    const abstand = Math.min(2.8, (r.breite - 0.4 - seiten) / proEbene);
    return {
      x: r.cx + ((slotIndex % proEbene) - (hier - 1) / 2) * abstand,
      y: r.floorY + ebene * LIEGE_HOEHE,
      z: ebene ? -0.55 : 0,
      mass: Math.min(ebenen > 1 ? 0.85 : 1, abstand / WESEN_BREITE),
    };
  }

  /** Wie viele Wesen in welchem Raum stehen: Map raumId -> Anzahl */
  function setzeBelegung(neu) {
    belegung = neu;
  }

  // --- Pinnwand-Zettel an einrichtung.mjs delegieren ---

  function haengeZettelAuf(eintrag) {
    if (einrichtung && typeof einrichtung.haengeZettelAuf === 'function') {
      einrichtung.haengeZettelAuf(eintrag);
    }
  }

  // --- Layout aktualisieren ---

  const buddeln = erstelleBuddeln(wurzel);
  let neueRaeume = new Set();

  function aktualisiereLayout(gruppen = []) {
    const plan = planeRaeume(Array.isArray(gruppen) ? gruppen : []);
    zuordnung = plan.zuordnung;
    const sig = plan.raeume.map((r) => `${r.id}:${r.titel}:${r.bereich?.art}:${r.cx}:${r.reihe}`).join('|');

    if (sig === layoutSignatur && ausgabeMap.size > 0) {
      return ausgabeMap;
    }
    const ersterAufbau = layoutSignatur === null;
    layoutSignatur = sig;

    const layout = { ...plan, feld: erstelleFeld(plan) };
    fluegel = layout.feld.befallsort;
    // Wächst das Schiff beim Zuschauen, wird jeder neue Raum erst freigebuddelt
    const neu = schwebeZeit < 3 ? [] : layout.raeume.filter((r) => !raeumeMap.has(r.id));
    neueRaeume = new Set(neu.map((r) => r.id));
    buddeln.starte(neu);
    raeumeListe = layout.raeume;
    verbindungenListe = layout.verbindungen;

    raeumeMap = new Map();
    ausgabeMap = new Map();
    for (const r of raeumeListe) {
      raeumeMap.set(r.id, r);
      ausgabeMap.set(r.id, {
        id: r.id,
        titel: r.titel,
        mittelpunkt: { x: r.cx, y: r.cy, z: 0 },
      });
    }


    bauGrenzen = schiff.aktualisiereHuelle(layout.feld);
    const { lampenAnker } = einrichtung.aktualisiereRaeume(layout);
    licht.aktualisiereSzene({ raeume: layout.raeume, grenzen: bauGrenzen, lampenAnker });

    berechneUebersicht();
    if (ersterAufbau) {
      zeigeAlles(true);
    } else if (!istFokussiert) {
      zielTarget.copy(uebersichtMitte);
      zielDist = uebersichtDist;
      klemmeKameraZiel();
    }

    return ausgabeMap;
  }

  // --- Frame-Update ---

  function aktualisiere(dt, zeit, reduziert = false) {
    const safeDt = clamp(dt || 0, 0, 0.1);

    const glatt = reduziert ? 1.0 : 1 - Math.exp(-safeDt * 2.8);
    if (folgt) {
      const p = folgt();
      zielTarget.set(p.x, p.y + 0.45, 0);
    }
    if (!reduziert) kino += ((kinoAn ? 1 : 0) - kino) * (1 - Math.exp(-safeDt * (kinoAn ? 0.25 : 1.4)));
    aktuellTarget.lerp(zielTarget, glatt);
    aktuellDist = lerp(aktuellDist, zielDist, glatt);
    if (!reduziert) schwebeZeit = zeit;
    buddeln.aktualisiere(safeDt);
    wendeKameraAn();

    begleiter.aktualisiere(safeDt, zeit, reduziert);
    if (schiff && typeof schiff.aktualisiere === 'function') {
      ereignis = ereignisse.aktualisiere(safeDt, zeit, reduziert, camera, sparsam);
      schiff.aktualisiere(safeDt, zeit, reduziert, ereignis);
      notfall = notfaelle.aktualisiere(safeDt, zeit, reduziert, ereignis.art === 'sturm');
    }
    if (einrichtung && typeof einrichtung.aktualisiere === 'function') {
      einrichtung.aktualisiere(safeDt, zeit, reduziert);
    }
    if (licht && typeof licht.aktualisiere === 'function') {
      licht.aktualisiere(safeDt, zeit, reduziert);
    }
  }

  function holeTempo() {
    if (licht && typeof licht.holeTempo === 'function') {
      return licht.holeTempo();
    }
    return { fps: 0, frameMs: 0 };
  }

  // --- Aufräumen ---

  function entsorge() {
    if (domElement) {
      domElement.removeEventListener('wheel', onWheel);
      domElement.removeEventListener('pointerdown', onPointerDown);
      domElement.removeEventListener('dblclick', onDblClick);
    }
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);

    if (schiff && typeof schiff.entsorge === 'function') schiff.entsorge();
    if (einrichtung && typeof einrichtung.entsorge === 'function') einrichtung.entsorge();
    if (licht && typeof licht.entsorge === 'function') licht.entsorge();
    ereignisse.entsorge();
    notfaelle.entsorge();
    begleiter.entsorge();
    buddeln.entsorge();

    scene.remove(wurzel);
  }

  // Initialer Aufbau (Leer-Layout)
  anpassenGroesse(breite, hoehe);
  aktualisiereLayout([]);

  return {
    aktualisiereLayout,
    holeAnker,
    wirdGebuddelt: (raumId) => neueRaeume.has(raumId),
    buddleAlles: () => buddeln.starte(raeumeListe), // Vorschau: ?zeige=buddeln
    holePlan: () => ({ raeume: raeumeListe, verbindungen: verbindungenListe }),
    holeRaum: (raumId) => raeumeMap.get(raumId),
    holeRaumVon: (helferId) => zuordnung.get(helferId),
    holeBereich: (raumId) => raeumeMap.get(raumId)?.bereich?.art ?? null,
    setzeBelegung,
    haengeZettelAuf,
    fokussierePunkt,
    zeigeAlles,
    anpassenGroesse,
    aktualisiere,
    holeTempo,
    istWeit,
    begleiter,
    setzeKino: (an) => (kinoAn = an),
    werfeKapsel: schiff.werfeKapsel,
    hauptschiff: schiff.hauptschiff,
    holeEreignis: () => ereignis,
    holeNotfall: () => notfall,
    starteEreignis: ereignisse.starte,
    starteNotfall: notfaelle.starte,
    schalteSchiff: schiff.schalte,
    stoppeEreignis: ereignisse.stoppe,
    stoppeNotfall: notfaelle.stoppe,
    setzeZufall(an) {
      ereignisse.setzeZufall(an);
      notfaelle.setzeZufall(an);
    },
    setzeSparsam(an) {
      sparsam = an;
      schiff.setzeSparsam(an);
      licht.setzeSparsam(an);
    },
    entsorge,
  };
}
