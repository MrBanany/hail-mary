import { erstelleWesen } from './wesen.mjs';
import * as THREE from './vendor/three.module.min.js';

// Der Ausbruch: Leuchtende Mikroben entkommen aus dem Hauptschiff und fressen ein Loch in die Goldfäden.
// Ein Stück bricht ab. Ein Steinwesen und der Astronaut sperren sie ein, dann wachsen die Fäden nach.
// Das Loch selbst rechnet die Grafikkarte (uBefall in schiff.mjs).

const ANZAHL = 110;
const TRUEMMER = 16;
export const WARNUNG_S = 10;
const RADIUS = 6;

const weich = (x) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

/** Wie weit das Loch gefressen ist (0..1). anteil = Fortschritt der Phase. */
export function lochVon(phase, anteil) {
  if (phase === 'warnung') return 0.6 * weich((anteil - 0.5) * 2);
  if (phase === 'hin') return 0.6 + 0.4 * weich(anteil);
  if (phase === 'arbeit') return 1 - weich((anteil - 0.25) / 0.65);
  return 0;
}

export function erstelleMikroben(eltern, befall) {
  const gruppe = new THREE.Group();
  gruppe.visible = false;
  eltern.add(gruppe);
  const zufall = (i) => {
    const s = Math.sin(i * 91.7 + 4.3) * 43758.5453;
    return s - Math.floor(s);
  };
  const farbe = new THREE.Color();

  const formMikrobe = new THREE.IcosahedronGeometry(1, 1);
  const matMikrobe = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mikroben = new THREE.InstancedMesh(formMikrobe, matMikrobe, ANZAHL);
  for (let i = 0; i < ANZAHL; i += 1) mikroben.setColorAt(i, farbe.set([0x9be36a, 0x5fd6a0, 0xd7f08a][i % 3]));

  const formStueck = new THREE.BoxGeometry(1, 1, 1);
  const matStueck = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const truemmer = new THREE.InstancedMesh(formStueck, matStueck, TRUEMMER);
  for (let i = 0; i < TRUEMMER; i += 1) truemmer.setColorAt(i, farbe.set([0xe0ab68, 0x9a6438, 0x6b4427][i % 3]));

  // Leuchtring, der den Befall einsperrt und enger wird
  const formRing = new THREE.TorusGeometry(1, 0.012, 6, 64);
  const matRing = new THREE.MeshBasicMaterial({ color: 0x4fd0c0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const ringe = [new THREE.Mesh(formRing, matRing), new THREE.Mesh(formRing, matRing)];
  for (const m of [mikroben, truemmer]) m.frustumCulled = false;

  const helfer = erstelleWesen({ id: '__helfer__', name: 'Helfer', zustand: 'arbeitet', immerKugel: true });
  helfer.setzeGroesse(1.15);
  const helferPlatz = new THREE.Group();
  helferPlatz.add(helfer.gruppe);
  gruppe.add(mikroben, truemmer, ...ringe, helferPlatz);

  const obj = new THREE.Object3D();
  const ziel = new THREE.Vector3();

  /** quelle: Kabine des Hauptschiffs, ort: Mitte des Lochs, fang: hier werden die Mikroben eingesammelt. */
  function aktualisiere(dt, zeit, phase, anteil, quelle, ort, fang) {
    gruppe.visible = true;
    const loch = lochVon(phase, anteil);
    const arbeit = phase === 'arbeit' ? anteil : phase === 'heim' ? 1 : 0;
    befall.set(ort.x, ort.y, loch * RADIUS, weich((arbeit - 0.2) * 4));

    for (let i = 0; i < ANZAHL; i += 1) {
      // Erst strömen sie in einer Wolke herüber, dann wimmeln sie im Loch
      const an = phase === 'warnung' ? weich(anteil * 1.75 - zufall(i) * 0.6) : 1;
      const w = zufall(i + 200) * Math.PI * 2 + zeit * (0.25 + zufall(i + 300) * 0.5) * (i % 2 ? 1 : -1);
      const r = (0.25 + 0.75 * Math.sqrt(zufall(i + 100))) * (0.8 + loch * RADIUS * 0.95);
      ziel.set(ort.x + Math.cos(w) * r * 1.25, ort.y + Math.sin(w * 1.3 + i) * r * 0.85, 1.7 + Math.sin(zeit + i) * 0.5);
      const weg = weich((arbeit - 0.22 - zufall(i + 400) * 0.45) / 0.22);
      obj.position.lerpVectors(quelle, ziel, an).lerp(fang, weg);
      const bogen = Math.sin(an * Math.PI);
      obj.position.x += bogen * (3 + zufall(i + 500) * 4);
      obj.position.y += bogen * (zufall(i + 600) - 0.5) * 3;
      obj.position.z += bogen * 2;
      const da = Math.min(1, an * 8) * (1 - weg);
      obj.scale.setScalar(da * (0.08 + zufall(i + 700) ** 2 * 0.18) * (1 + Math.sin(zeit * 3 + i) * 0.2) + 0.0001);
      obj.rotation.set(0, 0, 0);
      obj.updateMatrix();
      mikroben.setMatrixAt(i, obj.matrix);
    }
    mikroben.instanceMatrix.needsUpdate = true;
    mikroben.visible = arbeit < 1;

    // Ein Bündel bricht ab, treibt davon und wird am Ende wieder eingesetzt
    const ab = phase === 'warnung' ? 0 : phase === 'hin' ? weich(anteil * 1.2) : 1 - weich((arbeit - 0.3) / 0.5);
    truemmer.visible = ab > 0.001;
    const [c, s] = [Math.cos(-ab * 0.55), Math.sin(-ab * 0.55)];
    for (let i = 0; i < TRUEMMER && truemmer.visible; i += 1) {
      const [x, y] = [(zufall(i + 800) - 0.5) * 2.2, (zufall(i + 900) - 0.5) * 1.5];
      const lose = 1 + ab * 0.5;
      obj.position.set(ort.x + 1 + ab * 4.6 + (x * c - y * s) * lose, ort.y + ab * 2.4 + (x * s + y * c) * lose, 1.6 + ab * 1.5);
      obj.rotation.set(0, 0, -ab * (0.55 + (zufall(i + 950) - 0.5) * 1.1) + Math.sin(zeit * 0.4 + i) * 0.05 * ab);
      obj.scale.set(1.6 + zufall(i + 850) * 2.2, 0.05 + zufall(i + 870) * 0.07, 0.07);
      obj.updateMatrix();
      truemmer.setMatrixAt(i, obj.matrix);
    }
    truemmer.instanceMatrix.needsUpdate = true;

    matRing.opacity = weich(arbeit * 8) * (1 - weich((arbeit - 0.86) * 8)) * 0.32;
    ringe.forEach((ring, i) => {
      ring.visible = matRing.opacity > 0.01;
      ring.position.set(ort.x, ort.y, 2.1 + i * 0.25);
      ring.rotation.set(0.35 * Math.sin(zeit * 0.7 + i * 2), 0.35 * Math.cos(zeit * 0.6 + i * 2), 0);
      ring.scale.setScalar(0.5 + loch * RADIUS * (1.02 + i * 0.08));
    });

    // Das Steinwesen kommt in seiner Kugel aus dem Schiff
    const da = phase === 'warnung' ? 0 : phase === 'hin' ? weich(anteil * 1.1) : phase === 'arbeit' ? 1 : 1 - weich(anteil * 1.3);
    helferPlatz.visible = da > 0.01;
    helferPlatz.position.set(ort.x - 6.5 + da * 3.2, ort.y - 1.6 + Math.sin(zeit * 0.9) * 0.15, 2.2);
    helferPlatz.scale.setScalar(Math.max(0.01, da) * 1.25);
    if (helferPlatz.visible) helfer.aktualisiere(dt, zeit, false);
  }

  function aus() {
    gruppe.visible = false;
    befall.z = 0;
  }

  return {
    gruppe,
    aktualisiere,
    aus,
    entsorge() {
      aus();
      eltern.remove(gruppe);
      helfer.entsorge();
      for (const r of [mikroben, truemmer, formMikrobe, matMikrobe, formStueck, matStueck, formRing, matRing]) r.dispose();
    },
  };
}
