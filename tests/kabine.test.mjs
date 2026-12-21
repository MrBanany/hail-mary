import assert from 'node:assert/strict';
import { it } from 'node:test';
import { erstelleKabine } from '../sidecars/hail-mary/public/kabine.mjs';
import { EREIGNISSE, erstelleEreignisse, staerkeVon } from '../sidecars/hail-mary/public/ereignisse.mjs';
import { lochVon } from '../sidecars/hail-mary/public/mikroben.mjs';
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
  assert.equal(kabine.crew.size, 6); // Astronaut und fünf Plätze in der Röhre
  const astronaut = kabine.crew.get('__pilot__').wesen;
  const inRoehre = [...kabine.crew.values()].filter((e) => e.wesen !== astronaut);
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
  assert.equal(kabine.crew.size, 1); // nur die Hauptsitzung bleibt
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
