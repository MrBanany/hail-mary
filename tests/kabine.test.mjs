import assert from 'node:assert/strict';
import { it } from 'node:test';
import { erstelleBegleiter, MAX_BEGLEITER } from '../sidecars/hail-mary/public/begleiter.mjs';
import { erstelleKabine } from '../sidecars/hail-mary/public/kabine.mjs';
import { EREIGNISSE, erstelleEreignisse, staerkeVon } from '../sidecars/hail-mary/public/ereignisse.mjs';
import { lochVon } from '../sidecars/hail-mary/public/mikroben.mjs';
import { planeRaeume } from '../sidecars/hail-mary/public/raumplan.mjs';
import { erstelleRundgang, findeWeg, freierPlatz } from '../sidecars/hail-mary/public/rundgang.mjs';
import { erstelleNamen } from '../sidecars/hail-mary/public/namen.mjs';
import { erstelleWesen } from '../sidecars/hail-mary/public/wesen.mjs';
import { NOTFAELLE, erstelleNotfaelle } from '../sidecars/hail-mary/public/notfall.mjs';
import { setzeEinfacheMaterialien } from '../sidecars/hail-mary/public/sparsam.mjs';
import * as THREE from '../sidecars/hail-mary/public/vendor/three.module.min.js';

it('Astronaut geht seine Runde, das Kugelwesen rollt, die Subagenten bleiben in der Röhre', () => {
  const schiff = new THREE.Group();
  const kabine = erstelleKabine(schiff);
  const kamera = new THREE.PerspectiveCamera();
  kamera.position.set(5.7, 0, 5);
  kamera.updateMatrixWorld();
  kabine.setzeCrew(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, name: id, zustand: 'arbeitet', aktivitaet: '' })));
  assert.equal(kabine.crew.size, 7); // Astronaut, Rocky und fünf Plätze in der Röhre
  const astronaut = kabine.crew.get('__pilot__').wesen;
  const inRoehre = [...kabine.crew.values()].filter((e) => e.platz >= 0);
  const roller = schiff.getObjectByName('wesen-__roller__');

  const p = new THREE.Vector3();
  const weite = { astronaut: [9, 0], roller: [9, 0] };
  for (let t = 0; t < 80; t += 1 / 30) {
    kabine.aktualisiere(1 / 30, t, false, kamera);
    schiff.updateMatrixWorld(true);
    for (const [name, o] of [['astronaut', astronaut.gruppe], ['roller', roller]]) {
      const { x } = o.getWorldPosition(p);
      assert.ok(Math.abs(x - 5.675) < 1.45, `${name} steckt in der Wand: ${x.toFixed(2)}`);
      weite[name] = [Math.min(weite[name][0], x), Math.max(weite[name][1], x)];
    }
    for (const e of inRoehre) assert.ok(e.wesen.gruppe.getWorldPosition(p).y > 0.5);
  }
  for (const [name, [von, bis]] of Object.entries(weite)) assert.ok(bis - von > 1, `${name} bewegt sich kaum`);

  kabine.setzeCrew([], { zustand: 'arbeitet', aktivitaet: 'Liest a.md' });
  assert.equal(kabine.crew.get('__pilot__').daten.aktivitaet, 'Liest a.md');
  assert.equal(kabine.crew.get('__pilot__').daten.zustand, 'arbeitet');
  kabine.setzeCrew([]);
  assert.equal(kabine.crew.get('__pilot__').daten.zustand, 'wartet');
  assert.equal(kabine.crew.size, 2); // nur Astronaut und Rocky bleiben
  kabine.entsorge();
});

it('Sparmodus behält die Zusätze im Shader, sonst bleibt die Kabinenwand zu', () => {
  const wand = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  const voll = wand.material;
  voll.onBeforeCompile = () => {};
  setzeEinfacheMaterialien(wand, true);
  assert.ok(wand.material.isMeshLambertMaterial);
  assert.equal(wand.material.onBeforeCompile, voll.onBeforeCompile);
  setzeEinfacheMaterialien(wand, false);
  assert.equal(wand.material, voll);
});

it('Ereignisse kommen sanft, selten und nie bei reduzierter Bewegung', () => {
  for (const art of Object.keys(EREIGNISSE)) {
    assert.equal(staerkeVon(art, 0), 0);
    assert.equal(staerkeVon(art, EREIGNISSE[art].dauer), 0);
    assert.equal(staerkeVon(art, EREIGNISSE[art].dauer / 2), 1);
  }
  const kamera = new THREE.PerspectiveCamera();
  kamera.position.z = 30;
  const zaehle = (reduziert) => {
    const e = erstelleEreignisse(new THREE.Group());
    const arten = [];
    let an = 0;
    for (let t = 0; t < 900; t += 0.1) {
      const r = e.aktualisiere(0.1, t, reduziert, kamera, false);
      if (r.neu) arten.push(r.art);
      an += r.art ? 0.1 : 0;
    }
    return { arten, an };
  };
  const { arten, an } = zaehle(false);
  assert.deepEqual(new Set(arten), new Set(Object.keys(EREIGNISSE)));
  assert.ok(an < 900 * 0.2, 'meistens ist Ruhe');
  assert.equal(zaehle(true).arten.length, 0);
});

it('Notfall: Der Astronaut fliegt hin, repariert und kommt heim, auch wenn der Raum verschwindet', () => {
  const schiff = new THREE.Group();
  schiff.position.y = -14;
  const lauf = (raeume, wegNach = Infinity, reduziert = false) => {
    let da = raeume;
    const n = erstelleNotfaelle(new THREE.Group(), schiff, () => da);
    const [arten, orte] = [[], []];
    let geschafft = 0;
    let letzte;
    for (let t = 0; t < 880; t += 0.1) {
      if (t > wegNach) da = [];
      letzte = n.aktualisiere(0.1, t, reduziert);
      if (letzte.neu) arten.push(letzte.art);
      if (letzte.geschafft) {
        geschafft += 1;
        orte.push(n.gruppe.children[0].position.clone());
      }
    }
    return { arten, geschafft, orte, letzte };
  };
  const raum = { id: 'a', cx: 0, cy: 0.4, breite: 6, hoehe: 3.7, floorY: -1.4 };
  const { arten, geschafft, orte } = lauf([raum]);
  assert.deepEqual(new Set(arten), new Set(Object.keys(NOTFAELLE)));
  assert.equal(geschafft, arten.length);
  assert.ok(orte[0].distanceTo(new THREE.Vector3(1.35, -2.1, 2.25)) < 0.3, 'arbeitet direkt an der kaputten Stelle');
  const weg = lauf([raum], 100);
  assert.equal(weg.geschafft, 0);
  assert.equal(weg.letzte.unterwegs, false); // ist wieder zu Hause
  assert.equal(lauf([raum], Infinity, true).arten.length, 0);
  assert.equal(lauf([]).arten.length, 0);
});

it('Mikroben: Das Loch wächst, wird geheilt und ist am Ende sicher zu', () => {
  assert.equal(lochVon('warnung', 0), 0);
  assert.equal(lochVon('warnung', 1), lochVon('hin', 0));
  assert.equal(lochVon('hin', 1), lochVon('arbeit', 0));
  assert.equal(lochVon('arbeit', 1), 0);
  const befall = new THREE.Vector4();
  const raum = { id: 'a', cx: 0, cy: 0.4, breite: 6, hoehe: 3.7, floorY: -1.4 };
  const n = erstelleNotfaelle(new THREE.Group(), new THREE.Group(), () => [raum], 'mikroben', befall, () => ({ x: 20, y: 5 }));
  let groesstes = 0;
  for (let t = 0; t < 60; t += 0.1) {
    n.aktualisiere(0.1, t, false);
    groesstes = Math.max(groesstes, befall.z);
  }
  assert.ok(groesstes > 4 && befall.x === 20);
  assert.equal(befall.z, 0);
  n.entsorge();
});

it('Begleitschiffe kommen, bleiben neben dem Schiff und fliegen wieder weg', () => {
  const eltern = new THREE.Group();
  const b = erstelleBegleiter(eltern, () => ({ minX: -20, maxX: 20, minY: -6, maxY: 6 }));
  const liste = Array.from({ length: MAX_BEGLEITER + 2 }, (_, i) => ({ id: `s${i}`, name: `s${i}` }));
  const fliege = (von, s) => {
    for (let t = von; t < von + s; t += 0.1) b.aktualisiere(0.1, t, false);
  };
  b.setzeListe(liste);
  assert.equal(b.schiffe.size, MAX_BEGLEITER);
  fliege(0, 40);
  for (const { gruppe } of b.schiffe.values()) {
    assert.ok(Math.abs(gruppe.position.y) > 8 && Math.abs(gruppe.position.x) < 20);
  }
  b.setzeListe([]);
  b.setzeListe(liste.slice(0, 1)); // gleich wieder da: kehrt um statt doppelt zu erscheinen
  fliege(40, 40);
  assert.equal(b.schiffe.size, 1);
  assert.equal(eltern.children.length, 1);
  b.entsorge();
  assert.equal(eltern.children.length, 0);
});

it('Rundgang: beide besuchen Räume, bleiben im Schiff, Rockys Peitsche knallt, danach geht es heim', () => {
  const gruppen = Array.from({ length: 6 }, (_, i) => ({ id: `g${i}`, titel: `G${i}`, helferIds: [`h${i}a`, `h${i}b`] }));
  const plan = planeRaeume(gruppen);
  for (const r of plan.raeume) assert.ok(findeWeg(plan, 'koordinator', r.id), `${r.id} ist erreichbar`);
  let knalle = 0;
  const wesen = { spieleEinlage() {} };
  const r = erstelleRundgang(new THREE.Group(), {
    holePlan: () => plan,
    holeStart: () => ({ x: 0, y: 0, z: 2 }),
    holeLeute: (id) => (id.startsWith('g') ? [{ x: plan.raeume.find((q) => q.id === id).cx, arbeitet: true, wesen }] : []),
    darf: () => true,
    beiKnall: () => (knalle += 1),
  });
  const [weitX, weitY] = [Math.max(...plan.raeume.map((q) => Math.abs(q.cx) + q.breite)), Math.max(...plan.raeume.map((q) => Math.abs(q.floorY)))];
  const war = new Map();
  for (let t = 0; t < 400; t += 1 / 20) {
    r.aktualisiere(1 / 20, t, false);
    for (const [id, g] of r.gaeste) {
      const w = war.get(id) ?? war.set(id, { raeume: new Set(), daheim: 0, vorher: false }).get(id);
      if (g.unterwegs) w.raeume.add(g.raum);
      if (w.vorher && !g.unterwegs) w.daheim += 1;
      w.vorher = g.unterwegs;
      assert.ok(Math.abs(g.gruppe.position.x) <= weitX && Math.abs(g.gruppe.position.y) <= weitY + 0.1);
    }
  }
  for (const [id, w] of war) assert.ok(w.raeume.size >= 3 && w.daheim >= 1, `${id}: ${w.raeume.size} Räume, ${w.daheim} mal daheim`);
  assert.ok(knalle >= 2 && knalle <= 8, `ab und zu, nicht dauernd: ${knalle}`);
  r.rufeRocky();
  const davor = knalle;
  for (let t = 400; t < 480; t += 1 / 20) r.aktualisiere(1 / 20, t, false);
  assert.ok(knalle > davor, 'gerufen kommt er gleich');
  r.entsorge();
});

it('Rundgang: der Platz neben jemandem ist frei', () => {
  const r = { cx: 0, breite: 8 };
  const leute = [-1.4, 1.4].map((x) => ({ x, wesen: {} }));
  for (const person of leute) {
    const x = freierPlatz(r, person, leute);
    assert.ok(leute.every((l) => Math.abs(l.x - x) > 1.3) && Math.abs(x - person.x) < 2.3, `${x}`);
  }
});

it('Rufnamen: Scripter heißen nach Scripting, jeder Name nur einmal, und er bleibt', () => {
  const rufname = erstelleNamen();
  const namen = Array.from({ length: 40 }, (_, i) => rufname({ id: `h${i}`, name: 'Türen', aufgabeVoll: 'Skript schreiben' }));
  assert.equal(new Set(namen).size, 40);
  assert.ok(namen.includes('Scriptbury') && namen.includes('Bugsworth II'));
  assert.equal(rufname({ id: 'h0', name: 'ganz anders' }), namen[0]);
  assert.equal(rufname({ id: 'c', rolle: 'koordinator' }), 'Bossworth');
  assert.ok(rufname({ id: 'x' }));
});

it('Rocky läuft in der Kugel: beim Rollen bewegen sich alle fünf Beine', () => {
  const r = erstelleWesen({ id: 'r', name: 'Rocky', zustand: 'fertig', immerKugel: true });
  const teile = [];
  r.gruppe.traverse((o) => o.isMesh && teile.push(o));
  const wege = teile.map(() => 0);
  let alt = null;
  for (let t = 0; t < 2; t += 1 / 30) {
    r.rolle(2 / 30, 0);
    r.aktualisiere(1 / 30, t, false);
    const neu = teile.map((o) => o.position.clone());
    if (alt && t > 0.6) neu.forEach((p, i) => (wege[i] += p.distanceTo(alt[i])));
    alt = neu;
    assert.ok(neu.every((p) => Number.isFinite(p.x + p.y + p.z)));
  }
  assert.ok(wege.filter((w) => w > 1.5).length >= 5, 'fünf Füße sind unterwegs');
  r.entsorge();
});
