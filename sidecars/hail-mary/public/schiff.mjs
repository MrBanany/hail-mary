import * as THREE from './vendor/three.module.min.js';
import { EREIGNISSE } from './ereignisse.mjs';
import { holeModell } from './laden.mjs';
import { HINTERGRUND } from './hintergrund.mjs';
import { erstelleHimmel } from './himmel.mjs';

// Deterministischer Zufallsgenerator für reproduzierbare Formen und Sterne
function erstelleZufall(seed = 1337) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function erstelleSternTextur() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(16, 16, 0.5, 16, 16, 15);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.32, 'rgba(235, 240, 255, 0.72)');
  grad.addColorStop(0.7, 'rgba(190, 200, 235, 0.14)');
  grad.addColorStop(1, 'rgba(19, 15, 30, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function erstelleNebelTextur(innenFarbe, aussenFarbe) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, innenFarbe);
  grad.addColorStop(0.5, aussenFarbe);
  grad.addColorStop(1, 'rgba(19, 15, 30, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function erstelleSchiff(elternGruppe, optionen = {}) {
  const gruppe = new THREE.Group();
  gruppe.name = 'raumschiff-huelle';
  if (elternGruppe && typeof elternGruppe.add === 'function') {
    elternGruppe.add(gruppe);
  }

  const huelleGruppe = new THREE.Group();
  huelleGruppe.name = 'schiff-struktur';
  gruppe.add(huelleGruppe);

  const himmelGruppe = new THREE.Group();
  himmelGruppe.name = 'sternenhimmel';
  gruppe.add(himmelGruppe);

  // Dauerhafte Ressourcen (überleben Layout-Updates)
  const dauerhafteRessourcen = [];
  const tempRessourcen = [];

  function merkeDauerhaft(r) {
    if (r) dauerhafteRessourcen.push(r);
    return r;
  }

  function merkeTemp(r) {
    if (r) tempRessourcen.push(r);
    return r;
  }

  // Materialien (handwerklich ISS/Sojus-Stil + dunkler Fels + Kristalltunnel)
  // Fäden mit wanderndem Lichtglanz: läuft wie eine gezupfte Saite durchs Schiff, komplett auf der Grafikkarte
  const zeitWert = { value: 0 };
  const befall = { value: new THREE.Vector4() }; // Loch der Mikroben: x, y, Radius, Heilung 0..1
  const strom = { value: 0 }; // Stärke des großen roten Stroms
  const wuchs = { value: 0 }; // 0..1: Wird das Schiff größer, spannen sich die Fäden neu
  // Fäden und Streben können angefressen werden (mikroben.mjs) und schimmern rot, wenn der Strom vorbeizieht
  function wirdAngegriffen(shader) {
    Object.assign(shader.uniforms, { uZeit: zeitWert, uBefall: befall, uStrom: strom });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vOrt;')
      .replace('#include <project_vertex>', 'vOrt = (instanceMatrix * vec4(transformed, 1.0)).xy;\n#include <project_vertex>');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uZeit;\nuniform vec4 uBefall;\nuniform float uStrom;\nvarying vec2 vOrt;')
      .replace(
        'vec4 diffuseColor = vec4( diffuse, opacity );',
        `vec4 diffuseColor = vec4( diffuse, opacity );
        float rand = 9.0;
        if (uBefall.z > 0.01) {
          float zacken = fract(sin(floor(vOrt.y * 9.0) * 78.2) * 437.5) * 1.5 + sin(vOrt.x * 2.3 + uZeit * 0.5) * 0.25;
          rand = length((vOrt - uBefall.xy) * vec2(0.8, 1.15)) + zacken - uBefall.z;
          if (rand < 0.0) discard;
        }`
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        gl_FragColor.rgb += mix(vec3(0.35, 0.95, 0.3), vec3(1.0, 0.72, 0.35), uBefall.w) * smoothstep(0.9, 0.0, rand);
        gl_FragColor.rgb += vec3(0.2, 0.02, 0.015) * uStrom * (0.35 + 0.35 * sin(vOrt.x * 0.22 + vOrt.y * 0.5 + uZeit * 0.9));`
      );
  }
  const matFaden = merkeDauerhaft(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  matFaden.onBeforeCompile = (shader) => {
    shader.uniforms.uZeit = zeitWert;
    shader.uniforms.uWuchs = wuchs;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWuchs;\nvarying float vLang;\nvarying float vLos;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vLang = (instanceMatrix * vec4(position, 1.0)).x;
        vLos = fract(sin(instanceMatrix[3].y * 91.7 + instanceMatrix[3].z * 37.3) * 4375.5);
        transformed.x *= smoothstep(0.0, 1.0, uWuchs * 2.0 - vLos);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLang;\nvarying float vLos;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float lauf = fract(vLang * 0.016 * (vLos > 0.5 ? 1.0 : -1.0) - uZeit * (0.03 + vLos * 0.05) + vLos * 13.0);
        diffuseColor.rgb += vec3(0.9, 0.68, 0.44) * pow(smoothstep(0.9, 1.0, lauf), 2.0) * step(0.7, fract(vLos * 7.0)) * 0.55;`
      );
    wirdAngegriffen(shader);
  };
  const matRippe = merkeDauerhaft(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.35 })
  );
  matRippe.onBeforeCompile = wirdAngegriffen;
  const matGold = merkeDauerhaft(new THREE.MeshStandardMaterial({ color: 0xc8923f, emissive: 0x3a1e08, roughness: 0.36, metalness: 0.55, side: THREE.DoubleSide, transparent: true }));
  const sternTextur = merkeDauerhaft(erstelleSternTextur());
  const nebelTexturViolett = merkeDauerhaft(
    erstelleNebelTextur('rgba(66, 42, 110, 0.35)', 'rgba(38, 24, 68, 0.12)')
  );
  const nebelTexturMagenta = merkeDauerhaft(
    erstelleNebelTextur('rgba(255, 162, 62, 0.22)', 'rgba(92, 36, 99, 0.08)')
  );

  // Animierte Referenzen
  let sternAkzentMaterial = null;

  // --- Ruhiger Sternenhimmel (einmalig aufgebaut, spannt weiten Bereich im All) ---
  function baueSternenhimmel() {
    const zufall = erstelleZufall(20261221);

    // Schicht 1: Viele ruhige, feine Hintergrundsterne
    const anzahlBasis = 360;
    const posBasis = new Float32Array(anzahlBasis * 3);
    const farbenBasis = new Float32Array(anzahlBasis * 3);
    const sternFarben = [
      new THREE.Color(0xdce6ff), // kühles Sternenweiß
      new THREE.Color(0xb8ceff), // blassblau
      new THREE.Color(0xf2e8dc), // sanftes Warmweiß
      new THREE.Color(0xd4bcf0), // dezentes Lavendel
    ];

    for (let i = 0; i < anzahlBasis; i++) {
      posBasis[i * 3] = (zufall() - 0.5) * 145;
      posBasis[i * 3 + 1] = (zufall() - 0.5) * 95;
      posBasis[i * 3 + 2] = -16 - zufall() * 32;

      const c = sternFarben[Math.floor(zufall() * sternFarben.length)];
      const helligkeit = 0.45 + zufall() * 0.55;
      farbenBasis[i * 3] = c.r * helligkeit;
      farbenBasis[i * 3 + 1] = c.g * helligkeit;
      farbenBasis[i * 3 + 2] = c.b * helligkeit;
    }

    const geoBasis = merkeDauerhaft(new THREE.BufferGeometry());
    geoBasis.setAttribute('position', new THREE.BufferAttribute(posBasis, 3));
    geoBasis.setAttribute('color', new THREE.BufferAttribute(farbenBasis, 3));

    const matBasis = merkeDauerhaft(
      new THREE.PointsMaterial({
        size: 0.48,
        ...(sternTextur ? { map: sternTextur } : {}),
        vertexColors: true,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        sizeAttenuation: true,
      })
    );

    const punkteBasis = new THREE.Points(geoBasis, matBasis);
    punkteBasis.name = 'sterne-basis';
    himmelGruppe.add(punkteBasis);

    // Schicht 2: Wenige sanft funkelnde Akzentsterne
    const anzahlAkzent = 56;
    const posAkzent = new Float32Array(anzahlAkzent * 3);
    const farbenAkzent = new Float32Array(anzahlAkzent * 3);

    for (let i = 0; i < anzahlAkzent; i++) {
      posAkzent[i * 3] = (zufall() - 0.5) * 130;
      posAkzent[i * 3 + 1] = (zufall() - 0.5) * 85;
      posAkzent[i * 3 + 2] = -14 - zufall() * 20;

      const c = sternFarben[Math.floor(zufall() * sternFarben.length)];
      farbenAkzent[i * 3] = c.r;
      farbenAkzent[i * 3 + 1] = c.g;
      farbenAkzent[i * 3 + 2] = c.b;
    }

    const geoAkzent = merkeDauerhaft(new THREE.BufferGeometry());
    geoAkzent.setAttribute('position', new THREE.BufferAttribute(posAkzent, 3));
    geoAkzent.setAttribute('color', new THREE.BufferAttribute(farbenAkzent, 3));

    sternAkzentMaterial = merkeDauerhaft(
      new THREE.PointsMaterial({
        size: 0.82,
        ...(sternTextur ? { map: sternTextur } : {}),
        vertexColors: true,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        sizeAttenuation: true,
      })
    );

    const punkteAkzent = new THREE.Points(geoAkzent, sternAkzentMaterial);
    punkteAkzent.name = 'sterne-akzent';
    himmelGruppe.add(punkteAkzent);

    // Schicht 3: Sehr dezente Tiefen-Nebelwolken im fernen All (kaum merklich, beruhigend)
    if (nebelTexturViolett && nebelTexturMagenta) {
      const nebelDaten = [
        { x: -18, y: 12, z: -36, s: 44, tex: nebelTexturViolett, op: 0.24 },
        { x: 22, y: -10, z: -38, s: 48, tex: nebelTexturMagenta, op: 0.16 },
        { x: 4, y: 16, z: -42, s: 52, tex: nebelTexturViolett, op: 0.18 },
      ];
      for (const n of nebelDaten) {
        const mat = merkeDauerhaft(
          new THREE.SpriteMaterial({
            map: n.tex,
            transparent: true,
            opacity: n.op,
            depthWrite: false,
          })
        );
        const sprite = new THREE.Sprite(mat);
        sprite.position.set(n.x, n.y, n.z);
        sprite.scale.set(n.s, n.s * 0.65, 1);
        himmelGruppe.add(sprite);
      }
    }
  }

  baueSternenhimmel();

  function leereHuelle() {
    while (huelleGruppe.children.length > 0) {
      huelleGruppe.remove(huelleGruppe.children[0]);
    }
    for (const r of tempRessourcen) {
      if (r && typeof r.dispose === 'function') r.dispose();
    }
    tempRessourcen.length = 0;
  }

  // --- Hülle: zwei gespiegelte Flügel aus tausenden Fäden und die Goldrippen, Bauplan in fels.mjs ---
  function baueFadenHuelle(feld) {
    const zufall = erstelleZufall(4711);
    const { halbB, spitze, spalt, huelle, hohl } = feld;
    const wuerfel = merkeTemp(new THREE.BoxGeometry(1, 1, 1));
    const obj = new THREE.Object3D();
    const farbe = new THREE.Color();
    const dunkel = new THREE.Color(0x1a100a);
    const bronze = new THREE.Color(0x754522);
    const gold = new THREE.Color(0xffbe68);

    // Ein Zeichenaufruf pro Sorte. setze() liefert null für "auslassen".
    function instanzen(anzahl, material, setze) {
      const mesh = new THREE.InstancedMesh(wuerfel, material, anzahl);
      let n = 0;
      for (let i = 0; i < anzahl; i += 1) {
        const teil = setze(i);
        if (!teil) continue;
        const { seite, xa, xb, ya, yb, hoch, tief, z } = teil;
        obj.position.set((xa + xb) / 2, (seite * (ya + yb)) / 2, z);
        obj.rotation.z = Math.atan2(seite * (yb - ya), xb - xa);
        obj.scale.set(Math.hypot(xb - xa, yb - ya), hoch, tief);
        obj.updateMatrix();
        mesh.setMatrixAt(n, obj.matrix);
        // Zur Mitte hin fängt das Schiff mehr Licht, die Spitzen verlieren sich im Dunkeln
        mesh.setColorAt(n, farbe.multiplyScalar((1.3 - 0.85 * Math.min(1, Math.abs(obj.position.x) / spitze)) * (seite > 0 ? 1.1 : 0.75)));
        n += 1;
      }
      mesh.userData.voll = n;
      mesh.count = sparsam ? weniger(n) : n;
      mesh.frustumCulled = false;
      merkeTemp(mesh);
      huelleGruppe.add(mesh);
    }
    // Der Flügel besteht aus Lagen. Jede reicht links und rechts verschieden weit: So fransen die Enden stufig aus
    const dicke = huelle(0);
    const LAGE = 0.62;
    const lagen = new Map();
    function lageVon(seite, y) {
      const id = seite * (Math.floor(y / LAGE) + 1);
      if (!lagen.has(id)) lagen.set(id, { links: 0.72 + zufall() * 0.42, rechts: 0.72 + zufall() * 0.42, hell: zufall() });
      return lagen.get(id);
    }
    const drin = (seite, x, y) => {
      const lage = lageVon(seite, y);
      const gestreckt = x / (x < 0 ? lage.links : lage.rechts);
      return y > spalt(x) && Math.abs(gestreckt) < spitze && y < huelle(gestreckt);
    };
    function faden(lang, hinten) {
      const seite = zufall() < 0.5 ? -1 : 1;
      const x = (zufall() < 0.5 ? -1 : 1) * zufall() ** 0.85 * spitze * 1.1;
      const y = spalt(x) + zufall() * (huelle(x) - spalt(x));
      const lage = lageVon(seite, y);
      // Vor den Höhlen bleibt der Flügel offen, hinten laufen die Fäden durch
      const frei = (px) => drin(seite, px, y) && (hinten || hohl(px, seite * y) > 0.7);
      if (!frei(x)) return null;
      let [xa, xb] = [x, x];
      while (x - xa < lang && frei(xa - 0.5)) xa -= 0.5;
      while (xb - x < lang && frei(xb + 0.5)) xb += 0.5;
      if (xb - xa < 1.5) return null;
      const aussen = (y - spalt(x)) / (huelle(x) - spalt(x));
      return { seite, xa, xb, ya: y, yb: y, lage, z: 2.2 * Math.sin(Math.PI * Math.min(1, 0.1 + aussen * 0.85)) };
    }
    const gross = Math.min(1.5, (spitze * dicke) / 1900);

    // 1. Dunkle Rückseite, durch die an den Rändern das All scheint
    instanzen(Math.round(2600 * gross), matRippe, () => {
      const t = faden(3 + zufall() * 9, true);
      if (!t) return null;
      farbe.copy(dunkel).lerp(bronze, zufall() ** 2 * 0.4).multiplyScalar(0.6);
      const hoch = 0.2 + zufall() * 0.6;
      return { ...t, hoch, tief: 0.4, z: -5.6 + zufall() * 1.6 };
    });
    // 2. Bündel aus Stäben geben dem Flügel Körper
    instanzen(Math.round(1700 * gross), matRippe, () => {
      const t = faden(2 + zufall() * 8, false);
      if (!t) return null;
      farbe.copy(dunkel).lerp(bronze, 0.1 + zufall() ** 1.6 * 0.55 + t.lage.hell * 0.3);
      const dick = 0.05 + zufall() ** 2 * 0.16;
      return { ...t, hoch: dick, tief: dick * 2, z: t.z - 1.4 + zufall() * 1.6 };
    });
    // 3. Tausende feine Fäden, einzelne Lagen leuchten golden
    instanzen(Math.round(9000 * gross), matFaden, () => {
      const t = faden(1.5 + zufall() * 8, false);
      if (!t) return null;
      const hell = zufall() ** 2.6 * (0.4 + t.lage.hell * 0.85);
      farbe.copy(dunkel).lerp(bronze, 0.3 + hell * 0.7);
      if (hell > 0.42) farbe.lerp(gold, Math.min(1, (hell - 0.42) * 2));
      const dick = 0.025 + zufall() ** 4 * 0.06;
      return { ...t, hoch: dick, tief: dick, z: t.z - 0.1 + zufall() * 1.1 };
    });
    // 4. Einzelne lange Fäden stehen an den Enden weit über
    instanzen(150, matFaden, (i) => {
      const seite = i % 2 ? 1 : -1;
      const x = (i % 4 < 2 ? -1 : 1) * (0.6 + zufall() * 0.42) * spitze;
      const y = spalt(x) + zufall() * (huelle(x) - spalt(x)) * 1.1;
      const l = 5 + zufall() * 10;
      farbe.copy(bronze).lerp(gold, zufall() * 0.7);
      return { seite, xa: x - l, xb: x + l, ya: y, yb: y, hoch: 0.06, tief: 0.06, z: zufall() };
    });

    baueRippen(spalt(0), dicke);

    // Das Hauptschiff schwebt mitten im Spalt, ohne Verbindung
    hauptschiff.userData.y = 0;
    hauptschiff.position.set(-0.2, 0, 2.2);

    const weit = spitze * 1.02;
    // Das ganze Schiff ist im Bild. Im schmalen Fenster zählt die Mitte mit den Höhlen (schmalX).
    return { minX: -weit, maxX: weit, schmalX: halbB + 5, minY: -dicke - 3, maxY: dicke + 3 };
  }

  /** Dicke Goldrippen: je sechs biegen sich in der Mitte um den oberen und den unteren Flügel. Der Spalt bleibt frei. */
  let rippenHoehe = 20;
  let rippen = null;
  let rippenAn = true;
  function baueRippen(innen, aussen) {
    rippenHoehe = aussen;
    const zufall = erstelleZufall(77);
    const ecken = [];
    const STUFEN = 30;
    const [mitte, halb] = [(innen + aussen) / 2, (aussen - innen) / 2 + 0.9];
    for (const seite of [-1, 1]) {
      for (const [ort, lang] of [[-7.6, 0.93], [-4.7, 1.05], [-2.1, 1.12], [0.4, 1.08], [3.4, 1.14], [7, 1]]) {
        const x0 = ort * (aussen / 17) + (zufall() - 0.5) * 0.6;
        const ringe = [];
        for (let j = 0; j <= STUFEN; j += 1) {
          // Unten beginnt die Rippe am Spalt, vorn wölbt sie sich, oben greift sie über die Kante nach hinten
          const w = -1.75 + (j / STUFEN) * 3.75;
          const hoch = w > 0 ? halb * lang : halb;
          const y = seite * (mitte + Math.sin(w) * hoch);
          const x = x0 + Math.cos(w) * ort * 0.09;
          const z = Math.cos(w) * 3.6 + 0.6;
          const breit = (0.3 + 0.16 * Math.max(0, Math.cos(w)) + (zufall() - 0.5) * 0.1) * (aussen / 17);
          const [ny, nz] = [seite * Math.sin(w), Math.cos(w)];
          const punkt = (q, a) => new THREE.Vector3(x + q * breit, y + ny * a * breit, z + nz * a * breit);
          ringe.push([punkt(-1, -0.6), punkt(-0.7, 0.6), punkt(0.7, 0.6), punkt(1, -0.6)]);
        }
        for (let j = 0; j < STUFEN; j += 1) {
          for (let q = 0; q < 4; q += 1) {
            const [u, v] = [ringe[j], ringe[j + 1]];
            const n = (q + 1) % 4;
            if (seite > 0) ecken.push(u[q], u[n], v[q], u[n], v[n], v[q]);
            else ecken.push(u[n], u[q], v[q], v[n], u[n], v[q]);
          }
        }
      }
    }
    const geo = merkeTemp(new THREE.BufferGeometry().setFromPoints(ecken));
    geo.computeVertexNormals();
    rippen = new THREE.Mesh(geo, matGold);
    rippen.visible = rippenAn;
    huelleGruppe.add(rippen);
  }

  // --- Hauptschiff: fliegt frei neben dem Fadenschiff und steht für die Hauptsitzung ---
  const matModell = merkeDauerhaft(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.12 }));
  const matFenster = merkeDauerhaft(new THREE.MeshBasicMaterial({ vertexColors: true }));
  const SCHIFF_MASS = 0.62;

  const hauptschiff = new THREE.Group();
  hauptschiff.name = 'hauptschiff';
  hauptschiff.scale.setScalar(SCHIFF_MASS);
  // Zwei Modelle zur Wahl. duesen: [x, y, z, Radius], arm: von dort starten die Kapseln
  const MODELLE = {
    gross: { teile: ['schiff', 'schiffLicht'], duesen: [0, 1, 2].map((i) => [-13.4, Math.sin(Math.PI / 2 + i * Math.PI * 2 / 3) * 1.38, -Math.cos(Math.PI / 2 + i * Math.PI * 2 / 3) * 1.38, 0.62]), arm: [10.2, 3.35, 1.8] },
    klein: { teile: ['schiff2', 'schiff2Licht'], duesen: [[-6, 3.81, 0, 0.8], [-6, -3.81, 0, 0.8]], arm: [7.5, 2.6, 0.6] },
  };
  // Triebwerksstrahl: hell an der Düse, läuft nach hinten in nichts aus
  const strahlForm = merkeDauerhaft(new THREE.ConeGeometry(1, 1, 14, 6, true).rotateZ(Math.PI / 2).translate(-0.5, 0, 0));
  const orte = strahlForm.attributes.position;
  strahlForm.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: orte.count }, (_, i) => (1 + orte.getX(i)) ** 2).flatMap((h) => [h * 0.45, h * 0.7, h]), 3));
  const matStrahl = merkeDauerhaft(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  const rumpf = {};
  for (const [name, m] of Object.entries(MODELLE)) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(holeModell(m.teile[0]), matModell), new THREE.Mesh(holeModell(m.teile[1]), matFenster));
    g.userData.strahlen = m.duesen.map(([x, y, z, r]) => {
      const s = new THREE.Mesh(strahlForm, matStrahl);
      s.position.set(x, y, z);
      s.userData.r = r;
      s.raycast = () => {}; // nicht anklickbar
      g.add(s);
      return s;
    });
    rumpf[name] = g;
  }
  hauptschiff.add(rumpf.gross);
  let modell = 'gross';
  let antriebAn = true;
  let antrieb = 1; // fährt weich hoch und herunter
  gruppe.add(hauptschiff);
  // Schein der Triebwerke und ein ruhiges Positionslicht am Greifarm
  const schub = new THREE.Sprite(merkeDauerhaft(new THREE.SpriteMaterial({ map: sternTextur, color: 0x8fc4ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })));
  schub.position.set(-13.4, 0, 0.6);
  schub.scale.set(3.6, 4.6, 1);
  const blinker = new THREE.Sprite(merkeDauerhaft(new THREE.SpriteMaterial({ map: sternTextur, color: 0xff8a5c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
  blinker.position.set(...MODELLE.gross.arm);
  hauptschiff.add(schub, blinker);

  // --- Botenkapsel: trägt neue Aufträge schwerelos vom Hauptschiff hinüber ---
  const KAPSEL_ABSTAND = 2.5; // Sekunden zwischen zwei Würfen
  const matHauch = merkeDauerhaft(new THREE.SpriteMaterial({ map: sternTextur, color: 0xffb46a, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
  const kapseln = []; // { koerper, dreher, flug }

  function holeKapsel() {
    const frei = kapseln.find((k) => !k.flug);
    if (frei) return frei;
    const dreher = new THREE.Group();
    dreher.add(new THREE.Mesh(holeModell('kapsel'), matModell), new THREE.Mesh(holeModell('kapselLicht'), matFenster));
    const hauch = new THREE.Sprite(matHauch); // damit man sie auch aus der Ferne findet
    hauch.scale.setScalar(2.4);
    const koerper = new THREE.Group();
    koerper.add(dreher, hauch);
    koerper.visible = false;
    gruppe.add(koerper);
    const neu = { koerper, dreher, flug: null };
    kapseln.push(neu);
    return neu;
  }

  /** Vom Hauptschiff zu ziel. Mit von startet sie woanders, etwa bei einem Begleitschiff. */
  function werfeKapsel(ziel, angekommen, von = null) {
    // Mehrere Befehle auf einmal: schön nacheinander werfen
    const warten = Math.max(0, ...kapseln.filter((k) => k.flug).map((k) => KAPSEL_ABSTAND - k.flug.zeit));
    holeKapsel().flug = { bahn: null, ziel, zeit: -warten, angekommen, von };
  }

  function bewegeKapseln(dt) {
    for (const k of kapseln) {
      const { flug, koerper, dreher } = k;
      if (!flug) continue;
      flug.zeit += dt;
      if (flug.zeit < 0) continue;
      const { ziel } = flug;
      if (!flug.bahn) {
        hauptschiff.updateMatrixWorld();
        const start = flug.von?.clone() ?? hauptschiff.localToWorld(new THREE.Vector3(...MODELLE[modell].arm)); // Spitze des Greifarms
        const ende = new THREE.Vector3(ziel.x, ziel.y, ziel.z ?? 1.2);
        flug.bahn = new THREE.QuadraticBezierCurve3(start, start.clone().lerp(ende, 0.5).setZ(Math.max(start.z, ende.z) + 3.5), ende);
        flug.dauer = THREE.MathUtils.clamp(start.distanceTo(ende) * 0.4, 6, 10);
      }
      // Wie im Film: einmal angestoßen gleitet sie ruhig geradeaus und dreht sich dabei langsam über die Enden
      flug.bahn.v2.set(ziel.x, ziel.y, ziel.z ?? 1.2); // Schiffe schweben, das Ziel wandert ein wenig mit
      const p = Math.min(1, flug.zeit / flug.dauer);
      flug.bahn.getPoint(p + Math.sin(p * Math.PI * 2) * -0.05, koerper.position);
      dreher.rotation.set(flug.zeit * 0.25, 0.35, 0.3 + flug.zeit * 0.85);
      koerper.scale.setScalar(1.25 * Math.min(1, p * 14, (1 - p) * 14));
      koerper.visible = p < 1;
      if (p < 1) continue;
      k.flug = null;
      flug.angekommen();
    }
  }

  // --- Hintergrund: Nebel und Sterne, in Blender gerendert, davor der Planet ---
  const HINTERGRUND_FORM = 1.6;
  const matHintergrund = merkeDauerhaft(
    new THREE.MeshBasicMaterial({ color: 0xc4c4c4, depthTest: false, depthWrite: false, toneMapped: false })
  );
  const hintergrundBild = new Image();
  hintergrundBild.onload = () => {
    const tex = merkeDauerhaft(new THREE.Texture(hintergrundBild));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    matHintergrund.map = tex;
    matHintergrund.needsUpdate = true;
    hintergrund.visible = true;
  };
  hintergrundBild.src = HINTERGRUND;
  const hintergrund = new THREE.Mesh(merkeDauerhaft(new THREE.PlaneGeometry(1, 1)), matHintergrund);
  hintergrund.renderOrder = -10;
  hintergrund.frustumCulled = false;
  hintergrund.visible = false;
  gruppe.add(hintergrund);
  const himmel = erstelleHimmel(gruppe, matHintergrund.color);

  /** Hält das Bild hinter allem und füllt immer das ganze Fenster. */
  function richteHintergrund(kamera) {
    const fern = Math.max(150, kamera.position.z + 70);
    const h = 2 * fern * Math.tan((kamera.fov * Math.PI) / 360) * 1.3; // Rand für die Kamerafahrt
    const hoehe = Math.max(h, (h * kamera.aspect) / HINTERGRUND_FORM);
    hintergrund.scale.set(hoehe * HINTERGRUND_FORM, hoehe, 1);
    // Beim Hineinzoomen werden die Goldrippen durchsichtig, damit man in die Höhlen sieht
    matGold.opacity = Math.max(0, Math.min(1, kamera.position.z / rippenHoehe / 1.4 - 2));
    matGold.visible = matGold.opacity > 0.01;
    matGold.depthWrite = matGold.opacity > 0.98;
    hintergrund.position.set(kamera.position.x * 0.8, kamera.position.y * 0.8, kamera.position.z - fern);
    himmel.richte(kamera, fern, hoehe * HINTERGRUND_FORM);
  }

  const tonFarbe = new THREE.Color();
  let sparsam = false;
  const weniger = (n) => (n > 2000 ? Math.ceil(n * 0.55) : n); // die wenigen Stäbe bleiben alle
  function setzeSparsam(an) {
    sparsam = an;
    for (const m of huelleGruppe.children) if (m.isInstancedMesh) m.count = an ? weniger(m.userData.voll) : m.userData.voll;
  }

  function aktualisiereHuelle(feld) {
    leereHuelle();
    wuchs.value = 0;
    return baueFadenHuelle(feld);
  }

  // --- Ruhige Animation (Triebwerksglühen, dezentes Sternenfunkeln) ---
  function aktualisiere(dt, zeit, reduziert, ereignis = { art: null, staerke: 0 }) {
    bewegeKapseln(dt);
    antrieb = reduziert ? Number(antriebAn) : antrieb + (Number(antriebAn) - antrieb) * (1 - Math.exp(-dt * 1.4));
    matStrahl.opacity = 0.7 * antrieb;
    for (const [i, s] of rumpf[modell].userData.strahlen.entries()) {
      const flackern = reduziert ? 1 : 1 + Math.sin(zeit * 17 + i * 2) * 0.03 + Math.sin(zeit * 2.3 + i) * 0.07;
      s.scale.set(Math.max(0.001, 7.5 * s.userData.r * antrieb * flackern), s.userData.r, s.userData.r);
    }
    schub.material.opacity = 0.5 * antrieb;
    wuchs.value = reduziert ? 1 : Math.min(1, wuchs.value + dt / 2.6);
    if (reduziert) return;
    zeitWert.value = zeit;
    himmel.aktualisiere(zeit);
    strom.value = ereignis.art === 'strom' ? ereignis.staerke : 0;
    matGold.emissive.setRGB(0.042 + strom.value * 0.14, 0.013, 0.003);
    const sturm = ereignis.art === 'sturm' ? ereignis.staerke : 0;
    // Schwereloses Treiben
    hauptschiff.position.y = hauptschiff.userData.y + Math.sin(zeit * 0.31) * 0.22;
    hauptschiff.rotation.set(Math.sin(zeit * 0.17) * 0.05 - 0.06, Math.sin(zeit * 0.11) * 0.05 + 0.08, Math.sin(zeit * 0.23) * 0.012 + Math.sin(zeit * 1.3) * 0.05 * sturm);
    hauptschiff.position.y += Math.sin(zeit * 1.9) * 0.18 * sturm;
    // Die Stimmung wandert über Minuten von warm nach kühl, ein Ereignis taucht alles in seine Farbe
    matHintergrund.color.setRGB(0.55 + Math.sin(zeit / 60) * 0.09, 0.55, 0.55 + Math.sin(zeit / 85 + 2) * 0.12);
    const ton = EREIGNISSE[ereignis.art]?.hintergrund;
    if (ton) matHintergrund.color.lerp(tonFarbe.setRGB(...ton), ereignis.staerke);
    schub.material.opacity = (0.5 + Math.sin(zeit * 2.1) * 0.08 + sturm * 0.35) * antrieb;
    blinker.visible = (zeit * 0.5) % 1 < 0.35;

    // Sehr sanftes Sternenfunkeln im Hintergrund
    if (sternAkzentMaterial) {
      sternAkzentMaterial.opacity = 0.68 + Math.sin(zeit * 0.65) * 0.08;
    }
  }

  /** Schalter aus dem Menü. was: ringe, antrieb oder modell (an = das kleine Schiff). */
  function schalte(was, an) {
    if (was === 'ringe') {
      rippenAn = an;
      if (rippen) rippen.visible = an;
    } else if (was === 'antrieb') antriebAn = an;
    else if (was === 'modell') {
      modell = an ? 'klein' : 'gross';
      hauptschiff.remove(...Object.values(rumpf));
      hauptschiff.add(rumpf[modell]);
      blinker.position.set(...MODELLE[modell].arm);
      schub.position.x = MODELLE[modell].duesen[0][0];
    }
  }

  function entsorge() {
    leereHuelle();
    himmel.entsorge();
    while (himmelGruppe.children.length > 0) {
      himmelGruppe.remove(himmelGruppe.children[0]);
    }
    for (const r of dauerhafteRessourcen) {
      if (r && typeof r.dispose === 'function') r.dispose();
    }
    dauerhafteRessourcen.length = 0;
    if (gruppe.parent) {
      gruppe.parent.remove(gruppe);
    }
  }

  return {
    gruppe,
    aktualisiereHuelle,
    setzeSparsam,
    schalte,
    befall: befall.value,
    werfeKapsel,
    richteHintergrund,
    hauptschiff,
    aktualisiere,
    entsorge,
  };
}
