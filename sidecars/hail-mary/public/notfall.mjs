import * as THREE from './vendor/three.module.min.js';
import { erstelleAstronaut } from './astronaut.mjs';
import { WARNUNG_S as AUSBRUCH_S, erstelleMikroben } from './mikroben.mjs';

// Ab und zu geht etwas kaputt. Dann steigt der Astronaut aus, fliegt hin und repariert es.
// Manchmal kommt er auch nur auf Besuch.

export const NOTFAELLE = {
  leck: { text: 'Leck! Astronaut repariert', arbeit: 9 },
  mikroben: { text: 'Mikroben fressen das Schiff an!', arbeit: 16 },
  besuch: { text: 'Astronaut ist auf Besuch', arbeit: 8 },
  steinschlag: { text: 'Steinschlag! Astronaut hilft', arbeit: 8 },
  kurzschluss: { text: 'Kurzschluss! Astronaut repariert', arbeit: 9 },
};
const REIHENFOLGE = ['leck', 'mikroben', 'besuch', 'steinschlag', 'kurzschluss'];
const ERSTER_NACH_S = 95;
const PAUSE_S = 120;
const EILE = 4; // so viel schneller wird die Reparatur fertig, wenn ein anderer Notfall gewählt wird
const WARNUNG_S = 3;
const GROSS = 1.5; // draußen etwas größer, damit man ihn auch von weitem sieht
const TUER = new THREE.Vector3(5.7, -0.5, 1.9); // vor der Kabine, im Maß des Hauptschiffs
const EINSCHLAG = new THREE.Vector3(-5.5, 1.75, 1.3); // auf dem oberen Tank

const weich = (x) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};
const umkehr = (y) => 0.5 - Math.sin(Math.asin(1 - 2 * Math.max(0, Math.min(1, y))) / 3); // weich rückwärts

function scheinBild() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/**
 * holeRaeume() liefert die Räume, die Besuch bekommen oder kaputtgehen können.
 * befall und holeFluegel(): das Loch in den Fäden und seine Stelle, siehe mikroben.mjs.
 */
export function erstelleNotfaelle(eltern, hauptschiff, holeRaeume, sofort = null, befall = new THREE.Vector4(), holeFluegel = () => ({ x: 12, y: 5 })) {
  const gruppe = new THREE.Group();
  gruppe.name = 'notfall';
  gruppe.visible = false;
  eltern.add(gruppe);

  const bild = scheinBild();
  const schein = (color, gross) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: bild, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.scale.setScalar(gross);
    return s;
  };
  const stoff = (color, extra) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25, flatShading: true, roughness: 0.6, ...extra });
  const mat = {
    metall: stoff(0x8d9296, { metalness: 0.4 }),
    warnung: stoff(0xd9503a),
    stein: stoff(0x6e5c50),
    dampf: stoff(0xdfeee8, { transparent: true, opacity: 0.4, depthWrite: false }),
    funke: new THREE.MeshBasicMaterial({ color: 0xffdc8a }),
    flamme: new THREE.MeshBasicMaterial({ color: 0x9fd4ff, transparent: true, opacity: 0.75, depthWrite: false }),
  };
  const netz = (geo, m, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    return o;
  };

  const astronaut = erstelleAstronaut();
  const licht = schein(0xffe2b8, 3.2);
  licht.position.set(0, 0.6, -0.4);
  const flammen = [-0.09, 0.09].map((x) => {
    const f = netz(new THREE.ConeGeometry(0.06, 0.34, 6), mat.flamme, x, 0.24, -0.3);
    f.rotation.x = Math.PI;
    return f;
  });
  astronaut.gruppe.add(licht, ...flammen);

  // Die kaputte Stelle: ein Rohrstück mit Warnlampe, daraus kommen Dampf oder Funken
  const stelle = new THREE.Group();
  const rohr = netz(new THREE.CylinderGeometry(0.13, 0.13, 1.1, 8), mat.metall);
  rohr.rotation.z = Math.PI / 2;
  const lampe = schein(0xff5a3c, 2.4);
  lampe.position.set(0, 0.42, 0.2);
  stelle.add(rohr, netz(new THREE.BoxGeometry(0.4, 0.4, 0.36), mat.warnung), netz(new THREE.SphereGeometry(0.1, 8, 6), mat.funke, 0, 0.3, 0), lampe);
  const TEILE = 12;
  const dampf = Array.from({ length: TEILE }, () => netz(new THREE.IcosahedronGeometry(0.17, 0), mat.dampf));
  const funken = Array.from({ length: TEILE }, () => netz(new THREE.BoxGeometry(0.05, 0.16, 0.05), mat.funke));
  stelle.add(...dampf, ...funken);

  const brocken = netz(new THREE.DodecahedronGeometry(0.62, 0), mat.stein);
  gruppe.add(astronaut.gruppe, stelle, brocken);

  const mikroben = erstelleMikroben(gruppe, befall);
  const fang = new THREE.Vector3();

  let lauf = null; // { art, raumId, phase, zeit, flug, ende } – ende: soll zum Schluss kommen
  let nummer = 0;
  let naechster = ERSTER_NACH_S;
  let vonSelbst = true; // false: es geht nichts von selbst kaputt
  let neuPlanen = false;
  const [start, ziel, von, bis, mitte] = Array.from({ length: 5 }, () => new THREE.Vector3());

  function setzeZiele() {
    hauptschiff.updateMatrixWorld();
    hauptschiff.localToWorld(start.copy(TUER));
    if (lauf.art === 'steinschlag') {
      hauptschiff.localToWorld(ziel.copy(EINSCHLAG));
      return true;
    }
    if (lauf.art === 'mikroben') {
      const { x, y } = holeFluegel();
      ziel.set(x, y, 1.5);
      return true;
    }
    const raum = holeRaeume().find((r) => r.id === lauf.raumId);
    // Besuch schwebt neben dem Raum vor dem Gang, da steht sonst niemand
    if (raum && lauf.art === 'besuch') ziel.set(raum.cx + raum.breite * 0.5 + 1.95, raum.floorY + 0.35, 1.1);
    else if (raum) ziel.set(raum.cx + raum.breite * 0.4, raum.floorY - 0.3, 1.5);
    return Boolean(raum);
  }
  function wechsle(phase) {
    lauf.phase = phase;
    lauf.zeit = 0;
    if (phase === 'hin' || phase === 'heim') lauf.flug = Math.max(4, Math.min(9, start.distanceTo(ziel) * 0.42));
  }

  /** Wählt einen Notfall: Läuft gerade einer, wird er sauber zu Ende gebracht (der Astronaut fliegt heim), dann kommt der neue. */
  function starte(art) {
    if (!NOTFAELLE[art] || (lauf?.art === art && !lauf.ende)) return;
    sofort = art;
    if (lauf) lauf.ende = true;
  }
  /** Schaltet aus, was läuft oder gewählt ist: Der Astronaut fliegt heim. */
  function stoppe() {
    sofort = null;
    if (lauf) lauf.ende = true;
  }
  /** Ruhe (false): Nichts geht von selbst kaputt, was läuft, wird zu Ende gebracht. */
  function setzeZufall(an) {
    neuPlanen = Boolean(an) && !vonSelbst;
    vonSelbst = Boolean(an);
    if (!vonSelbst && lauf) lauf.ende = true;
  }

  function beende(zeit, meldung) {
    lauf = null;
    naechster = zeit + PAUSE_S;
    gruppe.visible = false;
    mikroben.aus();
    return meldung;
  }

  const RUHE = { art: null, raumId: null, text: '', unterwegs: false, neu: false, geschafft: false, endet: false };
  /** ruhig = gerade darf nichts Neues anfangen (etwa im Sturm). neu und geschafft sind je ein Bild lang wahr, wunsch das gewählte, noch wartende. */
  function aktualisiere(dt, zeit, reduziert, ruhig = false) {
    const meldung = { ...RUHE, wunsch: sofort };
    if (reduziert) sofort = null;
    if (neuPlanen) {
      naechster = zeit + 20;
      neuPlanen = false;
    }
    if (!lauf && !reduziert && !ruhig && (sofort || (vonSelbst && zeit > naechster))) {
      const raeume = holeRaeume();
      if (!raeume.length) return meldung;
      lauf = { art: sofort || REIHENFOLGE[nummer % REIHENFOLGE.length], raumId: raeume[(nummer * 5 + 1) % raeume.length].id, phase: 'warnung', zeit: 0 };
      sofort = null;
      nummer += 1;
      meldung.neu = true;
    }
    if (lauf && reduziert) {
      lauf = null;
      mikroben.aus();
    }
    gruppe.visible = Boolean(lauf);
    if (!lauf) return meldung;

    // Unterwegs hinaus dreht er um, bei der Arbeit wird sie zügig fertig, im Warnen kommt er gar nicht erst heraus
    if (lauf.ende && lauf.phase === 'hin') {
      lauf.zeit = lauf.flug * umkehr(1 - weich(lauf.zeit / lauf.flug));
      lauf.phase = 'heim';
    }
    lauf.zeit += dt * (lauf.ende && lauf.phase !== 'heim' ? EILE : 1);
    const { art } = lauf;
    // Der Raum kann verschwinden, wenn der Swarm sich ändert: dann fliegt er einfach heim
    if (!setzeZiele() && lauf.phase !== 'heim') wechsle('heim');
    const z = lauf.zeit;
    const warnung = { besuch: 0.5, mikroben: AUSBRUCH_S }[art] ?? WARNUNG_S;
    const amZiel = mitte.copy(ziel).add(von.set(art === 'steinschlag' ? 1.1 : -1.05, art === 'besuch' ? 0.35 : -0.45, 0.75));
    if (art === 'mikroben') amZiel.add(von.set(4.6, -1.4, 0.6));
    const a = astronaut.gruppe;

    if (lauf.phase === 'warnung') {
      a.visible = false;
      if (z > warnung) {
        if (lauf.ende) return beende(zeit, meldung);
        wechsle('hin');
      }
    } else if (lauf.phase === 'arbeit') {
      a.visible = true;
      a.position.copy(amZiel);
      a.position.y += Math.sin(zeit * 1.6) * 0.08;
      a.rotation.z = Math.sin(zeit * 0.9) * 0.06;
      a.scale.setScalar(GROSS);
      // Beim Besuch schaut er erst hinein und winkt dann
      astronaut.haltung(art !== 'besuch' ? 'schrauben' : z % 5 < 2.2 ? 'zeigen' : 'winken', -1);
      if (z > NOTFAELLE[art].arbeit) {
        meldung.geschafft = true;
        wechsle('heim');
      }
    } else {
      const hin = lauf.phase === 'hin';
      const p = weich(z / lauf.flug);
      const q = hin ? p : 1 - p;
      // Weiter Bogen vor beiden Schiffen vorbei
      von.copy(start);
      bis.copy(amZiel);
      const halb = (k) => 2 * q * (1 - q) * ((von.getComponent(k) + bis.getComponent(k)) / 2 + [2.5, 0, 6][k]);
      a.position.set(...[0, 1, 2].map((k) => (1 - q) ** 2 * von.getComponent(k) + halb(k) + q * q * bis.getComponent(k)));
      a.visible = true;
      const richtung = Math.sign(bis.x - von.x) * (hin ? 1 : -1);
      a.rotation.z = -richtung * 0.5 * Math.sin(p * Math.PI);
      a.scale.setScalar(0.58 + (GROSS - 0.58) * weich(q * 3));
      astronaut.haltung('fliegen', richtung);
      if (z > lauf.flug) {
        if (hin) wechsle('arbeit');
        else return beende(zeit, meldung);
      }
    }
    astronaut.aktualisiere(dt, zeit, false);
    const schub = lauf.phase === 'arbeit' ? 0.35 : 1;
    for (const [i, f] of flammen.entries()) f.scale.setScalar(schub * (0.85 + Math.sin(zeit * 17 + i * 2) * 0.15));

    if (art === 'mikroben') {
      const ganz = { warnung, arbeit: NOTFAELLE[art].arbeit }[lauf.phase] ?? lauf.flug;
      mikroben.aktualisiere(dt, zeit, lauf.phase, Math.min(1, lauf.zeit / ganz), start, ziel, fang.copy(a.position).add(von.set(-0.7, 0.9, 0.5)));
    } else mikroben.aus();

    // Kaputt ist es bis zur Mitte der Reparatur, danach beruhigt es sich
    const kaputt = lauf.phase === 'heim' ? 0 : lauf.phase === 'arbeit' ? 1 - weich((z / NOTFAELLE[art].arbeit - 0.45) * 2.2) : 1;
    stelle.visible = art === 'leck' || art === 'kurzschluss';
    if (stelle.visible) {
      stelle.position.copy(ziel);
      lampe.material.color.set(kaputt > 0.1 ? 0xff5a3c : 0x7fe0a8);
      lampe.material.opacity = 0.55 + Math.sin(zeit * 3) * 0.3; // ruhiger Puls, kein Blitzen
      dampf.forEach((d, i) => {
        const p = (zeit * 0.55 + i / TEILE) % 1;
        d.visible = art === 'leck' && kaputt > 0.03;
        d.position.set(0.3 + Math.sin(i * 2.1) * 0.35 * p, 0.15 + p * 1.7, 0.25 + Math.cos(i * 1.7) * 0.3 * p);
        d.scale.setScalar((0.35 + p * 1.7) * Math.sin(p * Math.PI) * kaputt + 0.001);
      });
      const zuendet = Math.max(0, Math.sin(zeit * 2.2)); // kurze Schübe
      funken.forEach((f, i) => {
        const p = (zeit * 1.1 + i / TEILE) % 1;
        const d = i * 2.4;
        f.visible = kaputt > 0.03 && (art === 'kurzschluss' || (lauf.phase === 'arbeit' && i < 4));
        f.position.set(Math.cos(d) * p * 1.1, 0.15 + Math.abs(Math.sin(d)) * p * 1.1 - p * p * 0.7, 0.25 + p * 0.3);
        f.rotation.z = d;
        f.scale.setScalar((1 - p) * (0.3 + zuendet) * kaputt + 0.001);
      });
    }
    brocken.visible = art === 'steinschlag';
    if (brocken.visible) {
      const flug = lauf.phase === 'warnung' ? 1 - weich(z / WARNUNG_S) : 0;
      const weg = lauf.phase === 'heim' ? z : 0; // zum Schluss gibt er dem Brocken einen Schubs
      brocken.position.copy(ziel).add(von.set(-flug * 22 - weg * 1.6, flug * 12 + weg * 0.9, flug * 3 + weg * 0.5));
      brocken.rotation.set((flug + weg * 0.12) * 6, (flug + weg * 0.1) * 4, 0);
      if (lauf.phase === 'arbeit') brocken.rotation.z = Math.sin(zeit * 9) * 0.05;
      brocken.visible = weg < 14;
    }
    return { ...meldung, art, raumId: art === 'steinschlag' || art === 'mikroben' ? null : lauf.raumId, text: NOTFAELLE[art].text, unterwegs: lauf.phase !== 'warnung', endet: Boolean(lauf.ende), wunsch: sofort };
  }

  return {
    gruppe,
    aktualisiere,
    starte,
    stoppe,
    setzeZufall,
    entsorge() {
      eltern.remove(gruppe);
      astronaut.entsorge();
      mikroben.entsorge();
      gruppe.traverse((o) => o.geometry?.dispose());
      for (const m of [...Object.values(mat), licht.material, lampe.material]) m.dispose();
      bild?.dispose();
    },
  };
}
