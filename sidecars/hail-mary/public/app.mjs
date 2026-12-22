import { erstelleAuftragsWaechter, erstelleBefehlsWaechter } from './auftrag.mjs';
import { erstelleStufen, erstelleTempoRegler } from './tempo.mjs';
import { erstelleEffekte, neueGlut } from './effekte.mjs';
import { setzeEinfacheMaterialien } from './sparsam.mjs';
import { arbeitsText, erstelleTafel } from './arbeit.mjs';
import { erstelleKabine } from './kabine.mjs';
import { erstelleMenue } from './menue.mjs';
import { erstelleRundgang } from './rundgang.mjs';
import { erstelleNamen } from './namen.mjs';

const rufname = erstelleNamen();
import * as THREE from './vendor/three.module.min.js';
import { erstelleBau } from './bau.mjs';
import { erstelleAufgabentafel } from './aufgabentafel.mjs';
import { erstelleWesen } from './wesen.mjs';

// 60 bis 75 Bilder pro Sekunde, auch auf Bildschirmen mit 120 oder 144 Hz gleichmäßig.
const MIN_FRAME_ABSTAND_MS = 13;
const POLL_INTERVALL_MS = 1500;
const MAX_WESEN = 160;
const SCHLAEFER_ID = '__leer_schlaefer__';

const RAUM_NAMEN = {
  koordinator: 'Kommandoraum',
  schlafhoehle: 'Schlafraum',
  pinnwand: 'Aufgabentafel',
};

const ZUSTAND_TEXT = {
  arbeitet: 'arbeitet',
  wartet: 'wartet',
  fertig: 'fertig',
  gestoppt: 'gestoppt',
};

const canvas = document.getElementById('szene');
const labelsLayer = document.getElementById('labels');
const titelEl = document.getElementById('schwarm-titel');
const statusLeisteEl = document.getElementById('status-leiste');
const btnAllesEl = document.getElementById('btn-alles');
const leerBannerEl = document.getElementById('leer-banner');
const leerTextEl = document.getElementById('leer-text');
const detailKarteEl = document.getElementById('detail-karte');
const detailNameEl = document.getElementById('detail-name');
const detailZustandEl = document.getElementById('detail-zustand');
const detailZuletztWrapEl = document.getElementById('detail-zuletzt-wrap');
const detailZuletztEl = document.getElementById('detail-zuletzt');
const arbeitslisteEl = document.getElementById('arbeitsliste');
const detailRaumEl = document.getElementById('detail-raum');
const detailModellWrapEl = document.getElementById('detail-modell-wrap');
const detailModellEl = document.getElementById('detail-modell');
const detailAufgabeEl = document.getElementById('detail-aufgabe');
const detailSchritteWrapEl = document.getElementById('detail-schritte-wrap');
const detailSchritteEl = document.getElementById('detail-schritte');
const detailGeschafftWrapEl = document.getElementById('detail-geschafft-wrap');
const detailGeschafftEl = document.getElementById('detail-geschafft');
const detailAktivitaetEl = document.getElementById('detail-aktivitaet');
const detailNachrichtenEl = document.getElementById('detail-nachrichten');
const detailNachrichtenLeerEl = document.getElementById('detail-nachrichten-leer');
const detailSchliessenEl = document.getElementById('detail-schliessen');
const fehlerBannerEl = document.getElementById('fehler-banner');

const suchParams = new URLSearchParams(window.location.search);
const queryConversationId = window.sidecar?.conversationId || suchParams.get('conversationId') || '';
const queryLeer = suchParams.get('leer') === '1';
const queryPhase = suchParams.get('phase');

const bewegungMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
let bewegungReduziert = bewegungMedia.matches;
if (typeof bewegungMedia.addEventListener === 'function') {
  bewegungMedia.addEventListener('change', (ev) => {
    bewegungReduziert = ev.matches;
  });
}

function zeigeFehler(nachricht) {
  fehlerBannerEl.textContent = nachricht;
  fehlerBannerEl.classList.remove('verborgen');
}

function versteckeFehler() {
  fehlerBannerEl.textContent = '';
  fehlerBannerEl.classList.add('verborgen');
}

function baueApiUrl() {
  const params = new URLSearchParams();
  if (queryConversationId) params.set('conversationId', queryConversationId);
  if (queryLeer) params.set('leer', '1');
  if (queryPhase !== null && queryPhase !== '') params.set('phase', queryPhase);
  const qs = params.toString();
  return qs ? `/api/zustand?${qs}` : '/api/zustand';
}

// Three.js Grundgerüst
let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'default',
  });
} catch (err) {
  zeigeFehler('WebGL konnte nicht gestartet werden. Bitte Hardwarebeschleunigung prüfen.');
  throw err;
}

const MAX_AUFLOESUNG = Math.min(window.devicePixelRatio || 1, 1.5);
renderer.setPixelRatio(MAX_AUFLOESUNG);
const stufen = erstelleStufen(MAX_AUFLOESUNG);
// ?spar=0..2 legt die Stufe zum Ausprobieren fest
const festeStufe = stufen.findLast((s) => String(s.spar) === new URLSearchParams(window.location.search).get('spar'));
const tempoRegler = festeStufe ? () => null : erstelleTempoRegler(stufen);
let spar = 0;
renderer.setClearColor(0x130f1e, 1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x130f1e);

const camera = new THREE.PerspectiveCamera(42, 1, 0.3, 500);
camera.position.set(0, 1.5, 22);

// ?ereignis=… und ?notfall=… zeigen eines sofort, Namen in ereignisse.mjs und notfall.mjs
const bau = erstelleBau(scene, camera, canvas, { reduziert: bewegungReduziert, ereignis: new URLSearchParams(window.location.search).get('ereignis'), notfall: new URLSearchParams(window.location.search).get('notfall') });

const kabine = erstelleKabine(bau.hauptschiff);
const menue = erstelleMenue(document.body, {
  setzeZufall: bau.setzeZufall,
  starteEreignis: bau.starteEreignis,
  starteNotfall: bau.starteNotfall,
  schalteSchiff: bau.schalteSchiff,
  stoppeEreignis: bau.stoppeEreignis,
  stoppeNotfall: bau.stoppeNotfall,
  rufeRocky() {
    if (!wesenMap.size) return;
    rundgang.rufeRocky();
    folgtGast = null;
    begleiteGast('__aufseher__');
  },
  schickeRockyHeim() {
    rundgang.schickeRockyHeim();
    if (folgtGast === '__aufseher__') begleiteGast('__aufseher__');
  },
}, () => bewegungReduziert);

// Zustand der Darstellung
const wesenMap = new Map(); // id -> { wesen, daten, labelEl, punktEl, nameEl, aufgabeEl, kammerId, slotIndex }
let leerSchlaefer = null;
let aktiveKammern = new Map();
let ausgewaehlteId = null;
let letzterZustand = null;
let letzteEreignisSeq = null;
const istNeuerAuftrag = erstelleAuftragsWaechter();
const holeNeueBefehle = erstelleBefehlsWaechter();
let initialZettelAufgehaengt = false;

const raycaster = new THREE.Raycaster();
const zeigerNdc = new THREE.Vector2();
const tmpKopfPos = new THREE.Vector3();

function setzeStufe(stufe) {
  spar = stufe.spar;
  renderer.setPixelRatio(stufe.aufloesung);
  bau.setzeSparsam(spar > 0);
  setzeEinfacheMaterialien(scene, spar > 0);
}
if (festeStufe) setzeStufe(festeStufe);

function aktualisiereGroesse() {
  const breite = Math.max(1, window.innerWidth);
  const hoehe = Math.max(1, window.innerHeight);
  renderer.setSize(breite, hoehe, false);
  camera.aspect = breite / hoehe;
  camera.updateProjectionMatrix();
  bau.anpassenGroesse(breite, hoehe);
}

aktualisiereGroesse();
window.addEventListener('resize', aktualisiereGroesse);

// Hilfsfunktionen für Labels (strikt textContent, nie innerHTML)
function erstelleLabelElement(helfer, beiKlick = () => waehleWesen(helfer.id)) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'wesen-label';
  btn.dataset.helferId = helfer.id;

  const kopf = document.createElement('span');
  kopf.className = 'wesen-label-kopf';

  const punkt = document.createElement('span');
  punkt.className = 'status-punkt';

  const nameEl = document.createElement('span');
  nameEl.className = 'wesen-label-name';

  kopf.appendChild(punkt);
  kopf.appendChild(nameEl);

  const aufgabeEl = document.createElement('span');
  aufgabeEl.className = 'wesen-label-aufgabe';

  btn.appendChild(kopf);
  btn.appendChild(aufgabeEl);

  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    beiKlick();
  });

  labelsLayer.appendChild(btn);
  return { labelEl: btn, punktEl: punkt, nameEl, aufgabeEl };
}

// Schild am Hauptschiff. Ein Klick fliegt mit der Kamera hin.
const hauptSchild = erstelleLabelElement({ id: '__hauptschiff__' }, () => {
  waehleWesen(null);
  zeigeKabine();
});
hauptSchild.nameEl.textContent = 'Hauptschiff';
hauptSchild.labelEl.title = 'Klick: reinschauen';
function zeigeKabine() {
  const folge = () => {
    const m = kabine.mitte(tmpKopfPos);
    return { x: m.x, y: m.y - 0.45, z: m.z };
  };
  bau.fokussierePunkt(folge(), 3, folge);
}

/** Zu jedem Eintrag (id -> { daten }) genau ein Schild mit Name und Tätigkeit. */
function gleicheSchilderAb(schilder, eintraege, beiKlick) {
  for (const [id, schild] of schilder) {
    if (eintraege.has(id)) continue;
    schild.labelEl.remove();
    schilder.delete(id);
  }
  for (const [id, { daten }] of eintraege) {
    if (!schilder.has(id)) schilder.set(id, erstelleLabelElement({ id }, () => beiKlick(id)));
    const schild = schilder.get(id);
    schild.labelEl.classList.add('crew');
    schild.nameEl.textContent = daten.name;
    schild.aufgabeEl.textContent = daten.text || (daten.zustand === 'arbeitet' ? daten.aktivitaet : ZUSTAND_TEXT[daten.zustand]);
    schild.punktEl.className = `status-punkt zustand-${daten.zustand}`;
  }
}

// Andere Sitzungen als kleine Schiffe nebenan. Sie bekommen ihren Auftrag als Kapsel, werfen das Ergebnis zurück,
// und auch wenn sie miteinander reden, fliegt eine hinüber.
const bootSchilder = new Map();
const letzterFunk = new Map();
const bootStand = new Map(); // id -> letzter Zustand, 'neu' wartet noch auf seinen Auftrag
let ersteListe = true;
function zeigeBoot(id) {
  waehleWesen(null);
  let ort = { x: 0, y: 0, z: 0 };
  const folge = () => {
    const p = bau.begleiter.schiffe.get(id)?.gruppe.position;
    if (p) ort = { x: p.x, y: p.y - 0.45, z: p.z };
    return ort;
  };
  bau.fokussierePunkt(folge(), 20, folge);
}
function aktualisiereBegleiter(liste, funk) {
  bau.begleiter.setzeListe(liste);
  const funkt = (id, stand) => {
    const neu = letzterFunk.has(id) && stand && letzterFunk.get(id) !== stand;
    letzterFunk.set(id, stand);
    return neu && !bewegungReduziert;
  };
  const hin = (boot) => bau.werfeKapsel(boot.gruppe.position, () => {});
  const zurueck = (boot) => bau.werfeKapsel(bau.hauptschiff.position, () => {}, boot.gruppe.position);
  const erstes = bau.begleiter.schiffe.get(liste[0]?.id);
  if (funkt('', funk) && erstes?.phase === 'bleibt') hin(erstes);
  for (const id of bootStand.keys()) if (!liste.some((n) => n.id === id)) bootStand.delete(id);
  for (const n of liste) {
    const boot = bau.begleiter.schiffe.get(n.id);
    const geredet = funkt(n.id, n.funk);
    const vorher = bootStand.get(n.id) ?? (ersteListe ? n.zustand : 'neu');
    bootStand.set(n.id, n.zustand);
    if (!boot || bewegungReduziert) continue;
    if (vorher === 'neu') {
      if (boot.phase === 'bleibt') hin(boot);
      else bootStand.set(n.id, 'neu'); // erst ankommen lassen
    } else if (geredet || (vorher === 'arbeitet' && n.zustand === 'wartet')) zurueck(boot);
  }
  ersteListe = false;
}

// Astronaut und Rocky gehen ab und zu durch die Station
const rundgangSchilder = new Map();
const rundgang = erstelleRundgang(scene, {
  holePlan: bau.holePlan,
  holeStart: () => bau.hauptschiff.position,
  holeLeute: (raumId) => [...wesenMap.values()]
    .filter((e) => e.kammerId === raumId && !e.graebtAb && e.wesen.gruppe.position.y < (bau.holeRaum(raumId)?.floorY ?? 0) + 0.5)
    .map((e) => ({ x: e.wesen.gruppe.position.x, heim: bau.holeAnker(raumId, e.slotIndex)?.x, arbeitet: e.daten.zustand === 'arbeitet', wesen: e.wesen, eintrag: e })),
  darf: () => wesenMap.size > 0 && !kabine.istOffen() && !draussen,
  // Kurz zusammenzucken, dann mit vollem Eifer weiter
  beiKnall({ wesen, eintrag }) {
    wesen.spieleEinlage('schreck');
    eintrag.glut = 1;
  },
});

/** Ein Klick auf Astronaut oder Rocky: Die Kamera geht mit. Noch ein Klick: wieder alles zeigen. */
let folgtGast = null;
function begleiteGast(id) {
  const schon = folgtGast === id;
  waehleWesen(null);
  if (schon) {
    bau.zeigeAlles();
    return;
  }
  folgtGast = id;
  const folge = () => {
    const p = rundgang.gaeste.get(id).gruppe.position;
    return { x: p.x, y: p.y + 0.9, z: 0 };
  };
  bau.fokussierePunkt(folge(), 8, folge);
}

// Schilder der Bewohner in der Kabine, nur bei offener Kabine zu sehen
const crewSchilder = new Map();
function aktualisiereCrew(subagenten, chef) {
  // Der echte Name sagt meist die Aufgabe, deshalb rückt er in die zweite Zeile
  const liste = subagenten.map((a) => ({ ...a, name: rufname(a), aktivitaet: [a.name, a.aktivitaet].filter(Boolean).join(': ') }));
  kabine.setzeCrew(liste, chef);
  gleicheSchilderAb(crewSchilder, kabine.crew, zeigeKabine);
  const aktiv = liste.filter((a) => a.zustand === 'arbeitet').length;
  hauptText = aktiv ? `${aktiv} ${aktiv === 1 ? 'Subagent arbeitet' : 'Subagenten arbeiten'}` : '';
  zeigeHauptText();
}
function zeigeHauptText() {
  if (!hauptSchild.labelEl.classList.contains('sendet')) hauptSchild.aufgabeEl.textContent = notfallText || hauptText;
}

let hauptText = '';
hauptSchild.aufgabeEl.textContent = hauptText;
hauptSchild.punktEl.classList.add('zustand-arbeitet');

function aktualisiereLabelElement(eintrag, helfer) {
  eintrag.nameEl.textContent = rufname(helfer);
  eintrag.labelEl.classList.toggle('sendet', Boolean(eintrag.liest));
  const pause = helfer.zustand === 'wartet' || helfer.zustand === 'gestoppt';
  eintrag.labelEl.classList.toggle('pause', pause);
  eintrag.labelEl.classList.toggle('mit-schirm', Boolean(eintrag.schirm?.gruppe.visible));
  eintrag.aufgabeEl.textContent = (eintrag.liest && `Liest: ${eintrag.liest}`) || arbeitsText(helfer) || ZUSTAND_TEXT[helfer.zustand] || '';
  eintrag.punktEl.className = `status-punkt zustand-${helfer.zustand || 'wartet'}`;
  eintrag.labelEl.classList.toggle('ausgewaehlt', ausgewaehlteId === helfer.id);
}

// Der Bildschirm steht am Arbeitsplatz und bleibt dort, auch wenn das Wesen unterwegs ist
function stelleSchirm(eintrag, helfer, platz) {
  const { schirm } = eintrag;
  schirm.gruppe.visible = helfer.zustand !== 'wartet' && helfer.zustand !== 'gestoppt' && eintrag.kammerId !== 'koordinator' && eintrag.kammerId !== 'garten';
  schirm.gruppe.position.set(platz.x, platz.y + 2.0 * platz.mass + (1 - platz.mass) * 0.5, -0.6);
  schirm.gruppe.scale.setScalar(platz.mass * 0.94);
  schirm.setze(rufname(helfer), arbeitsText(helfer), helfer.zustand);
}

function entferneWesen(id) {
  const eintrag = wesenMap.get(id);
  if (!eintrag) return;
  scene.remove(eintrag.wesen.gruppe);
  eintrag.wesen.entsorge();
  scene.remove(eintrag.schirm.gruppe);
  eintrag.schirm.entsorge();
  eintrag.labelEl.remove();
  wesenMap.delete(id);
  if (ausgewaehlteId === id) {
    waehleWesen(null);
  }
}

function entferneAlleSwarmWesen() {
  for (const id of Array.from(wesenMap.keys())) {
    entferneWesen(id);
  }
}

function zeigeLeerSchlaefer() {
  if (leerSchlaefer) return;
  const wesen = erstelleWesen({
    id: SCHLAEFER_ID,
    name: 'ruhendes-wesen',
    rolle: 'helfer',
    zustand: 'wartet',
    arbeitsArt: 'tippen',
  });
  const pos = bau.holeAnker('schlafhoehle', 0);
  wesen.setzePosition(pos);
  wesen.setzeZustand('wartet', 'tippen');
  scene.add(wesen.gruppe);
  leerSchlaefer = wesen;
}

function entferneLeerSchlaefer() {
  if (!leerSchlaefer) return;
  scene.remove(leerSchlaefer.gruppe);
  leerSchlaefer.entsorge();
  leerSchlaefer = null;
}

function bestimmeZielKammer(helfer) {
  if (helfer.rolle === 'koordinator') {
    return 'koordinator';
  }
  if (helfer.rolle === 'beobachter') return 'ausguck';
  if (helfer.zustand === 'wartet' || helfer.zustand === 'gestoppt') {
    // Bei vielen Helfern gibt es mehrere Schlafräume, jeder hat dort seinen festen
    const raeume = [...aktiveKammern.keys()].filter((id) => id.startsWith('schlafhoehle'));
    return raeume[[...helfer.id].reduce((s, z) => s + z.charCodeAt(0), 0) % raeume.length];
  }
  if (gartenGaeste.has(helfer.id)) return 'garten';
  return bau.holeRaumVon(helfer.id) || 'koordinator';
}

// Wer fertig ist, darf in den Garten. Zwei haben dort Platz und bleiben, bis sie wieder Arbeit bekommen.
const gartenGaeste = new Set();
function ladeInDenGarten(liste) {
  const fertig = liste.filter((h) => h.zustand === 'fertig' && h.rolle !== 'koordinator' && h.rolle !== 'beobachter').map((h) => h.id);
  for (const id of gartenGaeste) if (!fertig.includes(id)) gartenGaeste.delete(id);
  for (const id of fertig) if (gartenGaeste.size < 2) gartenGaeste.add(id);
}

// Wer arbeitet, läuft öfter zur Steinbank oder zu den Kristallen, holt etwas und geht zurück
let naechsterWeg = 3;
function planeWege() {
  if (bewegungReduziert) return;
  for (const e of wesenMap.values()) {
    if (e.graebtAb && gesamtZeit > e.graebtAb) {
      e.graebtAb = 0;
      e.wesen.spieleEinlage('graben');
    }
    if (!e.zurueckAb || gesamtZeit < e.zurueckAb) continue;
    e.zurueckAb = 0;
    // Hat es inzwischen einen neuen Raum oder Platz, ist es schon dorthin unterwegs
    if (e.wegVon === e.platz) e.wesen.laufePfad([bau.holeAnker(e.kammerId, e.slotIndex)], null, e.daten.zustand === 'arbeitet');
  }
  if (gesamtZeit < naechsterWeg) return;
  const frei = [...wesenMap.values()].filter((e) => e.daten.zustand === 'arbeitet' && !e.liest && !e.zurueckAb && !e.graebtAb
    && bau.holeBereich(e.kammerId) && ![...wesenMap.values()].some((a) => a.zurueckAb && a.kammerId === e.kammerId));
  naechsterWeg = gesamtZeit + Math.max(1.2, 6 / Math.max(1, frei.length));
  const e = frei.length && eineAus(frei);
  // Kommt gerade Astronaut oder Rocky in den Raum, bleiben alle an ihrem Platz
  if (!e || [...rundgang.gaeste.values()].some((g) => g.unterwegs && (g.raum === e.kammerId || g.hin === e.kammerId))) return;
  const raum = bau.holeRaum(e.kammerId);
  const start = e.wesen.gruppe.position.x;
  const andere = [...wesenMap.values()].filter((a) => a !== e && a.kammerId === e.kammerId).map((a) => a.wesen.gruppe.position.x);
  // Nur dorthin, wo niemand im Weg steht
  const seiten = [1, -1].filter((s) => {
    const ziel = raum.cx + s * raum.breite * 0.24;
    return !andere.some((x) => x > Math.min(start, ziel) - 1.4 && x < Math.max(start, ziel) + 1.4 && Math.abs(x - start) > Math.abs(x - ziel));
  });
  if (!seiten.length) return;
  const seite = seiten.length > 1 && Math.random() < 0.4 ? -1 : seiten[0];
  e.wegVon = e.platz;
  e.zurueckAb = gesamtZeit + 4.5;
  e.wesen.laufePfad([{ x: raum.cx + seite * raum.breite * 0.24, y: raum.floorY, z: 0.6 }], () => e.wesen.spieleEinlage(eineAus(['trommeln', 'gucken', 'kratzen']), seite));
}

// Wer nur zuschaut, bekommt Kino: Nach einer Weile ohne Maus und Tasten treten Schilder und Leisten zurück
let letzteEingabe = 0;
for (const art of ['pointermove', 'pointerdown', 'wheel', 'keydown']) {
  window.addEventListener(art, () => {
    letzteEingabe = gesamtZeit;
    document.body.classList.remove('kino');
    bau.setzeKino(false);
  }, { passive: true });
}
function pruefeKino() {
  if (gesamtZeit - letzteEingabe < 10 || ausgewaehlteId || aufgabentafel.offen()) return;
  document.body.classList.add('kino');
  bau.setzeKino(true);
}

let kapselnUnterwegs = 0;

/** Das Hauptschiff wirft eine Kapsel. Der Empfänger fängt sie und liest vor, danach gilt wieder sein echter Zustand. */
function schickeAuftrag(textKurz, an = null) {
  const chef = [...wesenMap.values()].find((e) => e.daten.rolle === 'koordinator');
  const leser = wesenMap.get(an) || chef;
  if (!leser) return;
  kapselnUnterwegs += 1;
  hauptSchild.aufgabeEl.textContent = 'schickt einen Auftrag';
  hauptSchild.labelEl.classList.add('sendet');
  const ziel = bau.holeAnker(leser.kammerId, leser.slotIndex);
  bau.werfeKapsel({ x: ziel.x, y: ziel.y + 1.2 }, () => {
    kapselnUnterwegs -= 1;
    if (!kapselnUnterwegs) {
      zeigeHauptText();
      hauptSchild.labelEl.classList.remove('sendet');
    }
    if (!wesenMap.has(leser.daten.id)) return;
    leser.liest = textKurz;
    leser.wesen.setzeZustand('arbeitet', 'tippen');
    if (!bewegungReduziert) leser.wesen.spieleEinlage('fangen');
    aktualisiereLabelElement(leser, leser.daten);
    window.clearTimeout(leser.liestBis);
    leser.liestBis = window.setTimeout(() => {
      leser.liest = null;
      leser.wesen.setzeZustand(leser.daten.zustand, leser.daten.arbeitsArt);
      aktualisiereLabelElement(leser, leser.daten);
    }, 8000);
  });
}

// Zwischendurch passiert etwas Lustiges: jonglieren, tanzen oder Faust an Faust mit dem Nachbarn
const FREIZEIT = ['jonglieren', 'tanzen', 'trommeln', 'gucken', 'strecken', 'niesen'];
const ZWISCHENDURCH = ['kratzen', 'strecken', 'gucken', 'niesen']; // bei der Arbeit nur kurz
const IM_SCHLAF = ['strecken', 'kratzen'];
const eineAus = (liste) => liste[Math.floor(Math.random() * liste.length)];
const festeEinlage = new URLSearchParams(window.location.search).get('einlage'); // zum Ansehen, z. B. ?einlage=tanzen
let naechsteEinlage = 4;
function planeEinlage() {
  if (bewegungReduziert || gesamtZeit < naechsteEinlage) return;
  // Meist wird ruhig gearbeitet, alle anderthalb Minuten ist kurz Quatschphase
  const quatsch = gesamtZeit % 90 > 76;
  naechsteEinlage = gesamtZeit + (quatsch ? Math.max(1, 2.5 - wesenMap.size * 0.05) : Math.max(2.2, 6 - wesenMap.size * 0.15));
  const wach = [...wesenMap.values()].filter((e) => !e.liest && !e.zurueckAb && !e.graebtAb && e.daten.zustand !== 'gestoppt');
  // Wer fertig ist, hat Freizeit und kommt öfter dran
  if (festeEinlage) return wach.forEach((e) => e.wesen.spieleEinlage(festeEinlage));
  const eins = eineAus([...wach, ...wach.filter((e) => e.daten.zustand === 'fertig')]);
  if (!eins) return;
  const { x, y } = eins.wesen.gruppe.position;
  const nachbar = wach.find((e) => e !== eins && e.kammerId === eins.kammerId && e.wesen.gruppe.position.y === y && Math.abs(e.wesen.gruppe.position.x - x) < 3);
  const schlaeft = (e) => e.daten.zustand === 'wartet';
  if (nachbar && !schlaeft(eins) && !schlaeft(nachbar) && Math.random() < 0.4) {
    const seite = Math.sign(nachbar.wesen.gruppe.position.x - x);
    eins.wesen.spieleEinlage('stupsen', seite);
    nachbar.wesen.spieleEinlage('stupsen', -seite);
    return;
  }
  const art = eineAus({ fertig: FREIZEIT, wartet: IM_SCHLAF }[eins.daten.zustand] ?? ZWISCHENDURCH);
  const seite = Math.random() < 0.5 ? 1 : -1;
  eins.wesen.spieleEinlage(art, seite);
  // Niest einer, schaut der Nachbar rüber
  if (nachbar && !schlaeft(nachbar) && art === 'niesen') nachbar.wesen.spieleEinlage('gucken', Math.sign(x - nachbar.wesen.gruppe.position.x));
}

// Draußen kommt ein Sturm: Alle halten sich fest. Fliegt etwas vorbei, schauen sie hinaus.
function reagiereAufEreignis({ art, neu, staerke }) {
  if (neu && art !== 'sturm') for (const e of wesenMap.values()) if (e.daten.zustand !== 'wartet' && Math.random() < 0.6) e.wesen.spieleEinlage('gucken', Math.random() < 0.5 ? 1 : -1);
  if (art !== 'sturm' || staerke < 0.6 || gesamtZeit < naechstesHalten) return;
  naechstesHalten = gesamtZeit + 7;
  for (const e of wesenMap.values()) e.wesen.spieleEinlage('festhalten');
}
// Angestrengte Arbeit glüht leicht, eine fertige Aufgabe gibt ein kleines Feuerwerk am Arbeitsplatz.
const effekte = erstelleEffekte(scene);
const zeige = new URLSearchParams(window.location.search).get('zeige'); // Vorschau: ?zeige=aura oder ?zeige=feuerwerk
function aktualisiereEffekte(dt) {
  const gluehende = [];
  for (const e of wesenMap.values()) {
    const { zustand, aktivitaet } = e.daten;
    const arbeitet = zustand === 'arbeitet';
    // Ein Erfolg: die Arbeit ist fertig oder auf der Pinnwand steht ein neues [done]
    const erfolge = e.daten.geschafft?.length || 0;
    const neuerErfolg = (e.zuletztGesehen === 'arbeitet' && zustand === 'fertig') || erfolge > (e.erfolge ?? erfolge);
    e.erfolge = erfolge;
    if (neuerErfolg && e.arbeitsplatz && gesamtZeit > (e.feiertBis || 0)) {
      e.feiertBis = gesamtZeit + 6;
      effekte.feuerwerk(e.arbeitsplatz.x, e.arbeitsplatz.y + 2.3);
    }
    e.glut = neueGlut(e.glut || 0, arbeitet, arbeitet && aktivitaet !== e.letzterSchritt, dt);
    e.letzterSchritt = aktivitaet;
    e.zuletztGesehen = zustand;
    if (zeige === 'aura' && arbeitet) e.glut = 1;
    if (arbeitet) e.arbeitsplatz = bau.holeAnker(e.kammerId, e.slotIndex);
    if (zeige === 'feuerwerk' && arbeitet && gesamtZeit % 3 < dt) effekte.feuerwerk(e.arbeitsplatz.x, e.arbeitsplatz.y + 2.3);
    if (e.glut > 0.02) gluehende.push({ x: e.wesen.gruppe.position.x, y: e.wesen.gruppe.position.y, mass: e.wesen.gruppe.scale.x, glut: e.glut });
  }
  // Rocky hat immer einen Hauch Aura. Schaut man ihn aus der Nähe an, lodert sie auf
  const rocky = rundgang.gaeste.get('__aufseher__');
  const { x, y, z } = rocky.gruppe.position;
  const nah = rocky.gruppe.visible && camera.position.z < 16 && Math.hypot(camera.position.x - x, camera.position.y - y - 0.9) < 2.5;
  rocky.aura += ((rocky.gruppe.visible ? (nah ? 0.8 : 0.25) : 0) - rocky.aura) * (1 - Math.exp(-dt * 2.5));
  if (rocky.aura > 0.02) gluehende.push({ x, y: y - 0.05, z: z - 0.35, mass: 0.68, glut: rocky.aura * 0.4 });
  effekte.aktualisiere(dt, gesamtZeit, gluehende);
  if (zeige === 'kapsel' && gesamtZeit > 5 && (gesamtZeit + 3) % 9 < dt) {
    const boot = bau.begleiter.schiffe.values().next().value;
    if (boot && gesamtZeit % 18 > 9) bau.werfeKapsel(bau.hauptschiff.position, () => {}, boot.gruppe.position);
    else if (boot) bau.werfeKapsel(boot.gruppe.position, () => {});
  }
  if (zeige === 'buddeln' && gesamtZeit > 3 && gesamtZeit % 8 < dt) bau.buddleAlles();
}

let naechstesHalten = 0;

// Geht etwas kaputt, schauen die Wesen im Raum hin. Ist es repariert oder kommt Besuch, freuen sie sich.
let notfallText = '';
let draussen = false; // der Astronaut repariert gerade etwas
function reagiereAufNotfall(n) {
  draussen = Boolean(n.unterwegs);
  if (n.text !== undefined && n.text !== notfallText) {
    notfallText = n.text;
    zeigeHauptText();
  }
  if (!n.neu && !n.geschafft) return;
  for (const e of wesenMap.values()) {
    if (e.kammerId === n.raumId && e.daten.zustand !== 'wartet') e.wesen.spieleEinlage(n.geschafft ? 'tanzen' : 'gucken');
  }
}

/** Neuer Platz: im selben Raum ein paar Schritte, sonst dort aus dem Boden auftauchen. */
function bringe(eintrag, ziel, gleicherRaum) {
  if (gleicherRaum && eintrag.wesen.gruppe.position.y === ziel.y) eintrag.wesen.laufePfad([ziel]);
  else eintrag.wesen.wechslePlatz(ziel);
}

function haengeZettel(eintrag, ereignis) {
  eintrag.wesen.spieleZettelAufhaengen(() => {
    bau.haengeZettelAuf({
      seq: ereignis.seq,
      absender: ereignis.helferId,
      textKurz: ereignis.textKurz || '',
    });
  });
}

// Erster Satz einer Nachricht, ohne Anreden, Marken und Code-Zeichen
function kurzeNachricht(text) {
  const rein = String(text || '').replace(/^(\s*@[\w-]+)+/, '').replace(/\[\w+\]|[`*#]/g, '').replace(/\s+/g, ' ').trim();
  return rein.length > 110 ? `${rein.slice(0, 110).replace(/\s+\S*$/, '')} …` : rein;
}

// Die Übersicht am Rand: wer hat welche Aufgabe und was passiert dort gerade. Ein Klick fliegt hin.
let listenStand = '';
function aktualisiereArbeitsliste(helferListe) {
  const zeilen = helferListe
    .filter((h) => h.zustand === 'arbeitet' || h.zustand === 'fertig')
    .sort((a, b) => (a.zustand > b.zustand) - (a.zustand < b.zustand))
    .map((h) => ({ id: h.id, name: rufname(h), zustand: h.zustand, aufgabe: h.aufgabeVoll || h.aufgabeKurz || '', gerade: h.zustand === 'arbeitet' ? h.aktivitaet || 'Denkt nach' : '✓ fertig' }));
  const stand = JSON.stringify(zeilen);
  if (stand === listenStand) return;
  listenStand = stand;
  const fokus = document.activeElement?.closest('#arbeitsliste') ? document.activeElement.dataset.id : null;
  const teil = (tag, klasse, text) => {
    const e = document.createElement(tag);
    e.className = klasse;
    e.textContent = text;
    return e;
  };
  arbeitslisteEl.replaceChildren(...zeilen.map((z) => {
    const knopf = teil('button', 'crew-zeile', '');
    knopf.type = 'button';
    knopf.dataset.id = z.id;
    knopf.title = z.aufgabe;
    knopf.append(teil('span', `status-punkt zustand-${z.zustand}`, ''), teil('b', '', z.name), teil('span', 'crew-gerade', z.gerade));
    if (z.aufgabe !== z.name) knopf.append(teil('span', 'crew-aufgabe', z.aufgabe));
    knopf.addEventListener('click', () => waehleWesen(z.id));
    const li = document.createElement('li');
    li.append(knopf);
    return li;
  }));
  if (fokus) [...arbeitslisteEl.querySelectorAll('button')].find((b) => b.dataset.id === fokus)?.focus({ preventScroll: true });
}

/** Was jemand in diesem Moment tut, für die Karte nach einem Klick. */
function geradeText({ daten, liest }) {
  if (liest) return `Liest: ${liest}`;
  if (daten.zustand === 'arbeitet') return daten.aktivitaet || 'Denkt nach';
  return { wartet: 'Schläft und wartet auf eine Nachricht', fertig: 'Fertig, macht Pause' }[daten.zustand] || 'Angehalten';
}

function vorWieLange(zeit) {
  const s = Math.round((Date.now() - zeit) / 1000);
  return s < 60 ? `vor ${s} s` : `vor ${Math.round(s / 60)} min`;
}

/** Merkt sich die letzten Arbeitsschritte, der neueste steht vorn. */
function merkeSchritt(eintrag, helfer) {
  eintrag.schritte ??= [];
  if (helfer.zustand !== 'arbeitet' || !helfer.aktivitaet || eintrag.schritte[0]?.text === helfer.aktivitaet) return;
  eintrag.schritte.unshift({ text: helfer.aktivitaet, zeit: Date.now() });
  eintrag.schritte.length = Math.min(eintrag.schritte.length, 5);
}

function fuelleListe(wrap, liste, texte) {
  wrap.classList.toggle('verborgen', !texte.length);
  liste.replaceChildren(...texte.map((t) => {
    const li = document.createElement('li');
    li.textContent = t;
    return li;
  }));
}

// Detail-Karte befüllen (ausschließlich textContent)
function aktualisiereDetailKarte() {
  if (!ausgewaehlteId) {
    detailKarteEl.classList.add('verborgen');
    return;
  }
  const eintrag = wesenMap.get(ausgewaehlteId);
  if (!eintrag) {
    detailKarteEl.classList.add('verborgen');
    return;
  }
  const helfer = eintrag.daten;
  detailKarteEl.classList.remove('verborgen');

  detailNameEl.textContent = `${rufname(helfer)} · ${helfer.name || helfer.id}`;

  const zustand = helfer.zustand || 'wartet';
  detailZustandEl.textContent = ZUSTAND_TEXT[zustand] || zustand;
  detailZustandEl.className = `badge zustand-${zustand}`;

  const raumKammer = aktiveKammern.get(eintrag.kammerId);
  detailRaumEl.textContent =
    RAUM_NAMEN[eintrag.kammerId] ||
    (raumKammer && raumKammer.titel) ||
    'Kommandoraum';

  if (helfer.modell) {
    detailModellWrapEl.classList.remove('verborgen');
    detailModellEl.textContent = helfer.modell;
  } else {
    detailModellWrapEl.classList.add('verborgen');
    detailModellEl.textContent = '';
  }

  detailAufgabeEl.textContent = arbeitsText(helfer) || 'Keine Aufgabe hinterlegt.';

  const zuletzt = (helfer.letzteNachrichten || []).find((n) => n.absender === helfer.id);
  detailZuletztWrapEl.classList.toggle('verborgen', !zuletzt);
  detailZuletztEl.textContent = zuletzt ? kurzeNachricht(zuletzt.text) : '';

  detailAktivitaetEl.textContent = geradeText(eintrag);
  const davor = (eintrag.schritte || []).filter((s) => s.text !== helfer.aktivitaet || zustand !== 'arbeitet').slice(0, 3);
  fuelleListe(detailSchritteWrapEl, detailSchritteEl, davor.map((s) => `${s.text} · ${vorWieLange(s.zeit)}`));
  fuelleListe(detailGeschafftWrapEl, detailGeschafftEl, (helfer.geschafft || []).slice(-3).reverse());

  // Pinnwand-Einträge sauber über DOM-Knoten + textContent
  while (detailNachrichtenEl.firstChild) {
    detailNachrichtenEl.removeChild(detailNachrichtenEl.firstChild);
  }

  const eintraege = Array.isArray(helfer.letzteNachrichten) ? helfer.letzteNachrichten : [];
  if (eintraege.length === 0) {
    detailNachrichtenLeerEl.classList.remove('verborgen');
  } else {
    detailNachrichtenLeerEl.classList.add('verborgen');
    for (const nachricht of eintraege) {
      const li = document.createElement('li');
      li.className = 'nachricht-eintrag';

      const meta = document.createElement('div');
      meta.className = 'nachricht-meta';

      const absender = document.createElement('span');
      absender.className = 'nachricht-absender';
      absender.textContent = nachricht.absender || 'unbekannt';

      const zeit = document.createElement('span');
      zeit.textContent = nachricht.zeit || '';

      meta.appendChild(absender);
      meta.appendChild(zeit);

      const textP = document.createElement('p');
      textP.className = 'nachricht-text';
      textP.textContent = nachricht.text || '';

      li.appendChild(meta);
      li.appendChild(textP);
      detailNachrichtenEl.appendChild(li);
    }
  }
}

function waehleWesen(helferId) {
  folgtGast = null;
  // Nochmal auf dasselbe Wesen: Auswahl wieder aus
  if (helferId && helferId === ausgewaehlteId) {
    helferId = null;
    bau.zeigeAlles();
  }
  ausgewaehlteId = helferId || null;

  for (const [id, eintrag] of wesenMap.entries()) {
    const aktiv = id === ausgewaehlteId;
    eintrag.wesen.setzeHervorgehoben(aktiv);
    eintrag.labelEl.classList.toggle('ausgewaehlt', aktiv);
  }

  if (ausgewaehlteId && wesenMap.has(ausgewaehlteId)) {
    const pos = wesenMap.get(ausgewaehlteId).wesen.gruppe.position;
    const istSchmal = window.innerWidth <= 560;
    // Die Karte rechts soll das Wesen nicht verdecken
    const proPixel = (2 * 10.2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / window.innerHeight;
    bau.fokussierePunkt({
      x: istSchmal ? pos.x : pos.x + 150 * proPixel,
      y: istSchmal ? pos.y - 1.05 : pos.y + 0.4,
      z: pos.z,
    });
  }

  aktualisiereDetailKarte();
}

function aktualisiereKopfzeile(daten) {
  if (!daten || !daten.aktiv) {
    titelEl.textContent = 'Hail Mary';
    statusLeisteEl.textContent = 'Ruhemodus';
    return;
  }
  titelEl.textContent = (daten.schwarm && daten.schwarm.titel) ? daten.schwarm.titel : 'Hail Mary';

  const zaehler = { arbeitet: 0, wartet: 0, fertig: 0, gestoppt: 0 };
  for (const h of daten.helfer || []) {
    if (Object.prototype.hasOwnProperty.call(zaehler, h.zustand)) {
      zaehler[h.zustand] += 1;
    }
  }
  const teile = [];
  if (zaehler.arbeitet > 0) teile.push(`${zaehler.arbeitet} aktiv`);
  if (zaehler.wartet > 0) teile.push(`${zaehler.wartet} warten`);
  if (zaehler.fertig > 0) teile.push(`${zaehler.fertig} fertig`);
  if (zaehler.gestoppt > 0) teile.push(`${zaehler.gestoppt} gestoppt`);
  const erfolge = (daten.helfer || []).reduce((s, h) => s + (h.geschafft?.length || 0), 0);
  if (erfolge) teile.push(`★ ${erfolge} geschafft`);
  statusLeisteEl.textContent = teile.join(' · ') || 'Keine Helfer';
}

function verarbeiteZustand(daten) {
  letzterZustand = daten;
  versteckeFehler();
  aktualisiereKopfzeile(daten);
  aufgabentafel.setze(daten);
  aktualisiereBegleiter(Array.isArray(daten.nachbarn) ? daten.nachbarn : [], daten.funk);
  aktualisiereCrew(Array.isArray(daten.subagenten) ? daten.subagenten : [], daten.helfer?.find((h) => h.rolle === 'koordinator'));

  // Leer-Zustand
  if (!daten.aktiv) {
    waehleWesen(null);
    entferneAlleSwarmWesen();
    aktualisiereArbeitsliste([]);

    const leer = bau.aktualisiereLayout([]);
    if (leer !== aktiveKammern) bau.zeigeAlles();
    aktiveKammern = leer;

    zeigeLeerSchlaefer();
    leerTextEl.textContent = daten.leerText || 'Tippe /swarm, dann geht es los.';
    leerBannerEl.classList.remove('verborgen');
    return;
  }

  // Aktiver Swarm
  leerBannerEl.classList.add('verborgen');
  entferneLeerSchlaefer();

  const helferListe = Array.isArray(daten.helfer) ? daten.helfer.slice(0, MAX_WESEN) : [];
  // Räume nur für Teams mit Leuten. Die Wache sitzt im Ausguck und braucht keinen eigenen.
  const ohneRaum = new Set(helferListe.filter((h) => h.rolle === 'beobachter' || h.rolle === 'koordinator').map((h) => h.id));
  const aufgaben = Object.fromEntries(helferListe.map((h) => [h.id, h.aufgabeVoll]));
  const gruppen = (Array.isArray(daten.gruppen) ? daten.gruppen : [])
    .map((g) => ({ ...g, aufgaben, helferIds: (g.helferIds || []).filter((id) => !ohneRaum.has(id)) }))
    .filter((g) => g.helferIds.length);
  const kammern = bau.aktualisiereLayout(gruppen);
  const layoutGeaendert = kammern !== aktiveKammern;
  aktiveKammern = kammern;
  ladeInDenGarten(helferListe);
  const aktuelleIds = new Set(helferListe.map((h) => h.id));

  for (const id of Array.from(wesenMap.keys())) {
    if (!aktuelleIds.has(id)) {
      entferneWesen(id);
    }
  }

  // Zielkammern und Slot-Indizes pro Kammer berechnen
  const kammerZaehler = new Map();
  const ziele = new Map();
  for (const helfer of helferListe) {
    const kammerId = bestimmeZielKammer(helfer);
    const slotIndex = kammerZaehler.get(kammerId) || 0;
    kammerZaehler.set(kammerId, slotIndex + 1);
    ziele.set(helfer.id, { kammerId, slotIndex });
  }
  bau.setzeBelegung(kammerZaehler);
  aktualisiereArbeitsliste(helferListe);

  for (const helfer of helferListe) {
    const { kammerId, slotIndex } = ziele.get(helfer.id);
    const zielPos = bau.holeAnker(kammerId, slotIndex);
    let eintrag = wesenMap.get(helfer.id);

    if (!eintrag) {
      const wesen = erstelleWesen(helfer);
      scene.add(wesen.gruppe);
      wesen.setzeGroesse(zielPos.mass);
      wesen.starteAuftauchen(zielPos);
      wesen.setzeZustand(helfer.zustand, helfer.arbeitsArt);

      const labelTeile = erstelleLabelElement(helfer);
      eintrag = {
        wesen,
        daten: helfer,
        ...labelTeile,
        schirm: erstelleTafel(),
        kammerId,
        slotIndex,
        platz: `${zielPos.x}|${zielPos.y}`,
      };
      scene.add(eintrag.schirm.gruppe);
      wesenMap.set(helfer.id, eintrag);
      stelleSchirm(eintrag, helfer, zielPos);
      aktualisiereLabelElement(eintrag, helfer);
    } else {
      const gleicherRaum = eintrag.kammerId === kammerId && !layoutGeaendert;
      const platzGewechselt = eintrag.platz !== `${zielPos.x}|${zielPos.y}`;
      eintrag.platz = `${zielPos.x}|${zielPos.y}`;
      eintrag.wesen.setzeGroesse(zielPos.mass);
      eintrag.daten = helfer;
      eintrag.kammerId = kammerId;
      eintrag.slotIndex = slotIndex;
      stelleSchirm(eintrag, helfer, zielPos);
      aktualisiereLabelElement(eintrag, helfer);

      if (!eintrag.liest) eintrag.wesen.setzeZustand(helfer.zustand, helfer.arbeitsArt);
      if (platzGewechselt) bringe(eintrag, zielPos, gleicherRaum);
    }
  }

  for (const e of wesenMap.values()) {
    e.wesen.setzeBereich(bau.holeBereich(e.kammerId));
    merkeSchritt(e, e.daten);
    // In einem neuen Raum graben sie mit, sobald sie aufgetaucht sind
    if (layoutGeaendert && bau.wirdGebuddelt(e.kammerId)) e.graebtAb = gesamtZeit + 2;
  }
  if (spar) setzeEinfacheMaterialien(scene, true); // auch für neue Räume und Wesen

  // Bereits vorhandene Pinnwand-Zettel beim ersten Laden anheften
  if (!initialZettelAufgehaengt && Array.isArray(daten.nachrichten)) {
    const letzteFuenf = daten.nachrichten.slice(-5);
    for (const n of letzteFuenf) {
      bau.haengeZettelAuf({
        seq: n.seq,
        absender: n.absender,
        textKurz: (n.text || '').slice(0, 48),
      });
    }
    initialZettelAufgehaengt = true;
  }

  // Neuer Auftrag vom Nutzer: Das Hauptschiff schickt eine Kapsel zum Kommandoraum
  if (istNeuerAuftrag(daten)) schickeAuftrag(daten.auftrag.textKurz);
  // Befehl der Hauptsitzung an einen Helfer: Die Kapsel fliegt direkt zu ihm
  for (const b of holeNeueBefehle(daten)) schickeAuftrag(b.textKurz, b.an);

  // Pinnwand-Ereignis erkennen
  const ereignis = daten.ereignis;
  if (ereignis && ereignis.typ === 'pinnwand' && typeof ereignis.seq === 'number') {
    if (letzteEreignisSeq === null) {
      letzteEreignisSeq = ereignis.seq;
    } else if (ereignis.seq > letzteEreignisSeq) {
      letzteEreignisSeq = ereignis.seq;
      const eintrag = wesenMap.get(ereignis.helferId);
      if (eintrag) {
        haengeZettel(eintrag, ereignis);
      } else {
        bau.haengeZettelAuf({
          seq: ereignis.seq,
          absender: ereignis.helferId,
          textKurz: ereignis.textKurz || '',
        });
      }
    }
  } else if (letzteEreignisSeq === null) {
    letzteEreignisSeq = 0;
  }

  if (ausgewaehlteId) {
    aktualisiereDetailKarte();
  }
}

// Klick & Doppelklick auf Canvas (Raycasting auf Wesen)
let zeigerStart = null;

canvas.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0) return;
  zeigerStart = { x: ev.clientX, y: ev.clientY };
});

canvas.addEventListener('pointerup', (ev) => {
  if (!zeigerStart || ev.button !== 0) return;
  const dx = ev.clientX - zeigerStart.x;
  const dy = ev.clientY - zeigerStart.y;
  zeigerStart = null;
  if (Math.hypot(dx, dy) > 6) return;

  const rect = canvas.getBoundingClientRect();
  zeigerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  zeigerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(zeigerNdc, camera);
  const gruppen = [];
  for (const eintrag of wesenMap.values()) {
    gruppen.push(eintrag.wesen.gruppe);
  }
  const treffer = raycaster.intersectObjects(gruppen, true);

  let gefundeneId = null;
  for (const hit of treffer) {
    let obj = hit.object;
    while (obj) {
      if (obj.userData && obj.userData.helferId) {
        gefundeneId = obj.userData.helferId;
        break;
      }
      obj = obj.parent;
    }
    if (gefundeneId) break;
  }

  if (gefundeneId) {
    waehleWesen(gefundeneId);
  } else if (raycaster.intersectObject(bau.hauptschiff, true).length) {
    waehleWesen(null);
    zeigeKabine();
  } else {
    const { origin, direction } = raycaster.ray;
    const weit = -origin.z / direction.z;
    const raum = tafelRaumBei(origin.x + direction.x * weit, origin.y + direction.y * weit);
    if (raum) {
      waehleWesen(null);
      bau.fokussierePunkt({ x: raum.cx, y: raum.cy - 0.45 });
    }
  }
});

canvas.addEventListener('dblclick', () => {
  waehleWesen(null);
});

const aufgabentafel = erstelleAufgabentafel(document.getElementById('aufgabentafel'), { beiKlick: waehleWesen, beiZu: () => bau.zeigeAlles() });
document.getElementById('btn-aufgaben').addEventListener('click', () => aufgabentafel.schalte());

/** Der Raum mit der Aufgabentafel, wenn der Punkt (Ebene des Schiffs) darin liegt. */
function tafelRaumBei(x, y) {
  const r = bau.holeRaum('pinnwand');
  return r && Math.abs(x - r.cx) < r.breite / 2 && Math.abs(y - r.cy) < r.hoehe / 2 + 0.4 ? r : null;
}

/** Nah herangezoomt und der Raum liegt gut im Bild. Er muss nicht genau in der Mitte sein, gezoomt wird zum Mauszeiger. */
function istNahAnTafel() {
  const { x, y, z } = camera.position;
  const r = bau.holeRaum('pinnwand');
  if (!r || z > 17) return false;
  const halb = z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.7;
  return Math.abs(r.cx - x) < Math.min(halb * camera.aspect, r.breite * 0.8) && Math.abs(r.cy - y) < halb;
}

btnAllesEl.addEventListener('click', () => {
  waehleWesen(null);
  bau.zeigeAlles();
});

detailSchliessenEl.addEventListener('click', () => {
  waehleWesen(null);
});

window.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && aufgabentafel.offen()) aufgabentafel.schliesseVonHand();
  else if (ev.key === 'Escape' && ausgewaehlteId) {
    waehleWesen(null);
    bau.zeigeAlles();
  }
});

// 2D-Labels auf Bildschirmpositionen projizieren (mit Überlappungs-Vermeidung)
function aktualisiereLabels() {
  const breite = window.innerWidth;
  const hoehe = window.innerHeight;
  const istSchmal = breite <= 560;
  const minY = istSchmal ? 62 : 56;
  const maxY = istSchmal && ausgewaehlteId ? Math.max(minY + 40, hoehe * 0.6) : hoehe - 18;
  const abstandX = 6;
  const abstandY = 4;

  // In der Gesamtansicht nur Namen zeigen, damit die Schilder die Wesen nicht verdecken.
  labelsLayer.classList.toggle('nah', camera.position.z < 15);
  labelsLayer.classList.toggle('weit', bau.istWeit());
  // Großes Schiff von weitem: erst nur Namen, dann nur noch Punkte. Beim Reinzoomen kommt alles wieder.
  labelsLayer.classList.toggle('kompakt', camera.position.z > (wesenMap.size > 10 ? 24 : 34));
  labelsLayer.classList.toggle('punkte', camera.position.z > (wesenMap.size > 16 ? 32 : 48));

  const sichtbarListe = [];

  for (const eintrag of wesenMap.values()) {
    eintrag.wesen.holeKopfPosition(tmpKopfPos);
    // Von weitem steht der Name über dem Bildschirm statt darauf
    if (camera.position.z >= 15 && eintrag.schirm.gruppe.visible) tmpKopfPos.y = Math.max(tmpKopfPos.y, eintrag.schirm.gruppe.position.y + 0.62 * eintrag.schirm.gruppe.scale.y);
    if (eintrag.daten.rolle === 'koordinator') tmpKopfPos.y += 1.1; // sonst verdeckt es die Tafeln im Kommandoraum
    tmpKopfPos.project(camera);

    const sichtbar =
      tmpKopfPos.z >= -1 &&
      tmpKopfPos.z <= 1 &&
      tmpKopfPos.x >= -1.12 &&
      tmpKopfPos.x <= 1.12 &&
      tmpKopfPos.y >= -1.12 &&
      tmpKopfPos.y <= 1.12;

    if (!sichtbar) {
      eintrag.labelEl.style.display = 'none';
      continue;
    }

    eintrag.labelEl.style.display = '';
    const w = eintrag.labelEl.offsetWidth || (istSchmal ? 78 : 136);
    const h = eintrag.labelEl.offsetHeight || (istSchmal ? 22 : 36);
    const randX = Math.max(w * 0.5 + 6, 44);

    const ankerX = Math.max(randX, Math.min(breite - randX, (tmpKopfPos.x * 0.5 + 0.5) * breite));
    const ankerY = Math.max(minY + h, Math.min(maxY, (-tmpKopfPos.y * 0.5 + 0.5) * hoehe - 8));

    sichtbarListe.push({
      eintrag,
      x: ankerX,
      y: ankerY,
      ankerX,
      ankerY,
      w,
      h,
      randX,
    });
  }

  tmpKopfPos.copy(bau.hauptschiff.position);
  tmpKopfPos.x += 7.2; // rechts daneben im Spalt, sonst verdeckt es die Höhlen darunter
  tmpKopfPos.project(camera);
  const schildSichtbar = Math.abs(tmpKopfPos.x) < 1.05 && Math.abs(tmpKopfPos.y) < 1.05;
  hauptSchild.labelEl.style.display = schildSichtbar && !kabine.istOffen() ? '' : 'none';
  hauptSchild.labelEl.style.transform =
    `translate(${((tmpKopfPos.x * 0.5 + 0.5) * breite).toFixed(1)}px, ${((-tmpKopfPos.y * 0.5 + 0.5) * hoehe).toFixed(1)}px) translate(0, -50%)`;

  for (const [id, schild] of crewSchilder) {
    const { gruppe } = kabine.crew.get(id).wesen;
    const da = kabine.istOffen() && gruppe.visible;
    schild.labelEl.style.display = da ? '' : 'none';
    if (!da) continue;
    const oben = gruppe.position.y > 0;
    gruppe.parent.localToWorld(tmpKopfPos.copy(gruppe.position).setY(gruppe.position.y + (oben ? 2.7 : -0.5))).project(camera);
    schild.labelEl.style.transform =
      `translate(${((tmpKopfPos.x * 0.5 + 0.5) * breite).toFixed(1)}px, ${Math.max(oben ? 62 : 0, (-tmpKopfPos.y * 0.5 + 0.5) * hoehe).toFixed(1)}px) translate(-50%, ${oben ? -100 : 0}%)`;
  }

  // Nur aus der Nähe, von weitem stünden die Schilder den anderen im Weg
  gleicheSchilderAb(rundgangSchilder, rundgang.gaeste, begleiteGast);
  for (const [id, schild] of rundgangSchilder) {
    const { gruppe, unterwegs } = rundgang.gaeste.get(id);
    tmpKopfPos.copy(gruppe.position);
    tmpKopfPos.y += 1.5;
    tmpKopfPos.project(camera);
    const da = unterwegs && camera.position.z < 22 && Math.abs(tmpKopfPos.x) < 1 && Math.abs(tmpKopfPos.y) < 1;
    schild.labelEl.style.display = da ? '' : 'none';
    schild.labelEl.style.transform = `translate(${((tmpKopfPos.x * 0.5 + 0.5) * breite).toFixed(1)}px, ${((-tmpKopfPos.y * 0.5 + 0.5) * hoehe).toFixed(1)}px) translate(-50%, -100%)`;
  }
  gleicheSchilderAb(bootSchilder, bau.begleiter.schiffe, zeigeBoot);
  for (const [id, schild] of bootSchilder) {
    tmpKopfPos.copy(bau.begleiter.schiffe.get(id).gruppe.position);
    tmpKopfPos.y += 4;
    tmpKopfPos.project(camera);
    const da = !kabine.istOffen() && Math.abs(tmpKopfPos.x) < 1.05 && Math.abs(tmpKopfPos.y) < 1.05;
    schild.labelEl.style.display = da ? '' : 'none';
    schild.labelEl.style.transform = `translate(${((tmpKopfPos.x * 0.5 + 0.5) * breite).toFixed(1)}px, ${((-tmpKopfPos.y * 0.5 + 0.5) * hoehe).toFixed(1)}px) translate(-50%, -100%)`;
  }

  // Feste Reihenfolge nach Name: Das Atmen der Wesen darf die Schilder nicht umsortieren.
  sichtbarListe.sort((a, b) => (a.eintrag.daten.id < b.eintrag.daten.id ? -1 : 1));

  // Einfache iterative 2D-Entflechtung (bis zu 6 Durchläufe)
  for (let runde = 0; runde < 6; runde += 1) {
    let verschoben = false;
    for (let i = 0; i < sichtbarListe.length; i += 1) {
      for (let j = i + 1; j < sichtbarListe.length; j += 1) {
        const a = sichtbarListe[i];
        const b = sichtbarListe[j];
        const minAbstandX = (a.w + b.w) * 0.5 + abstandX;
        const minAbstandY = (a.h + b.h) * 0.5 + abstandY;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const ueberlappX = minAbstandX - Math.abs(dx);
        const ueberlappY = minAbstandY - Math.abs(dy);

        if (ueberlappX > 0 && ueberlappY > 0) {
          verschoben = true;
          // Lieber vertikal stapeln, wenn horizontal kaum Platz oder starker X-Überlapp
          if (ueberlappY <= ueberlappX * 0.85) {
            const schubY = ueberlappY * 0.5 + 1;
            if (dy >= -12) {
              a.y -= schubY;
              b.y += schubY;
            } else {
              a.y += schubY;
              b.y -= schubY;
            }
          } else {
            const schubX = Math.min(ueberlappX * 0.5 + 1, 28);
            const richtung = dx >= 0 ? 1 : -1;
            a.x -= richtung * schubX;
            b.x += richtung * schubX;
          }

          a.x = Math.max(a.randX, Math.min(breite - a.randX, a.x));
          b.x = Math.max(b.randX, Math.min(breite - b.randX, b.x));
          a.y = Math.max(minY + a.h, Math.min(maxY, a.y));
          b.y = Math.max(minY + b.h, Math.min(maxY, b.y));
        }
      }
    }
    if (!verschoben) break;
  }

  for (const item of sichtbarListe) {
    // Nur den Versatz weich nachziehen, das Schild selbst klebt am Wesen.
    const e = item.eintrag;
    e.versatzX = (e.versatzX ?? item.x - item.ankerX) * 0.85 + (item.x - item.ankerX) * 0.15;
    e.versatzY = (e.versatzY ?? item.y - item.ankerY) * 0.85 + (item.y - item.ankerY) * 0.15;
    item.x = item.ankerX + e.versatzX;
    item.y = item.ankerY + e.versatzY;
    item.eintrag.labelEl.style.transform =
      `translate(${item.x.toFixed(1)}px, ${item.y.toFixed(1)}px) translate(-50%, -100%)`;
  }
}

// Polling (pausiert wenn Fenster nicht sichtbar)
let pollTimer = null;
let pollAktiv = false;

async function ladeZustand() {
  if (document.hidden || pollAktiv) return;
  pollAktiv = true;
  try {
    // In Antigravity gibt die Brücke (preload.js) die Anmeldung mit, sonst antwortet das Gateway mit 401.
    const hole = window.sidecar?.fetch ?? fetch;
    const antwort = await hole(baueApiUrl(), { cache: 'no-store' });
    if (!antwort.ok) {
      throw new Error(`HTTP ${antwort.status}`);
    }
    const daten = await antwort.json();
    verarbeiteZustand(daten);
  } catch (err) {
    if (!letzterZustand) {
      zeigeFehler('Verbindung zum Hail-Mary-Server wird aufgebaut …');
    }
  } finally {
    pollAktiv = false;
  }
}

function startePolling() {
  if (pollTimer !== null) return;
  ladeZustand();
  pollTimer = window.setInterval(ladeZustand, POLL_INTERVALL_MS);
}

function stoppePolling() {
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}

// Bei sehr vielen Helfern bewegt sich, wer winzig oder nicht im Bild ist, nur in jedem dritten Bild
const VIELE = 40;
let bildNr = 0;
function bewegeWesen(dt) {
  bildNr += 1;
  const halbeHoehe = camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) + 3;
  const halbeBreite = halbeHoehe * camera.aspect;
  let i = 0;
  for (const e of wesenMap.values()) {
    i += 1;
    const { x, y } = e.wesen.gruppe.position;
    const nebenbei = wesenMap.size > VIELE
      && (camera.position.z > 60 || Math.abs(x - camera.position.x) > halbeBreite || Math.abs(y - camera.position.y) > halbeHoehe);
    e.schirm.aktualisiere(gesamtZeit, bewegungReduziert, nebenbei);
    e.offeneZeit = (e.offeneZeit || 0) + dt;
    if (nebenbei && (bildNr + i) % 3) continue;
    e.wesen.aktualisiere(e.offeneZeit, gesamtZeit, bewegungReduziert);
    e.offeneZeit = 0;
  }
}

// Render-Loop: pausiert wenn document.hidden
let rafId = null;
let letzterFrameMs = 0;
let gesamtZeit = 0;

function schleife(jetztMs) {
  rafId = null;
  if (document.hidden) return;
  rafId = window.requestAnimationFrame(schleife);

  if (letzterFrameMs === 0) {
    letzterFrameMs = jetztMs;
  }
  const deltaMs = jetztMs - letzterFrameMs;
  if (deltaMs < (spar === 2 ? 30 : MIN_FRAME_ABSTAND_MS)) {
    return;
  }
  letzterFrameMs = jetztMs;
  // Beim Laden ruckelt es immer kurz, das zählt nicht
  const neueStufe = gesamtZeit > 3 ? tempoRegler(deltaMs) : null;
  if (neueStufe) setzeStufe(neueStufe);

  const dt = Math.min(deltaMs / 1000, 0.1);
  gesamtZeit += dt;

  bau.aktualisiere(dt, gesamtZeit, bewegungReduziert);
  kabine.aktualisiere(dt, gesamtZeit, bewegungReduziert, camera);
  const ereignis = bau.holeEreignis();
  if (ereignis.art === 'sturm' && ereignis.staerke > 0.3) naechsteEinlage = gesamtZeit + 2;
  reagiereAufEreignis(ereignis);
  const notfall = bau.holeNotfall();
  reagiereAufNotfall(notfall);
  menue.aktualisiere(ereignis, notfall, rundgang.rockyGerufen());
  if (!bewegungReduziert) aktualisiereEffekte(dt);
  rundgang.aktualisiere(dt, gesamtZeit, bewegungReduziert);
  const [mensch, aufseher] = rundgang.gaeste.values();
  if (draussen && mensch.unterwegs) rundgang.astronautWeg();
  kabine.setzeUnterwegs(draussen || mensch.unterwegs, aufseher.unterwegs);
  planeEinlage();
  planeWege();
  pruefeKino();
  aufgabentafel.pruefe(!ausgewaehlteId && !kabine.istOffen() && istNahAnTafel());
  bewegeWesen(dt);
  if (leerSchlaefer) {
    leerSchlaefer.aktualisiere(dt, gesamtZeit, bewegungReduziert);
  }

  renderer.render(scene, camera);
  aktualisiereLabels();
}

function starteRenderLoop() {
  if (rafId !== null || document.hidden) return;
  letzterFrameMs = 0;
  rafId = window.requestAnimationFrame(schleife);
}

function stoppeRenderLoop() {
  if (rafId !== null) {
    window.cancelAnimationFrame(rafId);
    rafId = null;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stoppeRenderLoop();
    stoppePolling();
  } else {
    startePolling();
    starteRenderLoop();
  }
});

window.addEventListener('beforeunload', () => {
  stoppeRenderLoop();
  stoppePolling();
  entferneAlleSwarmWesen();
  entferneLeerSchlaefer();
  rundgang.entsorge();
  bau.entsorge();
  renderer.dispose();
});

// Start
if (!document.hidden) {
  startePolling();
  starteRenderLoop();
}
