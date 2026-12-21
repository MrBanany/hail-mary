import assert from 'node:assert/strict';
import { it } from 'node:test';
import { erstelleEreignisse } from '../sidecars/hail-mary/public/ereignisse.mjs';
import { erstelleNotfaelle } from '../sidecars/hail-mary/public/notfall.mjs';
import * as THREE from '../sidecars/hail-mary/public/vendor/three.module.min.js';

const kamera = new THREE.PerspectiveCamera(42, 1.6);
kamera.position.set(0, 1.5, 22);
const raum = { id: 'a', cx: 0, cy: 0.4, breite: 6, hoehe: 3.7, floorY: -1.4 };

it('Menü: Ruhe lässt nichts von selbst kommen, starte wählt genau dieses und lässt das alte ausklingen', () => {
  const e = erstelleEreignisse(new THREE.Group());
  e.setzeZufall(false);
  let t = 0;
  let r;
  const schritt = (s) => {
    for (const ende = t + s; t < ende; t += 0.1) r = e.aktualisiere(0.1, t, false, kamera, false);
    return r;
  };
  assert.equal(schritt(900).art, null);
  e.starte('gibtsnicht');
  assert.equal(schritt(5).art, null);
  e.starte('sturm');
  assert.equal(schritt(0.1).wunsch, null);
  assert.equal(schritt(10).art, 'sturm');
  e.starte('strom'); // der Sturm klingt aus, ohne dass es springt
  let davor = r.staerke;
  let neu = null;
  for (let i = 0; i < 80 && !neu; i += 1) {
    schritt(0.1);
    if (r.art === 'sturm') {
      assert.equal([r.endet, r.wunsch].join(), 'true,strom');
      assert.ok(r.staerke <= davor + 1e-9, 'wird nur leiser');
      davor = r.staerke;
    } else if (r.art) neu = r;
  }
  assert.equal(neu?.art, 'strom');
  e.starte('strom'); // dasselbe nochmal: nichts passiert
  assert.equal(schritt(2).endet, false);
  e.setzeZufall(false); // Ruhe beendet auch, was läuft
  assert.equal(schritt(5).art, null);
  e.setzeZufall(true);
  let kam = false;
  for (let i = 0; i < 9000; i += 1) kam ||= Boolean(schritt(0.1).art);
  assert.ok(kam, 'im Zufall kommt wieder etwas');
});

it('Menü: Notfälle werden sauber beendet, der Astronaut ist danach wieder zu Hause', () => {
  const schiff = new THREE.Group();
  const n = erstelleNotfaelle(new THREE.Group(), schiff, () => [raum]);
  const a = n.gruppe.children[0];
  let t = 0;
  let r;
  const bis = (test, max = 120) => {
    for (const ende = t + max; t < ende; t += 0.1) {
      r = n.aktualisiere(0.1, t, false);
      if (test(r)) return r;
    }
    throw new Error('kam nicht dazu');
  };
  n.setzeZufall(false);
  for (let i = 0; i < 9000; i += 1, t += 0.1) assert.equal(n.aktualisiere(0.1, t, false).art, null);
  n.starte('leck');
  assert.equal(bis((x) => x.art).art, 'leck');
  bis((x) => x.unterwegs);
  for (let i = 0; i < 20; i += 1, t += 0.1) r = n.aktualisiere(0.1, t, false); // ein Stück hinaus
  n.starte('besuch'); // mitten im Flug nach draußen: er dreht um, ohne zu springen
  let alt = a.position.clone();
  assert.equal(bis((x) => x.endet).wunsch, 'besuch');
  while (r.art === 'leck') {
    t += 0.1;
    r = n.aktualisiere(0.1, t, false);
    if (!r.art) break;
    assert.ok(a.position.distanceTo(alt) < 1.5, 'kein Sprung');
    alt = a.position.clone();
  }
  assert.equal(bis((x) => x.art).art, 'besuch');
  // Während der Arbeit wählen: wird zügig fertig (geschafft), er fliegt heim, dann kommt das Neue
  bis((x) => x.art === 'besuch' && x.unterwegs);
  n.starte('kurzschluss');
  bis((x) => x.geschafft);
  assert.equal(bis((x) => x.art === 'kurzschluss').art, 'kurzschluss');
  n.setzeZufall(false); // Ruhe: was läuft, geht zu Ende
  r = bis((x) => !x.art);
  assert.equal(r.unterwegs, false);
  assert.equal(n.gruppe.visible, false);
  n.starte('gibtsnicht');
  for (let i = 0; i < 200; i += 1, t += 0.1) assert.equal(n.aktualisiere(0.1, t, false).art, null);
  n.entsorge();
});

it('Menü: stoppe schaltet aus, was läuft', () => {
  const e = erstelleEreignisse(new THREE.Group());
  const n = erstelleNotfaelle(new THREE.Group(), new THREE.Group(), () => [raum]);
  e.setzeZufall(false);
  n.setzeZufall(false);
  e.starte('ente');
  n.starte('leck');
  let [a, b, t] = [null, null, 0];
  const bis = (ende) => {
    for (; t < ende; t += 0.1) [a, b] = [e.aktualisiere(0.1, t, false, kamera, false), n.aktualisiere(0.1, t, false)];
  };
  bis(6);
  assert.deepEqual([a.art, b.art], ['ente', 'leck']);
  e.stoppe();
  n.stoppe();
  bis(6.2);
  assert.ok(a.endet && b.endet, 'hört sofort auf');
  bis(25);
  assert.deepEqual([a.art, b.art], [null, null]);
});
