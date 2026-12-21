import * as THREE from './vendor/three.module.min.js';

// Ab und zu passiert draußen etwas. Alles fliegt im Raum der Kamera, deshalb passt es zu jedem Zoom.

/**
 * dauer in Sekunden, an und aus: wie lange es kommt und geht.
 * hintergrund färbt das Hintergrundbild, streifen und wolken sind die Farben der Teile.
 */
export const EREIGNISSE = {
  strom: { dauer: 38, an: 5, aus: 7, hintergrund: [0.42, 0.09, 0.12] },
  sturm: { dauer: 28, an: 6, aus: 7, hintergrund: [0.3, 0.62, 0.26], streifen: [0xa8e07a, 0xe9c48e, 0xd2f0a0, 0xd79a5c], wolken: [0x4f9a3a, 0x9a6a2c, 0x2f7a48] },
  sonnenstrom: { dauer: 42, an: 8, aus: 9, hintergrund: [0.62, 0.13, 0.2], streifen: [0xff7a9a], wolken: [0x8a1f38, 0x6a1430, 0xa03a40] },
  sternschnuppen: { dauer: 14, an: 1, aus: 3, streifen: [0x7fd8c4, 0xe9c48e, 0xb8e6d0, 0xd79a5c] },
  ente: { dauer: 34, an: 0.1, aus: 0.1 },
};
const REIHENFOLGE = ['strom', 'ente', 'sturm', 'sonnenstrom', 'sternschnuppen'];
const ERSTE_NACH_S = 45;
const PAUSE_S = 150;
const AUSKLANG_S = 3; // so lange klingt ein Ereignis aus, wenn ein anderes gewählt wird

const glatt = (x) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

/** Wie stark ein Ereignis z Sekunden nach dem Beginn gerade ist (0..1). */
export function staerkeVon(art, z) {
  const e = EREIGNISSE[art];
  return Math.min(glatt(z / e.an), glatt((e.dauer - z) / e.aus));
}

function verlauf(breite, hoehe, male) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  [c.width, c.height] = [breite, hoehe];
  male(c.getContext('2d'));
  return new THREE.CanvasTexture(c);
}

export function erstelleEreignisse(eltern, sofort = null) {
  const gruppe = new THREE.Group();
  gruppe.name = 'ereignisse';
  gruppe.visible = false;
  eltern.add(gruppe);

  const streifenBild = verlauf(128, 16, (ctx) => {
    const lang = ctx.createLinearGradient(0, 0, 128, 0);
    lang.addColorStop(0, 'rgba(255,255,255,0)');
    lang.addColorStop(0.2, 'rgba(255,255,255,1)');
    lang.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lang;
    ctx.fillRect(0, 0, 128, 16);
    const quer = ctx.createLinearGradient(0, 0, 0, 16);
    quer.addColorStop(0, 'rgba(0,0,0,1)');
    quer.addColorStop(0.5, 'rgba(0,0,0,0)');
    quer.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = quer;
    ctx.fillRect(0, 0, 128, 16);
  });
  const wolkenBild = verlauf(128, 128, (ctx) => {
    for (let i = 0; i < 26; i += 1) {
      const r = 14 + ((i * 37) % 22);
      const [x, y] = [64 + Math.cos(i * 2.4) * (i * 1.4), 64 + Math.sin(i * 2.4) * (i * 0.9)];
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.2)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
  });

  const punktBild = verlauf(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  });

  const flaeche = new THREE.PlaneGeometry(1, 1);
  const neu = (bild, extra) => new THREE.MeshBasicMaterial({ map: bild, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, ...extra });
  const matStreifen = neu(streifenBild, { blending: THREE.AdditiveBlending });
  const matWolke = neu(wolkenBild);
  const matFunke = neu(punktBild, { blending: THREE.AdditiveBlending });
  const FUNKEN = 260;
  const STREIFEN = 110;
  const WOLKEN = 12;
  const streifen = new THREE.InstancedMesh(flaeche, matStreifen, STREIFEN);
  const wolken = new THREE.InstancedMesh(flaeche, matWolke, WOLKEN);
  wolken.renderOrder = -5;
  const farbe = new THREE.Color();
  function faerbe(mesh, anzahl, toene) {
    if (!toene) return;
    for (let i = 0; i < anzahl; i += 1) mesh.setColorAt(i, farbe.set(toene[i % toene.length]));
    mesh.instanceColor.needsUpdate = true;
  }
  const funken = new THREE.InstancedMesh(flaeche, matFunke, FUNKEN);
  faerbe(funken, FUNKEN, [0xff5a78, 0xff9aa8, 0xd8324e, 0xffc0b0]);
  for (const m of [streifen, wolken, funken]) {
    m.frustumCulled = false;
    gruppe.add(m);
  }

  // Der große Strom: ein breites, rotes Leuchtband aus fließenden Fasern, das hinter dem Schiff vorbeizieht
  const matBand = new THREE.ShaderMaterial({
    uniforms: { uZeit: { value: 0 }, uVerlauf: { value: 0 }, uStaerke: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uZeit;
      uniform float uVerlauf;
      uniform float uStaerke;
      varying vec2 vUv;
      float streu(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
      float rausch(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(streu(i), streu(i + vec2(1, 0)), f.x), mix(streu(i + vec2(0, 1)), streu(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        float x = vUv.x + uZeit * 0.045;
        float y = (vUv.y - 0.5) * 2.0 + sin(vUv.x * 5.0 + uZeit * 0.22) * 0.13 + sin(vUv.x * 11.0 - uZeit * 0.3) * 0.04;
        float breit = 0.55 + 0.18 * sin(vUv.x * 3.0 + 1.0);
        float form = exp(-pow(abs(y) / breit, 2.0) * 1.8);
        float schlag = rausch(vec2(x * 5.0, y * 3.0)) * 0.5;
        float fasern = pow(rausch(vec2(x * 5.0, (y + schlag) * 13.0)), 2.0) + pow(rausch(vec2(x * 12.0, (y + schlag * 0.6) * 38.0)), 3.0) * 1.3;
        // Der Kopf kommt von rechts, das Ende zieht nach links davon
        float kopf = smoothstep(1.15 - uVerlauf * 4.2, 1.45 - uVerlauf * 4.2, vUv.x);
        float ende = 1.0 - smoothstep(1.35 - (uVerlauf - 0.66) * 4.4, 1.7 - (uVerlauf - 0.66) * 4.4, vUv.x);
        float a = form * (0.16 + fasern) * kopf * ende;
        a *= smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
        vec3 farbe = mix(vec3(0.62, 0.03, 0.07), vec3(1.0, 0.45, 0.24), clamp(a * 0.9, 0.0, 1.0));
        gl_FragColor = vec4(farbe, min(a, 1.0) * uStaerke);
      }`,
  });
  const band = new THREE.Mesh(flaeche, matBand);
  band.frustumCulled = false;
  band.renderOrder = -4;
  gruppe.add(band);
  // Rotes Licht auf Räumen und Hauptschiff. Es bleibt immer an (sonst bauen sich alle Materialien neu), nur die Stärke ändert sich.
  const glut = new THREE.DirectionalLight(0xff4a34, 0);
  glut.position.set(-6, 5, 7);
  eltern.add(glut);

  function maleBand(z, staerke, verlauf, fern, tan, aspect, sparsam) {
    const tiefe = fern + 10;
    const halbH = tiefe * tan;
    band.position.set(0, halbH * 0.12, -tiefe);
    band.rotation.z = 0.16;
    band.scale.set(halbH * aspect * 2.5, halbH * 1.75, 1);
    matBand.uniforms.uZeit.value = z;
    matBand.uniforms.uVerlauf.value = verlauf;
    matBand.uniforms.uStaerke.value = staerke;
    // Glühende Teilchen treiben mit, einige unscharf ganz nah an der Kamera
    matFunke.opacity = staerke * 0.8;
    funken.count = sparsam ? FUNKEN / 2 : FUNKEN;
    for (let i = 0; i < funken.count; i += 1) {
      const vorn = i % 8 === 0;
      const t = vorn ? fern * (0.3 + zufall(i) * 0.45) : fern + 5 + zufall(i) * 12;
      const h = t * tan;
      const w = h * aspect * 1.15;
      const x = 1 - ((zufall(i + 21) + z * (vorn ? 0.07 : 0.03) * (0.6 + zufall(i + 51))) % 1) * 2;
      const y = vorn ? zufall(i + 31) * 2 - 1 : (zufall(i + 31) + zufall(i + 61) - 1) * 0.8 + 0.12;
      obj.position.set(x * w, (y + x * 0.16) * h + Math.sin(z * 0.5 + i) * h * 0.03, -t);
      const gross = h * (vorn ? 0.04 + zufall(i + 41) * 0.07 : 0.008 + zufall(i + 41) ** 3 * 0.04);
      obj.rotation.set(0, 0, 0);
      obj.scale.set(gross, gross, 1);
      obj.updateMatrix();
      funken.setMatrixAt(i, obj.matrix);
    }
    funken.instanceMatrix.needsUpdate = true;
  }

  // Eine Badeente. Niemand weiß, woher sie kommt.
  const ente = new THREE.Group();
  const gelb = new THREE.MeshStandardMaterial({ color: 0xf0c23c, emissive: 0x7a5a10, flatShading: true, roughness: 0.6 });
  const rot = new THREE.MeshStandardMaterial({ color: 0xe07a35, emissive: 0x6a2c08, flatShading: true });
  const schwarz = new THREE.MeshBasicMaterial({ color: 0x17120f });
  for (const [geo, mat, x, y, z, sx = 1, sy = 1, rz = 0] of [
    [new THREE.IcosahedronGeometry(0.8, 1), gelb, 0, 0, 0, 1.35, 0.8],
    [new THREE.IcosahedronGeometry(0.5, 1), gelb, 0.72, 0.85, 0],
    [new THREE.ConeGeometry(0.4, 0.7, 5), gelb, -1.1, 0.4, 0, 1, 1, 0.9],
    [new THREE.ConeGeometry(0.2, 0.42, 5), rot, 1.3, 0.8, 0, 1, 1, -1.57],
    [new THREE.SphereGeometry(0.08, 6, 5), schwarz, 0.98, 1.05, 0.38],
    [new THREE.IcosahedronGeometry(0.42, 0), gelb, -0.2, 0.12, 0.66, 1.3, 0.7],
  ]) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, 1);
    m.rotation.z = rz;
    ente.add(m);
  }
  gruppe.add(ente);

  let laeuft = null; // { art, zeit, ende } – ende: Zeitpunkt, ab dem es ausklingt
  let nummer = 0;
  let naechstes = ERSTE_NACH_S;
  let vonSelbst = true; // false: es kommt nichts von selbst
  let neuPlanen = false;
  const zufall = (i) => {
    const s = Math.sin(i * 127.1 + 11.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const obj = new THREE.Object3D();

  // Der Strom zur Sonne: Eine feine Linie schwingt sich vom Planeten hinauf zu einem hellen Stern,
  // glühende Punkte wandern daran entlang, und der ganze Raum glitzert rot.
  const BOGEN = 48;
  const [stern, bauch, planet] = [[-0.8, 0.66], [-1.05, -0.45], [0.42, -0.72]]; // in halben Bildmaßen
  const aufBogen = (p) => [0, 1].map((k) => (1 - p) ** 2 * stern[k] + 2 * p * (1 - p) * bauch[k] + p * p * planet[k]);
  function maleStrom(z, staerke, fern, tan, aspect, sparsam) {
    const tiefe = fern + 12;
    const halbH = tiefe * tan;
    const halbB = halbH * aspect;
    for (let i = 0; i < BOGEN; i += 1) {
      const [a, b] = [aufBogen(i / BOGEN), aufBogen((i + 1) / BOGEN)];
      const [dx, dy] = [(b[0] - a[0]) * halbB, (b[1] - a[1]) * halbH];
      obj.position.set(((a[0] + b[0]) / 2) * halbB, ((a[1] + b[1]) / 2) * halbH, -tiefe);
      obj.rotation.set(0, 0, Math.atan2(dy, dx));
      // Zum Stern hin wird die Linie kräftiger, dazu läuft ein ruhiger Puls
      const puls = 1 + Math.sin(i * 0.35 + z * 1.4) * 0.25;
      obj.scale.set(Math.hypot(dx, dy) * 3, halbH * (0.012 + (1 - i / BOGEN) * 0.03) * puls, 1);
      obj.updateMatrix();
      streifen.setMatrixAt(i, obj.matrix);
    }
    matFunke.opacity = staerke * 0.85;
    funken.count = sparsam ? FUNKEN / 2 : FUNKEN;
    obj.rotation.set(0, 0, 0);
    for (let i = 0; i < funken.count; i += 1) {
      let gross;
      if (i < 2) {
        // Der Stern: großer Schein und heller Kern
        obj.position.set(stern[0] * halbB, stern[1] * halbH, -tiefe);
        gross = halbH * (i ? 0.16 : 0.62 + Math.sin(z * 0.9) * 0.04);
      } else if (i % 4 === 0) {
        // Wandert am Bogen entlang zum Stern
        const p = 1 - ((z * (0.03 + zufall(i) * 0.04) + zufall(i + 7)) % 1);
        const [x, y] = aufBogen(p);
        const breit = 0.012 + p * 0.05;
        obj.position.set((x + (zufall(i + 11) - 0.5) * breit) * halbB, (y + (zufall(i + 13) - 0.5) * breit * 1.6) * halbH, -tiefe);
        gross = halbH * (0.012 + zufall(i + 17) * 0.02);
      } else {
        // Glitzern im ganzen Raum, wenige große unscharfe Punkte vor dem Schiff
        const vorn = i % 9 === 1;
        const t = vorn ? fern * (0.35 + zufall(i) * 0.3) : fern + 8 + zufall(i) * 40;
        const [h, w] = [t * tan * 1.1, t * tan * aspect * 1.1];
        const x = ((zufall(i + 21) * 2 + z * (vorn ? 0.02 : 0.008)) % 2) - 1;
        obj.position.set(x * w, (zufall(i + 31) * 2 - 1) * h + Math.sin(z * 0.3 + i) * h * 0.03, -t);
        gross = t * tan * (vorn ? 0.05 + zufall(i + 41) * 0.05 : 0.008 + zufall(i + 41) ** 3 * 0.035) * (0.75 + Math.sin(z * 1.1 + i * 1.7) * 0.25);
      }
      obj.scale.set(gross, gross, 1);
      obj.updateMatrix();
      funken.setMatrixAt(i, obj.matrix);
    }
    funken.instanceMatrix.needsUpdate = true;
  }

  /** Wählt ein Ereignis: Läuft gerade eines, klingt es aus, dann kommt das neue. */
  function starte(art) {
    if (!EREIGNISSE[art] || (laeuft?.art === art && laeuft.ende === undefined)) return;
    sofort = art;
    if (laeuft) laeuft.ende ??= laeuft.zeit;
  }
  /** Schaltet aus, was läuft oder gewählt ist: Es klingt sanft aus. */
  function stoppe() {
    sofort = null;
    if (laeuft) laeuft.ende ??= laeuft.zeit;
  }
  /** Ruhe (false): Nichts kommt von selbst, was läuft, klingt aus. */
  function setzeZufall(an) {
    neuPlanen = Boolean(an) && !vonSelbst;
    vonSelbst = Boolean(an);
    if (!vonSelbst && laeuft) laeuft.ende ??= laeuft.zeit;
  }

  /** Liefert { art, staerke, neu, wunsch, endet } – neu ist genau ein Bild lang wahr, wunsch das gewählte, noch wartende. */
  function aktualisiere(dt, zeit, reduziert, kamera, sparsam) {
    let gestartet = false;
    if (reduziert) sofort = null;
    if (neuPlanen) {
      naechstes = zeit + 20;
      neuPlanen = false;
    }
    if (!laeuft && !reduziert && (sofort || (vonSelbst && zeit > naechstes))) {
      laeuft = { art: sofort || REIHENFOLGE[nummer % REIHENFOLGE.length], zeit: 0 };
      sofort = null;
      nummer += 1;
      faerbe(streifen, STREIFEN, EREIGNISSE[laeuft.art].streifen);
      faerbe(wolken, WOLKEN, EREIGNISSE[laeuft.art].wolken);
      gestartet = true;
    }
    if (laeuft) {
      laeuft.zeit += dt;
      if (reduziert || laeuft.zeit >= EREIGNISSE[laeuft.art].dauer || laeuft.zeit - laeuft.ende >= AUSKLANG_S) {
        laeuft = null;
        naechstes = zeit + PAUSE_S;
      }
    }
    gruppe.visible = Boolean(laeuft);
    if (!laeuft) {
      glut.intensity = 0;
      return { art: null, staerke: 0, verlauf: 0, neu: false, wunsch: sofort, endet: false };
    }

    const { art, zeit: z } = laeuft;
    const blende = laeuft.ende === undefined ? 1 : glatt(1 - (z - laeuft.ende) / AUSKLANG_S);
    const staerke = staerkeVon(art, z) * blende;
    gruppe.position.copy(kamera.position);
    gruppe.quaternion.copy(kamera.quaternion);
    const fern = kamera.position.z; // Das Schiff liegt bei z = 0
    const tan = Math.tan((kamera.fov * Math.PI) / 360);

    const sturm = art === 'sturm';
    const strom = art === 'sonnenstrom';
    const verlauf = z / EREIGNISSE[art].dauer;
    band.visible = art === 'strom';
    glut.intensity = band.visible ? staerke * 1.1 : 0;
    if (band.visible) maleBand(z, staerke, verlauf, fern, tan, kamera.aspect, sparsam);
    const anzahl = sturm ? (sparsam ? STREIFEN / 2 : STREIFEN) : art === 'sternschnuppen' ? 14 : strom ? BOGEN : 0;
    streifen.count = anzahl;
    streifen.visible = anzahl > 0;
    matStreifen.opacity = staerke * (sturm ? 0.8 : 0.9);
    if (strom) maleStrom(z, staerke, fern, tan, kamera.aspect, sparsam);
    else for (let i = 0; i < anzahl; i += 1) {
      // Die meisten Streifen ziehen hinter dem Schiff vorbei, wenige davor
      const vorn = sturm && i % 7 === 0;
      const tiefe = vorn ? fern * (0.45 + zufall(i) * 0.35) : fern + 9 + zufall(i) * 45;
      const halbH = tiefe * tan;
      const halbB = halbH * kamera.aspect;
      const lang = halbB * (sturm ? 0.18 + zufall(i + 300) * 0.4 : 0.22);
      const takt = z * (sturm ? 0.22 + zufall(i + 100) * 0.3 : 0.16 + zufall(i + 100) * 0.12) + zufall(i + 200);
      const lauf = takt % 1;
      const bahn = zufall(i + 400 + Math.floor(takt) * 13);
      const x = halbB + lang - lauf * 2 * (halbB + lang);
      obj.position.set(x, (bahn * 2 - 1) * halbH * 1.1 + (sturm ? Math.sin(z * 0.8 + i) * halbH * 0.02 - x * 0.09 : x * 0.35), -tiefe);
      obj.rotation.set(0, 0, sturm ? -0.09 : 0.34);
      // Sternschnuppen leuchten nur kurz auf
      const da = sturm ? 1 : Math.max(0, Math.sin(lauf * Math.PI * 3)) * (lauf > 0.33 && lauf < 0.67 ? 0 : 1);
      obj.scale.set(lang * (da + 0.001), tiefe * (sturm ? 0.0016 + zufall(i + 500) * 0.006 : 0.003), 1);
      obj.updateMatrix();
      streifen.setMatrixAt(i, obj.matrix);
    }
    streifen.instanceMatrix.needsUpdate = true;

    funken.visible = strom || band.visible;
    wolken.visible = sturm || strom;
    if (wolken.visible) {
      wolken.count = sparsam ? WOLKEN / 2 : WOLKEN;
      matWolke.opacity = staerke * 0.85;
      for (let i = 0; i < wolken.count; i += 1) {
        const tiefe = fern + 14 + zufall(i + 40) * 40;
        const halbH = tiefe * tan;
        const breit = halbH * (1.9 + zufall(i + 60) * 1.4);
        const weg = halbH * kamera.aspect + breit * 0.6;
        const lauf = (z * (0.035 + zufall(i + 50) * 0.05) * (strom ? 0.25 : 1) + i / WOLKEN + zufall(i + 90) * 0.2) % 1;
        obj.position.set(weg - lauf * 2 * weg, (zufall(i + 70) * 2 - 1) * halbH * 0.9, -tiefe);
        obj.rotation.set(0, 0, zufall(i + 80) * 6 + z * 0.03);
        obj.scale.set(breit, breit * 0.75, 1);
        obj.updateMatrix();
        wolken.setMatrixAt(i, obj.matrix);
      }
      wolken.instanceMatrix.needsUpdate = true;
    }

    ente.visible = art === 'ente';
    if (ente.visible) {
      const tiefe = Math.max(4, fern - 5); // vor dem Schiff
      const halbH = tiefe * tan;
      const halbB = halbH * kamera.aspect + 3;
      const p = z / EREIGNISSE.ente.dauer;
      ente.position.set(-halbB + p * 2 * halbB, halbH * (0.8 + Math.sin(z * 0.5) * 0.05), -tiefe);
      ente.rotation.set(Math.sin(z * 0.4) * 0.3, Math.sin(z * 0.3) * 0.6, Math.sin(z * 0.7) * 0.45);
      ente.scale.setScalar(halbH * 0.075 * blende + 0.001);
    }
    return { art, staerke, verlauf, neu: gestartet, wunsch: sofort, endet: laeuft.ende !== undefined };
  }

  return {
    gruppe,
    aktualisiere,
    starte,
    stoppe,
    setzeZufall,
    entsorge() {
      eltern.remove(gruppe, glut);
      gruppe.traverse((o) => o.geometry?.dispose());
      for (const m of [matStreifen, matWolke, matFunke, matBand, gelb, rot, schwarz]) m.dispose();
      punktBild?.dispose();
      streifenBild?.dispose();
      wolkenBild?.dispose();
    },
  };
}
