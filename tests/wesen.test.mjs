import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../sidecars/hail-mary/public/vendor/three.module.min.js';
import { erstelleWesen } from '../sidecars/hail-mary/public/wesen.mjs';
import { KUGEL_RADIUS } from '../sidecars/hail-mary/public/masse.mjs';
import { arbeitsText } from '../sidecars/hail-mary/public/arbeit.mjs';
import { holeModell } from '../sidecars/hail-mary/public/laden.mjs';

const POSEN = [
  ['wartet', 'tippen'], ['gestoppt', 'tippen'], ['fertig', 'tippen'],
  ['arbeitet', 'tippen'], ['arbeitet', 'haemmern'], ['arbeitet', 'tragen'],
  ['arbeitet', 'schrauben'], ['arbeitet', 'bauen'], ['arbeitet', 'schreiben'], ['arbeitet', 'saegen'],
  ...['musik', 'labor', 'atelier', 'karten', 'zahlen', 'technik', 'bibliothek'].map((b) => ['arbeitet', 'haemmern', b]),
];

describe('Wesen', () => {
  const hand = holeModell('hand');
  it('hält in jeder Pose alle Hände auseinander', () => {
    for (const [zustand, art, bereich = null] of POSEN) {
      const w = erstelleWesen({ id: 'a', name: 'a', zustand, arbeitsArt: art });
      w.setzeBereich(bereich);
      const haende = [];
      w.gruppe.traverse((o) => o.geometry === hand && haende.push(o));
      assert.equal(haende.length, 5);
      let min = Infinity;
      for (let i = 0; i < 3000; i += 1) {
        w.aktualisiere(1 / 60, i / 60);
        if (i < 60) continue; // Übergang in die Pose
        for (let a = 0; a < 5; a += 1) for (let b = a + 1; b < 5; b += 1) min = Math.min(min, haende[a].position.distanceTo(haende[b].position));
      }
      assert.ok(min > 0.5, `${zustand}/${art}: Hände nur ${min.toFixed(2)} auseinander`);
      w.gruppe.updateMatrixWorld(true);
      const box = new THREE.Box3();
      for (const h of haende) box.expandByObject(h);
      const breite = (box.max.x - box.min.x) * 1.36 / haende[0].parent.scale.x;
      assert.ok(breite < 2.75, `${zustand}/${art}: ${breite.toFixed(2)} breit`);
    }
  });

  it('bleibt beim Rollen ganz in der Glaskugel', () => {
    for (const rolle of ['helfer', 'koordinator']) {
      const w = erstelleWesen({ id: 'b', name: 'b', rolle, zustand: 'arbeitet', arbeitsArt: 'tippen', inKugel: true });
      w.setzePosition({ x: 0, y: 0, z: 0 });
      w.laufePfad([{ x: 6, y: 0, z: 0 }, { x: 6, y: 5, z: 0 }], () => {});
      const haende = [];
      w.gruppe.traverse((o) => o.geometry === hand && haende.push(o));
      const p = new THREE.Vector3();
      let max = 0;
      for (let i = 0; i < 180; i += 1) {
        w.aktualisiere(1 / 60, i / 60);
        if (i < 40) continue; // Kugel schließt sich noch
        w.gruppe.updateMatrixWorld(true);
        const mitte = w.gruppe.position.clone().add(new THREE.Vector3(0, KUGEL_RADIUS * 0.96, 0));
        const ecken = hand.attributes.position;
        for (const h of haende) for (let k = 0; k < ecken.count; k += 7) max = Math.max(max, p.fromBufferAttribute(ecken, k).applyMatrix4(h.matrixWorld).distanceTo(mitte));
      }
      assert.ok(max < KUGEL_RADIUS, `${rolle}: Hand ragt bis ${max.toFixed(2)} (Kugel ${KUGEL_RADIUS})`);
    }
  });
});

it('der Roller bleibt auch beim Spähen in seiner Kugel', () => {
  const hand = holeModell('hand');
  const w = erstelleWesen({ id: 'r', name: 'Roller', zustand: 'fertig', immerKugel: true });
  w.setzePosition({ x: 0, y: 0, z: 0 });
  const haende = [];
  w.gruppe.traverse((o) => o.geometry === hand && haende.push(o));
  const mitte = new THREE.Vector3(0, KUGEL_RADIUS * 0.96, 0);
  const p = new THREE.Vector3();
  let max = 0;
  for (let i = 0; i < 700; i += 1) {
    if (i === 300) w.spieleEinlage('gucken');
    w.aktualisiere(1 / 60, i / 60);
    if (i < 60) continue; // Kugel schließt sich noch
    w.gruppe.updateMatrixWorld(true);
    for (const h of haende) max = Math.max(max, h.getWorldPosition(p).distanceTo(mitte));
  }
  assert.ok(max < KUGEL_RADIUS, `Hand bei ${max.toFixed(2)}`);
});

it('taucht beim Raumwechsel am neuen Platz auf', () => {
  const w = erstelleWesen({ id: 'c', name: 'c', zustand: 'arbeitet', arbeitsArt: 'tippen' });
  w.setzePosition({ x: 0, y: 0, z: 0 });
  w.wechslePlatz({ x: 9, y: 4, z: 0 });
  const orte = new Set();
  for (let i = 0; i < 240; i += 1) {
    w.aktualisiere(1 / 60, i / 60);
    orte.add(w.gruppe.position.x);
  }
  assert.deepEqual([...orte], [0, 9]); // nie irgendwo dazwischen im Fels
  assert.ok(w.gruppe.children[0].scale.x > 0.5);
});

it('steht nie auf dem Kopf und hebt keinen Ellbogen über den Panzer', () => {
  const knie = holeModell('knie');
  const oben = new THREE.Vector3();
  const pruefe = (w, was) => {
    const knies = [];
    let koerper = null;
    w.gruppe.traverse((o) => {
      if (o.geometry === knie) knies.push(o);
      if ([0, 1, 2].some((k) => o.geometry === holeModell(`koerper${k}`))) koerper = o;
    });
    for (let i = 0; i < 500; i += 1) {
      w.aktualisiere(1 / 60, i / 60);
      w.gruppe.updateMatrixWorld(true);
      oben.setFromMatrixColumn(koerper.matrixWorld, 1).normalize();
      assert.ok(oben.y > 0.8, `${was}: gekippt (${oben.y.toFixed(2)})`);
      for (const k of knies) assert.ok(Math.hypot(k.position.x, k.position.z) > 0.26 || k.position.y < 0.75, `${was}: Knie über dem Panzer (${k.position.toArray().map((x) => x.toFixed(2))}, Bild ${i})`);
    }
  };
  for (const [zustand, art, bereich = null] of POSEN) {
    const w = erstelleWesen({ id: 'e', name: 'e', zustand, arbeitsArt: art });
    w.setzeBereich(bereich);
    pruefe(w, `${zustand}/${art}`);
  }
  for (const art of ['jonglieren', 'tanzen', 'fangen', 'stupsen', 'strecken', 'kratzen', 'gucken', 'trommeln', 'niesen', 'festhalten', 'graben', 'schreck']) {
    const w = erstelleWesen({ id: 'e', name: 'e', zustand: 'arbeitet', arbeitsArt: 'tippen' });
    w.spieleEinlage(art, 1);
    pruefe(w, art);
  }
});

it('steht nach jeder Einlage wieder richtig da', () => {
  const hand = holeModell('hand');
  for (const art of ['jonglieren', 'tanzen', 'fangen', 'stupsen', 'strecken', 'kratzen', 'gucken', 'trommeln', 'niesen', 'festhalten']) {
    const w = erstelleWesen({ id: 'd', name: 'd', zustand: 'arbeitet', arbeitsArt: 'tippen' });
    const haende = [];
    w.gruppe.traverse((o) => o.geometry === hand && haende.push(o));
    w.setzePosition({ x: 0, y: 0, z: 0 });
    let min = Infinity;
    let unterschied = 0;
    const ruhe = haende.map((h) => h.position.clone());
    w.spieleEinlage(art, -1);
    for (let i = 0; i < 420; i += 1) {
      w.aktualisiere(1 / 60, i / 60);
      unterschied = Math.max(unterschied, ...haende.map((h, k) => h.position.distanceTo(ruhe[k])));
      for (let a = 0; a < 5; a += 1) for (let b = a + 1; b < 5; b += 1) min = Math.min(min, haende[a].position.distanceTo(haende[b].position));
    }
    assert.ok(unterschied > 0.2, `${art} bewegt nichts`);
    assert.ok(min > 0.45, `${art}: Hände nur ${min.toFixed(2)} auseinander`);
    const modell = w.gruppe.children[0];
    assert.deepEqual([modell.rotation.x, modell.rotation.y, modell.rotation.z], [0, 0, 0]);
    assert.equal(modell.position.y, 0);
  }
});

describe('Aufgaben-Text', () => {
  it('bleibt kurz und schneidet nicht an Dateinamen', () => {
    assert.equal(arbeitsText({ aufgabeVoll: 'Räume in bau.mjs und Zusammenbau. Danach alles prüfen.' }), 'Räume in bau.mjs und Zusammenbau');
    assert.equal(arbeitsText({ rolle: 'beobachter', aufgabeVoll: 'Du bist der Monitor' }), 'Passt auf, dass keiner feststeckt');
    assert.ok(arbeitsText({ aufgabeVoll: 'wort '.repeat(60) }).length <= 72);
    assert.equal(arbeitsText({}), '');
  });
});
