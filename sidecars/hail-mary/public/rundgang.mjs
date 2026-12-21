import * as THREE from './vendor/three.module.min.js';
import { erstelleAstronaut } from './astronaut.mjs';
import { erstelleWesen } from './wesen.mjs';

// Ab und zu verlassen Astronaut und Rocky das Hauptschiff und gehen durch die Station: durch die Gänge,
// in den Lichtröhren von Etage zu Etage, von Raum zu Raum. Der Astronaut schaut den Helfern zu und winkt,
// Rocky ist der Aufseher und lässt seine kleine Peitsche knallen.

const VORN = 0.75; // Gehweg vor den Wesen
const LIFT_Z = -0.95;
const GEHEN = 1.05;
const SCHWEBEN = 2;
const RAEUME = 5; // so viele Räume pro Runde
const PEITSCHE_S = 1.5;
const GLIEDER = 16;
const GLIED = 0.115;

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

/** Wegpunkte von Raum zu Raum. schwebt: in der Lichtröhre oder im freien Raum. */
function punkteNach(plan, von, nach, zielX) {
  const raum = (id) => plan.raeume.find((r) => r.id === id);
  const v = plan.verbindungen.find((q) => (q.von === von && q.nach === nach) || (q.von === nach && q.nach === von));
  const [a, b] = [raum(von), raum(nach)];
  const ende = { x: zielX, y: b.floorY, z: VORN };
  if (v.typ === 'gang') return [ende];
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

  function gaenger(halter, erster, pause, tu) {
    const g = { gruppe: halter, unterwegs: false, daten: { zustand: 'arbeitet' }, raum: null, seite: 1 };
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
        ], () => (g.unterwegs = false));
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
      const r = plan.raeume.find((q) => q.id === id);
      const leute = bleiben ? holeLeute(id) : [];
      person = leute.length ? leute[wuerfel(leute.length)] : null;
      // Neben die Person, mit etwas Abstand, aber nie in die Wand
      g.seite = person && person.x > r.cx ? 1 : -1;
      const x = person ? THREE.MathUtils.clamp(person.x - g.seite * 1.5, r.cx - r.breite * 0.4, r.cx + r.breite * 0.4) : r.cx;
      if (person) g.seite = Math.sign(person.x - x) || 1;
      const von = g.raum;
      gehe(punkteNach(plan, von, id, x), () => {
        vorher = von;
        g.raum = id;
        // Die Person kann inzwischen ein paar Schritte gegangen sein
        if (person?.wesen.gruppe) g.seite = Math.sign(person.wesen.gruppe.position.x - x) || 1;
        if (bleiben) wartet = person ? 6 : 3;
        else weiter();
      });
    }

    g.aktualisiere = (dt, zeit, reduziert) => {
      const p = halter.position;
      if (!g.unterwegs && mass < 0.02) {
        halter.visible = false;
        if (reduziert || zeit < naechster || !darf()) return;
        los();
        if (!g.unterwegs) return;
      }
      // Hat sich das Schiff umgebaut, geht es sofort nach Hause
      if (g.unterwegs && (reduziert || holePlan().raeume !== plan.raeume)) g.unterwegs = false;
      mass += ((g.unterwegs ? 1 : 0) - mass) * (1 - Math.exp(-dt * (g.unterwegs ? 2.5 : 6)));
      if (!g.unterwegs) naechster = zeit + pause;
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
    zeige(bewegung, g, person, wartet, dt, zeit) {
      const r = g.richtung ?? 1;
      if (bewegung === 'geht') astronaut.haltung('gehen', r);
      else if (bewegung === 'schwebt') astronaut.haltung('fliegen', r);
      else astronaut.haltung(person && wartet < 2.2 ? 'winken' : 'gucken', g.seite);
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

  const matLeder = new THREE.MeshStandardMaterial({ color: 0x8a5a34, emissive: 0x3a2010, roughness: 0.7, flatShading: true });
  const matKnall = new THREE.MeshBasicMaterial({ color: 0xffd98a });
  const formGlied = new THREE.BoxGeometry(1, 1, 1);
  const formKnall = new THREE.OctahedronGeometry(1, 0);
  const peitsche = new THREE.InstancedMesh(formGlied, matLeder, GLIEDER);
  peitsche.frustumCulled = false;
  peitsche.visible = false;
  const knall = new THREE.Group();
  for (let i = 0; i < 3; i += 1) {
    const zacke = new THREE.Mesh(formKnall, matKnall);
    zacke.scale.set(0.28, 0.035, 0.035);
    zacke.rotation.z = (i * Math.PI) / 3 + 0.3;
    knall.add(zacke);
  }
  knall.visible = false;
  wurzel.add(peitsche, knall);
  const obj = new THREE.Object3D();
  let geknallt = 0;

  /** p: 0..1. Weit ausholen, dann schnellt die Peitsche nach vorn, die Spitze zuletzt. */
  function maleHieb(p, ort, seite) {
    let [x, y] = [ort.x + seite * 0.32, ort.y + 0.95];
    for (let i = 0; i < GLIEDER; i += 1) {
      const q = i / (GLIEDER - 1);
      const aus = THREE.MathUtils.smoothstep(p, 0, 0.4);
      const vor = THREE.MathUtils.smoothstep(p - q * 0.14, 0.42, 0.6);
      const zurueck = THREE.MathUtils.smoothstep(p, 0.72, 1);
      const winkel = 1.2 + aus * (0.9 + q * 0.7) - vor * (2 + q * 0.75) - zurueck * (0.4 + q * 0.9);
      const [dx, dy] = [Math.cos(winkel) * seite * GLIED, Math.sin(winkel) * GLIED];
      const dick = i < 3 ? 0.07 : 0.052 * (1 - q * 0.6);
      obj.position.set(x + dx / 2, y + dy / 2, ort.z + 0.1);
      obj.rotation.z = Math.atan2(dy, dx);
      obj.scale.set(GLIED * 1.15, dick, dick);
      obj.updateMatrix();
      peitsche.setMatrixAt(i, obj.matrix);
      x += dx;
      y += dy;
    }
    peitsche.instanceMatrix.needsUpdate = true;
    const blitz = (p - 0.62) / 0.14;
    knall.visible = blitz > 0 && blitz < 1;
    knall.position.set(x, y, ort.z + 0.15);
    knall.scale.setScalar(Math.sin(Math.max(0, Math.min(1, blitz)) * Math.PI) + 0.01);
  }

  const aufseher = gaenger(rockyHalter, 22, 25, {
    mass: ROCKY_MASS,
    rolle: (dx, dz) => rocky.rolle(dx / ROCKY_MASS, dz / ROCKY_MASS),
    zeige(bewegung, g, person, wartet, dt, zeit) {
      const treibtAn = bewegung === 'steht' && person?.arbeitet && wartet > 0;
      // Erst schauen, dann zweimal knallen
      const seit = 6 - wartet - 1.6;
      const schlaegt = treibtAn && seit > 0 && seit < PEITSCHE_S * 2;
      peitsche.visible = schlaegt;
      if (!schlaegt) knall.visible = false;
      if (schlaegt) {
        const p = (seit % PEITSCHE_S) / PEITSCHE_S;
        maleHieb(p, rockyHalter.position, g.seite);
        const nummer = Math.floor(seit / PEITSCHE_S) + 1;
        if (p > 0.62 && geknallt !== nummer) {
          geknallt = nummer;
          beiKnall(person);
        }
      } else geknallt = 0;
      g.daten.text = schlaegt ? 'Zack, zack, weiter geht’s!' : bewegung === 'steht' ? 'passt auf' : 'ist der Aufseher';
      rocky.aktualisiere(dt, zeit, false);
    },
  });
  aufseher.daten.name = 'Rocky';

  const gaeste = new Map([['__rundgang__', mensch], ['__aufseher__', aufseher]]);
  return {
    gaeste, // id -> { gruppe, daten, unterwegs }
    aktualisiere(dt, zeit, reduziert) {
      for (const g of gaeste.values()) g.aktualisiere(dt, zeit, reduziert);
      if (!aufseher.gruppe.visible) peitsche.visible = knall.visible = false;
    },
    entsorge() {
      eltern.remove(wurzel);
      astronaut.entsorge();
      rocky.entsorge();
      peitsche.dispose();
      for (const r of [matLeder, matKnall, formGlied, formKnall]) r.dispose();
    },
  };
}
