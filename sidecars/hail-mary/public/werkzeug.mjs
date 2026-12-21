import * as THREE from './vendor/three.module.min.js';

// Was die Wesen in ihrem Themenraum in die Hand nehmen. Mitte im Nullpunkt, etwa 0,5 groß.

const stoff = (color, extra) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.7, ...extra });
const holz = stoff(0x8a6440);
const papier = stoff(0xe4dac6);
const metall = stoff(0xb0753c, { metalness: 0.4, roughness: 0.4 });
const dunkel = stoff(0x2c2a30);
const rot = stoff(0xb05a48);
const petrol = stoff(0x3f8480);
const ocker = stoff(0xc79a52);
const gold = stoff(0xe9b655, { metalness: 0.35, roughness: 0.35, emissive: 0x4a3008 });
const saft = stoff(0x6fe0cf, { emissive: 0x2a9a8a });
const glas = stoff(0xdff5f0, { transparent: true, opacity: 0.35, depthWrite: false, roughness: 0.1 });

const kiste = (...m) => new THREE.BoxGeometry(...m);
const rohr = (oben, unten, h, n = 10) => new THREE.CylinderGeometry(oben, unten, h, n);

// [Form, Material, [x, y, z], [rx, ry, rz]]
const TEILE = {
  labor: () => [
    [rohr(0.05, 0.2, 0.3), glas, [0, 0, 0]],
    [rohr(0.12, 0.18, 0.16), saft, [0, -0.06, 0]],
    [rohr(0.05, 0.05, 0.2), glas, [0, 0.24, 0]],
    [rohr(0.07, 0.07, 0.03), metall, [0, 0.34, 0]],
  ],
  musik: () => [
    [new THREE.SphereGeometry(0.11, 8, 6), gold, [-0.14, -0.16, 0]],
    [new THREE.SphereGeometry(0.11, 8, 6), gold, [0.18, -0.1, 0]],
    [kiste(0.04, 0.44, 0.04), gold, [-0.05, 0.06, 0]],
    [kiste(0.04, 0.44, 0.04), gold, [0.27, 0.12, 0]],
    [kiste(0.36, 0.08, 0.05), gold, [0.11, 0.3, 0], [0, 0, 0.18]],
  ],
  bibliothek: () => [
    [kiste(0.46, 0.09, 0.32), rot, [0, -0.14, 0]],
    [kiste(0.4, 0.1, 0.3), petrol, [0.02, -0.04, 0], [0, 0.25, 0]],
    [kiste(0.42, 0.08, 0.28), ocker, [-0.02, 0.05, 0], [0, -0.15, 0]],
    [kiste(0.22, 0.02, 0.3), papier, [-0.1, 0.16, 0], [0, 0, -0.25]],
    [kiste(0.22, 0.02, 0.3), papier, [0.1, 0.16, 0], [0, 0, 0.25]],
  ],
  atelier: () => [
    [rohr(0.24, 0.24, 0.04, 12), holz, [0, 0, 0], [1.2, 0, 0]],
    ...[rot, ocker, petrol, papier].map((m, i) => [new THREE.SphereGeometry(0.055, 6, 5), m, [Math.cos(i * 1.3) * 0.14, Math.sin(i * 1.3) * 0.14, 0.05]]),
    [rohr(0.015, 0.015, 0.42, 5), ocker, [0.26, 0.12, 0.06], [0, 0, -0.4]],
    [new THREE.ConeGeometry(0.035, 0.1, 6), rot, [0.35, 0.34, 0.06], [0, 0, -0.4]],
  ],
  technik: () => [
    [new THREE.TorusGeometry(0.16, 0.055, 5, 12), metall, [0, 0, 0]],
    ...Array.from({ length: 8 }, (_, i) => [kiste(0.09, 0.08, 0.09), metall, [Math.cos(i * 0.785) * 0.23, Math.sin(i * 0.785) * 0.23, 0], [0, 0, i * 0.785]]),
    [rohr(0.07, 0.07, 0.12), saft, [0, 0, 0], [Math.PI / 2, 0, 0]],
  ],
  karten: () => [
    [kiste(0.54, 0.36, 0.02), papier, [0, 0, 0]],
    [rohr(0.035, 0.035, 0.42), holz, [-0.28, 0, 0]],
    [rohr(0.035, 0.035, 0.42), holz, [0.28, 0, 0]],
    [new THREE.CircleGeometry(0.1, 7), petrol, [-0.1, 0.03, 0.015]],
    [new THREE.CircleGeometry(0.07, 6), ocker, [0.1, -0.06, 0.015]],
    [new THREE.ConeGeometry(0.03, 0.1, 6), rot, [0.12, 0.06, 0.03], [Math.PI, 0, 0]],
  ],
  zahlen: () => [
    [rohr(0.23, 0.23, 0.05, 16), gold, [0, 0.02, 0], [Math.PI / 2, 0, 0]],
    [new THREE.TorusGeometry(0.19, 0.018, 4, 16), ocker, [0, 0.02, 0.03]],
    ...[0.1, 0.17, 0.24].map((h, i) => [kiste(0.05, h, 0.03), dunkel, [-0.08 + i * 0.08, -0.08 + h / 2, 0.035]]),
  ],
};

/** Baut den Gegenstand für einen Themenraum. merke(geometrie) räumt sie später mit dem Wesen auf. */
export function baueWerkzeug(art, merke) {
  return TEILE[art]().map(([form, material, ort, drehung = [0, 0, 0]]) => {
    const teil = new THREE.Mesh(merke(form), material);
    teil.position.set(...ort);
    teil.rotation.set(...drehung);
    return teil;
  });
}
