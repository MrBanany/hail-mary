import * as THREE from './vendor/three.module.min.js';

// Sparmodus für schwache PCs: gleiche Szene mit einfacher Beleuchtung.
// Farben und Leuchten hängen am Original, deshalb laufen alle Animationen weiter.

const einfach = new WeakMap();

function einfachesMaterial(voll) {
  if (!einfach.has(voll)) {
    const m = new THREE.MeshLambertMaterial({
      vertexColors: voll.vertexColors,
      flatShading: voll.flatShading,
      transparent: voll.transparent,
      depthWrite: voll.depthWrite,
      side: voll.side,
      map: voll.map,
      emissiveMap: voll.emissiveMap,
    });
    m.onBeforeCompile = voll.onBeforeCompile; // z. B. die aufschiebbare Wand des Hauptschiffs
    m.color = voll.color;
    m.emissive = voll.emissive;
    for (const feld of ['opacity', 'emissiveIntensity']) Object.defineProperty(m, feld, { get: () => voll[feld], set() {} });
    voll.addEventListener('dispose', () => m.dispose());
    einfach.set(voll, m);
  }
  return einfach.get(voll);
}

/** Tauscht alle aufwendigen Materialien gegen einfache oder zurück. Mehrfach aufrufen schadet nicht. */
export function setzeEinfacheMaterialien(szene, an) {
  szene.traverse((o) => {
    if (an && o.material?.isMeshStandardMaterial) {
      o.userData.voll = o.material;
      o.material = einfachesMaterial(o.material);
    } else if (!an && o.userData.voll) {
      o.material = o.userData.voll;
      delete o.userData.voll;
    }
  });
}
