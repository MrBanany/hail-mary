import * as THREE from './vendor/three.module.min.js';
import { erstelleAstronaut } from './astronaut.mjs';
import { scheinBild } from './kabine.mjs';
import { erstelleWesen } from './wesen.mjs';

// Ab und zu verlassen Astronaut und Rocky das Hauptschiff und gehen durch die Station: durch die Gänge,
// in den Lichtröhren von Etage zu Etage, von Raum zu Raum. Der Astronaut schaut den Helfern zu und winkt,
// Rocky ist der Aufseher und lässt seine kleine Peitsche knallen.

const VORN = 1.15; // Gehweg vor den Händen der Wesen
const LIFT_Z = -0.95;
const GEHEN = 1.05;
const SCHWEBEN = 2;
const RAEUME = 5; // so viele Räume pro Runde
const HIEB_S = 2.6;
const WELLE_S = 0.24; // so lange läuft die Welle bis zur Spitze
const KNALL_S = 1.32 + WELLE_S;
const GLIEDER = 30;
const GLIED = 0.052;
const FUNKEN = 12;

/** Raumfolge von a nach b über Gänge und Röhren, ohne a. null, wenn es keinen Weg gibt. */
export function findeWeg({ verbindungen }, a, b) {
  const her = new Map([[a, null]]);
  for (const id of her.keys()) {
    if (id === b) break;
    for (const v of verbindungen) {
      const n = v.von === id ? v.nach : v.nach === id ? v.von : null;
      if (n && !her.has(n)) her.set(n, id);
    }
  }
  if (!her.has(b)) return null;
  const weg = [];
  for (let id = b; id !== a; id = her.get(id)) weg.unshift(id);
  return weg;
}

/** Wo die Person gerade wirklich steht. */
const ortVon = (person) => person.wesen.gruppe?.position.x ?? person.x;
const heimVon = (person) => person.heim ?? person.x;

/** Ein Platz neben der Person, an dem sonst niemand steht. */
export function freierPlatz(r, person, alle) {
  const p = heimVon(person);
  let [bester, punkte] = [r.cx, -Infinity];
  for (let x = r.cx - r.breite * 0.46; x <= r.cx + r.breite * 0.46; x += 0.15) {
    const luft = Math.min(...alle.flatMap((l) => [Math.abs(ortVon(l) - x), Math.abs(heimVon(l) - x)]));
    const wert = Math.min(luft, 1.6) * 3 - Math.abs(Math.abs(x - p) - 1.6);
    if (wert > punkte) [bester, punkte] = [x, wert];
  }
  return bester;
}

/** Wegpunkte von Raum zu Raum. schwebt: in der Lichtröhre oder im freien Raum. */
function punkteNach(plan, von, nach, zielX) {
  const raum = (id) => plan.raeume.find((r) => r.id === id);
  const v = plan.verbindungen.find((q) => (q.von === von && q.nach === nach) || (q.von === nach && q.nach === von));
  const b = raum(nach);
  const ende = { x: zielX, y: b.floorY, z: VORN };
  if (von === nach || v.typ === 'gang') return [ende];
  const a = raum(von);
  return [{ x: v.ax, y: a.floorY, z: VORN }, { x: v.ax, y: a.floorY, z: LIFT_Z }, { x: v.ax, y: b.floorY, z: LIFT_Z, schwebt: true }, { x: v.ax, y: b.floorY, z: VORN }, ende];
}

/**
 * holePlan: () => { raeume, verbindungen }
 * holeStart: () => Ort des Hauptschiffs
 * holeLeute: (raumId) => [{ x, arbeitet, wesen }] die unten im Raum stehen
 * darf: () => ob jetzt jemand losgehen soll
 * beiKnall: (person) => die Peitsche hat neben jemandem geknallt
 */
export function erstelleRundgang(eltern, { holePlan, holeStart, holeLeute, darf, beiKnall }) {
  const wurzel = new THREE.Group();
  wurzel.name = 'rundgang';
  eltern.add(wurzel);
  const wuerfel = (n) => Math.floor(Math.random() * n);

  const gaeste = new Map(); // id -> { gruppe, daten, unterwegs }, es geht immer nur einer, damit sie sich nicht in die Quere kommen

  function gaenger(halter, erster, pause, tu) {
    const g = { gruppe: halter, unterwegs: false, daten: { zustand: 'arbeitet' }, raum: null, hin: null, seite: 1 };
    halter.visible = false;
    wurzel.add(halter);
    let punkte = [];
    let danach = null; // was am Ziel passiert
    let wartet = 0;
    let naechster = erster;
    let rest = 0;
    let vorher = null;
    let mass = 0;
    let plan = null;
    let person = null;

    const gehe = (neu, dann) => {
      punkte = neu;
      danach = dann;
    };
    const offeneRoehre = () => plan.verbindungen.find((v) => v.offen);

    function los() {
      plan = holePlan();
      const v = offeneRoehre();
      if (!v) return;
      const s = holeStart();
      halter.position.set(s.x + 2.4, s.y, s.z);
      const oben = plan.raeume.find((r) => r.id === 'koordinator');
      Object.assign(g, { unterwegs: true, raum: 'koordinator' });
      rest = RAEUME;
      wartet = 0;
      person = null;
      vorher = null;
      // Hinüberschweben, in die Röhre, hinauf in den Kommandoraum
      gehe([
        { x: v.ax, y: s.y, z: LIFT_Z, schwebt: true },
        { x: v.ax, y: oben.floorY, z: LIFT_Z, schwebt: true },
        { x: v.ax, y: oben.floorY, z: VORN },
      ], weiter);
    }

    function weiter() {
      person = null;
      const wunsch = rest > 0 && tu.wunschRaum?.(plan, g.raum);
      const hin = wunsch && findeWeg(plan, g.raum, wunsch);
      if (hin) return zuRaum(hin[0] ?? g.raum, hin.length < 2);
      if (rest <= 0) {
        const weg = findeWeg(plan, g.raum, 'koordinator');
        if (weg?.length) return zuRaum(weg[0], false);
        const v = offeneRoehre();
        const oben = plan.raeume.find((r) => r.id === 'koordinator');
        const s = holeStart();
        return gehe([
          { x: v.ax, y: oben.floorY, z: VORN },
          { x: v.ax, y: oben.floorY, z: LIFT_Z },
          { x: v.ax, y: s.y, z: LIFT_Z, schwebt: true },
          { x: s.x + 2.4, y: s.y, z: s.z, schwebt: true },
        ], () => {
          g.unterwegs = false;
          tu.daheim?.();
        });
      }
      rest -= 1;
      const nachbarn = plan.verbindungen.flatMap((v) => (v.von === g.raum ? [v.nach] : v.nach === g.raum ? [v.von] : []));
      const andere = nachbarn.filter((id) => id !== vorher);
      const wahl = andere.length ? andere : nachbarn;
      // Am liebsten dorthin, wo jemand arbeitet
      const belebt = wahl.filter((id) => holeLeute(id).length);
      const topf = belebt.length && Math.random() < 0.8 ? belebt : wahl;
      return zuRaum(topf[wuerfel(topf.length)], true);
    }

    function zuRaum(id, bleiben) {
      g.hin = id;
      const r = plan.raeume.find((q) => q.id === id);
      const alle = bleiben ? holeLeute(id) : [];
      const leute = alle.some((l) => l.arbeitet) ? alle.filter((l) => l.arbeitet) : alle;
      person = leute.length ? leute[wuerfel(leute.length)] : null;
      const x = person ? freierPlatz(r, person, alle) : r.cx;
      const von = g.raum;
      gehe(punkteNach(plan, von, id, x), () => {
        vorher = von;
        g.raum = id;
        if (!bleiben) return weiter();
        const da = () => {
          if (person) g.seite = Math.sign(ortVon(person) - halter.position.x) || 1;
          wartet = person ? 6 : 3;
        };
        // Inzwischen kann jemand umgezogen sein: noch ein paar Schritte zur Seite
        const neuX = person ? freierPlatz(r, person, holeLeute(id).concat(person)) : x;
        if (Math.abs(neuX - x) > 0.4) gehe([{ x: neuX, y: r.floorY, z: VORN }], da);
        else da();
      });
    }

    /** Bricht ab und verschwindet nach Hause. */
    g.heim = () => (g.unterwegs = false);
    /** Kommt sofort, statt auf die nächste Runde zu warten. */
    g.rufe = () => {
      naechster = 0;
      rest = Math.max(rest, 2);
    };

    g.aktualisiere = (dt, zeit, reduziert) => {
      const p = halter.position;
      if (!g.unterwegs && mass < 0.02) {
        halter.visible = false;
        if (reduziert || zeit < naechster || !darf() || tu.bleibt?.() || [...gaeste.values()].some((a) => a.unterwegs)) return;
        los();
        if (!g.unterwegs) return;
      }
      // Hat sich das Schiff umgebaut, geht es sofort nach Hause
      if (g.unterwegs && (reduziert || holePlan().raeume !== plan.raeume)) g.unterwegs = false;
      mass += ((g.unterwegs ? 1 : 0) - mass) * (1 - Math.exp(-dt * (g.unterwegs ? 2.5 : 6)));
      if (!g.unterwegs && !tu.eilig?.()) naechster = zeit + pause;
      halter.visible = true;
      halter.scale.setScalar(Math.max(0.001, mass) * tu.mass);
      let bewegung = 'steht';
      const ziel = punkte[0];
      if (g.unterwegs && wartet > 0) {
        wartet -= dt;
        if (wartet <= 0) weiter();
      } else if (g.unterwegs && ziel) {
        const [dx, dy, dz] = [ziel.x - p.x, ziel.y - p.y, ziel.z - p.z];
        const weit = Math.hypot(dx, dy, dz);
        const schritt = (ziel.schwebt ? SCHWEBEN : GEHEN) * dt;
        bewegung = ziel.schwebt ? 'schwebt' : 'geht';
        if (Math.abs(dx) > 0.05) g.richtung = Math.sign(dx);
        if (weit <= schritt) {
          p.set(ziel.x, ziel.y, ziel.z);
          punkte.shift();
          if (!punkte.length) danach();
        } else {
          p.x += (dx / weit) * schritt;
          p.y += (dy / weit) * schritt;
          p.z += (dz / weit) * schritt;
        }
        tu.rolle?.((dx / (weit || 1)) * schritt, (dz / (weit || 1)) * schritt);
      }
      tu.zeige(bewegung, g, person, wartet, dt, zeit);
    };
    return g;
  }

  // --- Der Astronaut: schaut zu und winkt zum Abschied ---
  const astronaut = erstelleAstronaut();
  const astronautHalter = new THREE.Group();
  astronautHalter.add(astronaut.gruppe);
  let begruesst = null;
  const mensch = gaenger(astronautHalter, 10, 30, {
    mass: 1.05,
    bleibt: () => gerufen, // Rocky hat Vorrang
    zeige(bewegung, g, person, wartet, dt, zeit) {
      const r = g.richtung ?? 1;
      if (bewegung === 'geht') astronaut.haltung('gehen', r, GEHEN / 1.05);
      else if (bewegung === 'schwebt') astronaut.haltung('fliegen', r);
      // Bei jemandem: hinschauen, darauf zeigen, winken. Sonst Hand ans Visier und umsehen
      else astronaut.haltung(!person ? 'ausschau' : wartet < 2.2 ? 'winken' : wartet < 4 ? 'zeigen' : 'gucken', g.seite);
      g.daten.text = bewegung === 'steht' ? (person ? 'schaut zu' : 'schaut sich um') : 'macht einen Rundgang';
      if (person && wartet < 2.2 && wartet > 0 && begruesst !== person) {
        begruesst = person;
        person.wesen.spieleEinlage('gucken', -g.seite);
      }
      astronaut.aktualisiere(dt, zeit, false);
    },
  });
  mensch.daten.name = 'Hauptsitzung';

  // --- Rocky, der Aufseher in seiner Kugel ---
  const rocky = erstelleWesen({ id: '__rocky__', name: 'Rocky', zustand: 'fertig', immerKugel: true });
  rocky.setzeGroesse(0.95);
  const rockyHalter = new THREE.Group();
  rockyHalter.add(rocky.gruppe);
  const ROCKY_MASS = 0.5;

  const matLeder = new THREE.MeshStandardMaterial({ color: 0x9a5f34, emissive: 0x4a2812, roughness: 0.6 });
  const matKnall = new THREE.MeshBasicMaterial({ color: 0xffe2a4, transparent: true });
  const matRing = new THREE.MeshBasicMaterial({ color: 0xffd08a, transparent: true, depthWrite: false });
  const matGold = new THREE.MeshBasicMaterial({ color: 0xffcf86 });
  const formGlied = new THREE.CylinderGeometry(0.5, 0.5, 1, 7);
  const formKnall = new THREE.OctahedronGeometry(1, 0);
  const formRing = new THREE.TorusGeometry(1, 0.025, 6, 40);
  const peitsche = new THREE.InstancedMesh(formGlied, matLeder, GLIEDER);
  const stern = new THREE.Group();
  for (let i = 0; i < 3; i += 1) {
    const zacke = new THREE.Mesh(formKnall, matKnall);
    zacke.scale.set(0.26, 0.03, 0.03);
    zacke.rotation.z = (i * Math.PI) / 3 + 0.3;
    stern.add(zacke);
  }
  const ring = new THREE.Mesh(formRing, matRing);
  const knall = new THREE.Group();
  knall.add(stern, ring);
  // Aura: warmer Schein und ein paar goldene Funken, die langsam um die Kugel ziehen
  const matSchein = new THREE.SpriteMaterial({ map: scheinBild(), color: 0xffb568, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const schein = new THREE.Sprite(matSchein);
  const funken = new THREE.InstancedMesh(formKnall, matGold, FUNKEN);
  for (const m of [peitsche, funken, knall]) {
    m.frustumCulled = false;
    m.visible = false;
  }
  wurzel.add(peitsche, knall, schein, funken);
  const obj = new THREE.Object3D();
  const hand = new THREE.Vector3();
  const weich = (x, von, bis) => THREE.MathUtils.smoothstep(x, von, bis);

  /** Winkel der Hand über die Zeit: ausholen, über den Kopf nach hinten, dann schnell nach vorn. */
  const SCHWUNG = [[0, -0.9], [0.4, 1.1], [1, 2.7], [1.15, 2.78], [1.32, 0.14], [1.85, 0.08], [HIEB_S, -1]];
  function schwung(t) {
    if (t <= 0) return SCHWUNG[0][1];
    const i = SCHWUNG.findIndex(([ende]) => ende >= t);
    if (i < 1) return SCHWUNG.at(-1)[1];
    const [[t0, a0], [t1, a1]] = [SCHWUNG[i - 1], SCHWUNG[i]];
    return a0 + (a1 - a0) * weich(t, t0, t1);
  }

  /** Jedes Glied macht die Bewegung der Hand etwas später nach. So rollt eine Welle bis zur Spitze. */
  function maleHieb(t, seite, boden) {
    let { x, y } = hand;
    const lang = GLIED * weich(t, 0, 0.35) * (1 - weich(t, HIEB_S - 0.4, HIEB_S)) + 0.0001;
    for (let i = 0; i < GLIEDER; i += 1) {
      const q = i / (GLIEDER - 1);
      const winkel = schwung(t - q * WELLE_S) + (t < 1.15 ? q * 0.25 : 0);
      let dx = Math.cos(winkel) * lang;
      let dy = Math.sin(winkel) * lang;
      // Auf dem Boden schleift sie, statt hindurchzugehen
      if (y + dy < boden) {
        dy = Math.max(-lang, Math.min(0, boden - y));
        dx = Math.sqrt(lang * lang - dy * dy);
      }
      dx *= seite;
      const dick = i < 4 ? 0.075 : 0.05 * (1 - q * 0.72);
      obj.position.set(x + dx / 2, y + dy / 2, hand.z);
      obj.rotation.set(0, 0, Math.atan2(dy, dx) - Math.PI / 2);
      obj.scale.set(dick, lang * 1.25, dick);
      obj.updateMatrix();
      peitsche.setMatrixAt(i, obj.matrix);
      x += dx;
      y += dy;
    }
    peitsche.instanceMatrix.needsUpdate = true;
    return [x, y];
  }

  let jetzt = 0;
  let naechsterHieb = 0; // nur ab und zu
  let hieb = null; // Sekunden seit dem Ausholen
  let hiebRaum = null;
  let gerufen = false;
  let knallAlter = 9;

  // Ist wieder einer fällig, geht er zu jemandem, der gerade arbeitet. Gerufen nimmt er den kürzesten Weg.
  function wunschRaum(plan, von) {
    if (jetzt < naechsterHieb || hieb !== null) return null;
    const arbeitet = (id) => holeLeute(id).some((l) => l.arbeitet);
    if (hiebRaum && arbeitet(hiebRaum)) return hiebRaum;
    const raeume = plan.raeume.map((r) => r.id).filter(arbeitet);
    if (gerufen) raeume.sort((a, b) => findeWeg(plan, von, a).length - findeWeg(plan, von, b).length);
    hiebRaum = raeume[gerufen ? 0 : wuerfel(raeume.length)] ?? null;
    return hiebRaum;
  }

  const aufseher = gaenger(rockyHalter, 22, 40, {
    mass: ROCKY_MASS,
    wunschRaum,
    eilig: () => gerufen,
    daheim: () => (gerufen = false), // niemand hat gearbeitet: einmal nachsehen reicht
    rolle: (dx, dz) => rocky.rolle(dx / ROCKY_MASS, dz / ROCKY_MASS),
    zeige(bewegung, g, person, wartet, dt, zeit) {
      const p = rockyHalter.position;
      // Erst schauen, dann einmal knallen
      if (hieb === null && bewegung === 'steht' && person?.arbeitet && wartet > 3.6 && wartet < 4.7 && zeit >= naechsterHieb && Math.abs(ortVon(person) - p.x) < 2.3) {
        hieb = 0;
        g.seite = Math.sign(ortVon(person) - p.x) || 1;
      }
      if (hieb !== null) {
        const vorher = hieb;
        hieb += dt;
        if (vorher < KNALL_S && hieb >= KNALL_S) {
          knallAlter = 0;
          beiKnall(person);
        }
        if (hieb >= HIEB_S || !g.unterwegs) {
          hieb = null;
          hiebRaum = null;
          gerufen = false;
          naechsterHieb = zeit + 50 + Math.random() * 40;
        }
      }
      rocky.hebeArm(hieb === null ? 0 : weich(hieb, 0, 0.3) * (1 - weich(hieb, HIEB_S - 0.35, HIEB_S)), THREE.MathUtils.clamp(schwung(hieb ?? 0), -0.5, 2.3), g.seite);
      g.daten.text = hieb !== null ? 'Zack, zack, weiter geht’s!' : bewegung === 'steht' ? 'passt auf' : 'ist der Aufseher';
      rocky.aktualisiere(dt, zeit, false);

      peitsche.visible = hieb !== null;
      if (hieb !== null) {
        rocky.holeHand(hand);
        const [x, y] = maleHieb(hieb, g.seite, p.y + 0.04);
        if (knallAlter === 0) knall.position.set(x, y, hand.z + 0.1);
      }
      knallAlter += dt;
      knall.visible = knallAlter < 0.45;
      const k = Math.min(1, knallAlter / 0.45);
      stern.scale.setScalar(Math.sin(Math.min(1, k * 1.6) * Math.PI) + 0.001);
      ring.scale.setScalar(0.08 + (1 - (1 - k) ** 3) * 0.55);
      matRing.opacity = (1 - k) * 0.7;

      // Aus der Ferne nur ein Hauch, aus der Nähe volle Aura
      schein.visible = funken.visible = g.aura > 0.02;
      schein.position.set(p.x, p.y + 0.55, p.z - 0.5);
      schein.scale.setScalar(2.2 + g.aura * 0.9 + Math.sin(zeit * 1.4) * 0.12);
      matSchein.opacity = 0.2 * g.aura;
      for (let i = 0; i < FUNKEN; i += 1) {
        const w = zeit * (0.5 + (i % 3) * 0.12) + (i / FUNKEN) * Math.PI * 2;
        const weit = 0.74 + (i % 4) * 0.07;
        obj.position.set(p.x + Math.cos(w) * weit, p.y + 0.55 + Math.sin(w * 0.7 + i * 2.1) * 0.5, p.z + Math.sin(w) * weit);
        obj.rotation.set(w, w, 0);
        obj.scale.setScalar((0.018 + (i % 3) * 0.007) * g.aura + 0.0001);
        obj.updateMatrix();
        funken.setMatrixAt(i, obj.matrix);
      }
      funken.instanceMatrix.needsUpdate = true;
    },
  });
  aufseher.aura = 0;
  aufseher.daten.name = 'Rocky';

  gaeste.set('__rundgang__', mensch).set('__aufseher__', aufseher);
  return {
    gaeste,
    /** Rocky kommt gleich und treibt den Nächsten an. */
    rufeRocky() {
      naechsterHieb = 0;
      hiebRaum = null;
      gerufen = true;
      // Beide verschwinden kurz, dann kommt Rocky frisch vom Hauptschiff, auch wenn er gerade weit weg war
      mensch.heim();
      aufseher.heim();
      hieb = null;
      aufseher.rufe();
    },
    schickeRockyHeim() {
      gerufen = false;
      naechsterHieb = jetzt + 60;
      aufseher.heim();
    },
    rockyGerufen: () => gerufen,
    /** Draußen ist ein Notfall: Der Astronaut wird dort gebraucht. */
    astronautWeg: () => mensch.heim(),
    aktualisiere(dt, zeit, reduziert) {
      jetzt = zeit;
      for (const g of gaeste.values()) g.aktualisiere(dt, zeit, reduziert);
      if (!aufseher.gruppe.visible) peitsche.visible = knall.visible = schein.visible = funken.visible = false;
    },
    entsorge() {
      eltern.remove(wurzel);
      astronaut.entsorge();
      rocky.entsorge();
      matSchein.map?.dispose();
      for (const r of [peitsche, funken, matLeder, matKnall, matRing, matGold, matSchein, formGlied, formKnall, formRing]) r.dispose();
    },
  };
}
