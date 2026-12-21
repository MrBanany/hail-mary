import * as THREE from './vendor/three.module.min.js';

/**
 * Licht, Staub, Stimmung und Tempo-Messung für das Schiff.
 *
 * Farb- und Lichtkonzept (ruhig, analog-warm, keine schnellen Blinker):
 * - Hintergrund (All): #130F1E
 * - Innenräume (Menschen-Teil): warmes Glühlampen-/Bernsteinlicht, im Schlafraum gedimmt
 * - Verbindungstunnel: sanfter, warmer Bernstein-/Orange-Schimmer
 * - Steinwesen-Bereich: ruhiges dunkleres Grundlicht + dezente Akzente in #ffa23e
 * - Außen: kühles, dezentes Sternenlicht + leises, warmes Triebwerksglühen am Heck
 */

const HINTERGRUND_FARBE = 0x130f1e;
const AKZENT_FARBE = 0xffa23e;

// Sparsames PointLight-Budget für flüssige 30 FPS bei bis zu 20 Helfern
const MAX_RAUM_LICHTER = 5;
const MAX_KRISTALL_LICHTER = 2;

function klemme(wert, min, max) {
  return Math.max(min, Math.min(max, wert));
}

function runde1(wert) {
  return Math.round(wert * 10) / 10;
}

function hashZahl(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function istSteinBereich(bereich, typ) {
  return bereich === 'stein' || bereich === 'steinwesen' || typ === 'steinbereich';
}

/**
 * Erstellt eine weiche radiale Canvas-Textur (z. B. für Staub oder sanfte Licht-Halos).
 * Gibt null zurück, falls kein DOM-Canvas verfügbar ist (z. B. im Node-Test).
 */
function erstelleRadialTextur(groesse, stops) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = groesse;
  canvas.height = groesse;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const mitte = groesse * 0.5;
  const grad = ctx.createRadialGradient(mitte, mitte, 1, mitte, mitte, mitte);
  for (const [pos, farbe] of stops) {
    grad.addColorStop(pos, farbe);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, groesse, groesse);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Tempo-Messung (FPS & Frame-Zeit-Tracker) über ein gleitendes Fenster.
 * Erkennt Tab-Pausen (> 500 ms) und verfälscht den Schnitt dadurch nicht.
 */
export function erstelleTempoMesser(optionen = {}) {
  const fensterGroesse = Math.max(10, Number(optionen.fenster) || 60);
  const zielFps = Math.max(1, Number(optionen.zielFps) || 30);
  // Toleranz: bis ~38 ms bei 30 FPS gilt noch als flüssig
  const okGrenzeMs = (1000 / zielFps) * 1.15;

  const zeitenMs = new Float64Array(fensterGroesse);
  let schreibIdx = 0;
  let anzahlImFenster = 0;
  let gesamtFrames = 0;
  let letzteZeitMs = 0;
  let letzterZeitstempel = null;

  function messe(dtSekunden = null, jetztMs = null) {
    let dauerMs = null;

    if (typeof dtSekunden === 'number' && Number.isFinite(dtSekunden) && dtSekunden > 0) {
      dauerMs = dtSekunden * 1000;
    } else {
      const aktuell =
        typeof jetztMs === 'number'
          ? jetztMs
          : typeof performance !== 'undefined' && typeof performance.now === 'function'
            ? performance.now()
            : Date.now();
      if (letzterZeitstempel !== null) {
        const diff = aktuell - letzterZeitstempel;
        if (diff > 0 && diff < 500) {
          dauerMs = diff;
        }
      }
      letzterZeitstempel = aktuell;
    }

    if (dauerMs === null || dauerMs <= 0 || dauerMs > 500) {
      return holeWerte();
    }

    letzteZeitMs = dauerMs;
    zeitenMs[schreibIdx] = dauerMs;
    schreibIdx = (schreibIdx + 1) % fensterGroesse;
    if (anzahlImFenster < fensterGroesse) anzahlImFenster++;
    gesamtFrames++;

    return holeWerte();
  }

  function holeWerte() {
    if (anzahlImFenster === 0) {
      return {
        fps: 0,
        frameMs: 0,
        durchschnittMs: 0,
        maxFrameMs: 0,
        frames: gesamtFrames,
        ok30Fps: true,
      };
    }

    let summe = 0;
    let maxMs = 0;
    for (let i = 0; i < anzahlImFenster; i++) {
      const v = zeitenMs[i];
      summe += v;
      if (v > maxMs) maxMs = v;
    }
    const schnitt = summe / anzahlImFenster;
    const fps = schnitt > 0 ? 1000 / schnitt : 0;

    return {
      fps: runde1(fps),
      frameMs: runde1(letzteZeitMs),
      durchschnittMs: runde1(schnitt),
      maxFrameMs: runde1(maxMs),
      frames: gesamtFrames,
      ok30Fps: schnitt <= okGrenzeMs,
    };
  }

  function zuruecksetzen() {
    schreibIdx = 0;
    anzahlImFenster = 0;
    gesamtFrames = 0;
    letzteZeitMs = 0;
    letzterZeitstempel = null;
  }

  return {
    messe,
    holeWerte,
    zuruecksetzen,
  };
}

/**
 * Erstellt die gesamte Licht-, Staub- und Stimmungs-Verwaltung für das Schiff.
 *
 * @param {THREE.Scene} scene
 * @param {THREE.Object3D} [elternGruppe]
 * @param {object} [optionen]
 */
export function erstelleLicht(scene, elternGruppe = null, optionen = {}) {
  if (scene) {
    scene.background = new THREE.Color(HINTERGRUND_FARBE);
  }

  const zielEltern = elternGruppe || scene;
  const gruppe = new THREE.Group();
  gruppe.name = 'hail-mary-licht';
  if (zielEltern && typeof zielEltern.add === 'function') {
    zielEltern.add(gruppe);
  }

  const grundGruppe = new THREE.Group();
  grundGruppe.name = 'licht-grundbeleuchtung';
  gruppe.add(grundGruppe);

  const dynamikGruppe = new THREE.Group();
  dynamikGruppe.name = 'licht-dynamik';
  gruppe.add(dynamikGruppe);

  // --- Dauerhafte Grundbeleuchtung (kühles Sternenlicht außen + ruhige Tiefenwirkung) ---

  // Kühles Sternenlicht von oben-außen, tiefes Dunkelviolett von unten
  const sternHemi = new THREE.HemisphereLight(0xdcdce2, 0x3a322d, 1.35);
  grundGruppe.add(sternHemi);

  // Kühles gerichtetes Sternenlicht schräg von oben-vorn auf Hülle & Felsfacetten
  const sternDirekt = new THREE.DirectionalLight(0xfff1de, 1.5);
  sternDirekt.position.set(-5, 14, 18);
  grundGruppe.add(sternDirekt);

  // Sanftes Violett-Magenta-Randlicht von rechts-vorn für klare Felsfacetten im Steinwesen-Bereich
  const akzentRim = new THREE.DirectionalLight(0xffcf9c, 0.5);
  akzentRim.position.set(16, 6, 14);
  grundGruppe.add(akzentRim);

  // Dauerhafte prozedurale Texturen
  const staubTextur = erstelleRadialTextur(32, [
    [0, 'rgba(255, 245, 232, 1)'],
    [0.45, 'rgba(245, 205, 175, 0.5)'],
    [1, 'rgba(255, 162, 62, 0)'],
  ]);

  const scheinTextur = erstelleRadialTextur(64, [
    [0, 'rgba(255, 250, 240, 0.85)'],
    [0.35, 'rgba(255, 224, 180, 0.35)'],
    [0.72, 'rgba(255, 195, 130, 0.08)'],
    [1, 'rgba(255, 180, 120, 0)'],
  ]);

  const dauerhafteRessourcen = [staubTextur, scheinTextur].filter(Boolean);
  const tempRessourcen = [];

  function merkeTemp(res) {
    if (res) tempRessourcen.push(res);
    return res;
  }

  // Animierte Referenzen (werden bei aktualisiereSzene neu aufgebaut)
  let animierteLichter = []; // { licht, basisIntensitaet, amplitude, tempo, phase }
  let animierteScheine = []; // { sprite, basisDeckkraft, basisSkala, amplitude, tempo, phase }
  let staubPoints = null;
  let staubBasis = null; // Float32Array: x0, y0, z0, phase, geschw pro Partikel
  let staubGrenzen = { minX: -14, maxX: 14, minY: -8, maxY: 9 };

  const tempoMesser = erstelleTempoMesser({
    fenster: optionen.tempoFenster || 60,
    zielFps: 30,
  });

  function leereDynamik() {
    while (dynamikGruppe.children.length > 0) {
      dynamikGruppe.remove(dynamikGruppe.children[0]);
    }
    for (const r of tempRessourcen) {
      if (r && typeof r.dispose === 'function') r.dispose();
    }
    tempRessourcen.length = 0;
    animierteLichter = [];
    animierteScheine = [];
    staubPoints = null;
    staubBasis = null;
  }

  /**
   * Erzeugt einen sanften, GPU-günstigen Licht-Halo-Sprite (für Lampen, Tunnel, Triebwerk, Kristalle).
   */
  function fuegeScheinHinzu(x, y, z, farbe, groesse, deckkraft, anim = null) {
    const mat = merkeTemp(
      new THREE.SpriteMaterial({
        map: scheinTextur,
        color: farbe,
        transparent: true,
        opacity: deckkraft,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.set(groesse, groesse, 1);
    dynamikGruppe.add(sprite);

    if (anim) {
      animierteScheine.push({
        sprite,
        basisDeckkraft: deckkraft,
        basisSkala: groesse,
        amplitude: anim.amplitude ?? 0.06,
        tempo: anim.tempo ?? 0.55,
        phase: anim.phase ?? 0,
      });
    }
    return sprite;
  }

  function normalisiereRaum(r, idx) {
    const cx = typeof r.cx === 'number' ? r.cx : typeof r.x === 'number' ? r.x : 0;
    const cy = typeof r.cy === 'number' ? r.cy : typeof r.y === 'number' ? r.y : 0;
    const breite = typeof r.breite === 'number' ? r.breite : 5.6;
    const hoehe = typeof r.hoehe === 'number' ? r.hoehe : 3.4;
    const floorY =
      typeof r.floorY === 'number'
        ? r.floorY
        : typeof r.bodenY === 'number'
          ? r.bodenY
          : cy - hoehe * 0.45;
    const typ = r.typ || 'gruppe';
    const bereich = istSteinBereich(r.bereich, typ) ? 'stein' : 'mensch';
    return {
      id: r.id || `raum-${idx}`,
      typ,
      bereich,
      cx,
      cy,
      breite,
      hoehe,
      floorY,
      licht: r.thema?.licht ?? 0xffd7a0,
    };
  }

  /**
   * Priorität für die Verteilung des PointLight-Budgets auf Räume.
   */
  function raumPrioritaet(raum) {
    if (raum.typ === 'koordinator' || raum.typ === 'kommandoraum') return 100;
    if (raum.typ === 'pinnwand') return 80;
    if (raum.typ === 'schlafhoehle' || raum.typ === 'schlafraum') return 70;
    if (raum.bereich === 'mensch') return 60;
    return 40;
  }

  /**
   * Baut Raumlampen, Tunnel-Schimmer, Triebwerksglühen, Kristall-Akzente und Schwebestaub.
   */
  // Punktlichter kosten am meisten. Im Sparmodus übernimmt das Grundlicht.
  let sparsam = false;
  function setzeSparsam(an) {
    sparsam = an;
    gruppe.traverse((o) => {
      if (o.isPointLight) o.visible = !an;
    });
    sternHemi.intensity = an ? 1.9 : 1.35;
  }

  function aktualisiereSzene(daten = {}) {
    leereDynamik();

    const roheRaeume = Array.isArray(daten.raeume) ? daten.raeume : [];
    const raeume = roheRaeume.map(normalisiereRaum);

    // Grenzen bestimmen (für Staubfeld)
    let minX = -14;
    let maxX = 14;
    let minY = -8;
    let maxY = 9;
    if (daten.grenzen) {
      minX = typeof daten.grenzen.minX === 'number' ? daten.grenzen.minX : minX;
      maxX = typeof daten.grenzen.maxX === 'number' ? daten.grenzen.maxX : maxX;
      minY = typeof daten.grenzen.minY === 'number' ? daten.grenzen.minY : minY;
      maxY = typeof daten.grenzen.maxY === 'number' ? daten.grenzen.maxY : maxY;
    } else if (raeume.length > 0) {
      minX = Infinity;
      maxX = -Infinity;
      minY = Infinity;
      maxY = -Infinity;
      for (const r of raeume) {
        minX = Math.min(minX, r.cx - r.breite * 0.6);
        maxX = Math.max(maxX, r.cx + r.breite * 0.6);
        minY = Math.min(minY, r.cy - r.hoehe * 0.6);
        maxY = Math.max(maxY, r.cy + r.hoehe * 0.6);
      }
    }
    staubGrenzen = { minX, maxX, minY, maxY };

    // --- 1. Warme Lampen in den Innenräumen ---
    const lampenAnkerMap = new Map();
    if (Array.isArray(daten.lampenAnker)) {
      for (const a of daten.lampenAnker) {
        if (a && a.raumId) lampenAnkerMap.set(a.raumId, a);
      }
    }

    // Räume nach Priorität für echte PointLights sortieren
    const sortierteRaeume = [...raeume].sort((a, b) => raumPrioritaet(b) - raumPrioritaet(a));
    const raumLichtIds = new Set(
      sortierteRaeume
        .filter((r) => r.bereich === 'mensch')
        .slice(0, MAX_RAUM_LICHTER)
        .map((r) => r.id)
    );

    const lampenKappeGeo = merkeTemp(new THREE.CylinderGeometry(0.16, 0.24, 0.12, 8));
    const lampenKappeMat = merkeTemp(
      new THREE.MeshStandardMaterial({
        color: 0x3b3648,
        roughness: 0.65,
        metalness: 0.35,
      })
    );
    const lampenBirneGeo = merkeTemp(new THREE.SphereGeometry(0.11, 8, 6));

    for (let i = 0; i < raeume.length; i++) {
      const r = raeume[i];
      const anker = lampenAnkerMap.get(r.id);
      const lx = anker && typeof anker.x === 'number' ? anker.x : r.cx;
      const ly = anker && typeof anker.y === 'number' ? anker.y : r.cy + r.hoehe * 0.36;
      const lz = anker && typeof anker.z === 'number' ? anker.z : -0.35;

      if (r.bereich === 'mensch') {
        const istSchlaf = r.typ === 'schlafhoehle' || r.typ === 'schlafraum';
        const istKoord = r.typ === 'koordinator' || r.typ === 'kommandoraum';
        const istPinn = r.typ === 'pinnwand';

        // Warmes Glühlampen- bis Bernsteinlicht (kein kaltes Sci-Fi-Blau)
        const lichtFarbe = istSchlaf
          ? 0xf2a863 // gedimmtes, gemütliches Bernstein
          : istKoord
            ? 0xffe2b5 // klares, warmes Kommandoraum-Licht
            : istPinn
              ? 0xffd296 // warmes Flur-/Treffpunktlicht
              : r.licht; // Licht in der Farbe der Etage

        const staerke = istSchlaf ? 1.15 : istKoord ? 2.25 : 1.75;
        const reichweite = Math.max(r.breite, r.hoehe) * (istKoord ? 1.75 : 1.45);

        // Dezente Deckenlampe nur setzen, wenn kein eigener Anker von einrichtung.mjs geliefert wurde
        if (!anker) {
          const kappe = new THREE.Mesh(lampenKappeGeo, lampenKappeMat);
          kappe.position.set(lx, ly + 0.08, lz);
          dynamikGruppe.add(kappe);

          const birneMat = merkeTemp(
            new THREE.MeshBasicMaterial({ color: lichtFarbe })
          );
          const birne = new THREE.Mesh(lampenBirneGeo, birneMat);
          birne.position.set(lx, ly - 0.02, lz);
          dynamikGruppe.add(birne);
        }

        // Weicher Licht-Halo in jedem Raum (sehr günstig, sorgt für warme Atmosphäre)
        fuegeScheinHinzu(
          lx,
          ly - 0.12,
          lz + 0.15,
          lichtFarbe,
          istSchlaf ? 2.4 : istKoord ? 3.8 : 3.0,
          istSchlaf ? 0.07 : 0.1,
          {
            amplitude: 0.03,
            tempo: 0.35,
            phase: i * 1.1,
          }
        );

        // Echtes PointLight im Budget
        if (raumLichtIds.has(r.id)) {
          const pt = new THREE.PointLight(lichtFarbe, staerke, reichweite, 1.5);
          pt.position.set(lx, ly - 0.15, 0.85);
          dynamikGruppe.add(pt);
          animierteLichter.push({
            licht: pt,
            basisIntensitaet: staerke,
            amplitude: 0.04,
            tempo: 0.42,
            phase: i * 1.37,
          });
        }
      } else {
        // Steinwesen-Raum: ruhiges Grund-Halo mit warm-violettem Schimmer für lesbare Felswände
        fuegeScheinHinzu(
          r.cx,
          r.cy + r.hoehe * 0.12,
          -0.1,
          0xc864cc,
          Math.max(r.breite, r.hoehe) * 0.85,
          0.2,
          {
            amplitude: 0.05,
            tempo: 0.32,
            phase: i * 1.9,
          }
        );
      }
    }

    // Zusätzliches ruhiges Grundlicht im Steinwesen-Bereich, damit Felswände & Kanten klar vom #130F1E-All abheben
    const steinRaeumeFuerLicht = raeume.filter((r) => r.bereich === 'stein');
    if (steinRaeumeFuerLicht.length > 0 || daten.steinBereich) {
      let sx = 0;
      let sy = 0;
      if (steinRaeumeFuerLicht.length > 0) {
        for (const sr of steinRaeumeFuerLicht) {
          sx += sr.cx;
          sy += sr.cy;
        }
        sx /= steinRaeumeFuerLicht.length;
        sy /= steinRaeumeFuerLicht.length;
      } else {
        sx = (daten.steinBereich.minX + daten.steinBereich.maxX) * 0.5;
        sy = (daten.steinBereich.minY + daten.steinBereich.maxY) * 0.5;
      }
      const steinGrundLicht = new THREE.PointLight(0xffc48a, 2.7, 15.5, 1.25);
      steinGrundLicht.position.set(sx, sy + 0.4, 2.8);
      dynamikGruppe.add(steinGrundLicht);
      animierteLichter.push({
        licht: steinGrundLicht,
        basisIntensitaet: 2.7,
        amplitude: 0.05,
        tempo: 0.36,
        phase: 0.9,
      });
    }

    // --- 2. Warmer Bernstein-Schimmer am Verbindungstunnel ---
    let tunnelPos = null;
    if (daten.tunnel && daten.tunnel.von && daten.tunnel.nach) {
      tunnelPos = {
        x: (daten.tunnel.von.x + daten.tunnel.nach.x) * 0.5,
        y: (daten.tunnel.von.y + daten.tunnel.nach.y) * 0.5,
        z: 0.2,
      };
    } else if (daten.menschBereich && daten.steinBereich) {
      const mMitteX = (daten.menschBereich.minX + daten.menschBereich.maxX) * 0.5;
      const sMitteX = (daten.steinBereich.minX + daten.steinBereich.maxX) * 0.5;
      const zwischenX =
        mMitteX < sMitteX
          ? (daten.menschBereich.maxX + daten.steinBereich.minX) * 0.5
          : (daten.steinBereich.maxX + daten.menschBereich.minX) * 0.5;
      const zwischenY =
        ((daten.menschBereich.minY + daten.menschBereich.maxY) * 0.5 +
          (daten.steinBereich.minY + daten.steinBereich.maxY) * 0.5) *
        0.5;
      tunnelPos = { x: zwischenX, y: zwischenY, z: 0.25 };
    }

    if (tunnelPos) {
      const tunnelLicht = new THREE.PointLight(0xf6a24a, 2.5, 9.5, 1.35);
      tunnelLicht.position.set(tunnelPos.x, tunnelPos.y, 1.65);
      dynamikGruppe.add(tunnelLicht);
      animierteLichter.push({
        licht: tunnelLicht,
        basisIntensitaet: 2.5,
        amplitude: 0.06,
        tempo: 0.45,
        phase: 0.7,
      });

      fuegeScheinHinzu(tunnelPos.x, tunnelPos.y, tunnelPos.z + 0.1, 0xf6a24a, 4.4, 0.32, {
        amplitude: 0.05,
        tempo: 0.45,
        phase: 0.7,
      });
    }

    // --- 3. Leises, warmes Triebwerksglühen am Heck ---
    if (daten.triebwerkPos && typeof daten.triebwerkPos.x === 'number') {
      const tx = daten.triebwerkPos.x;
      const ty = daten.triebwerkPos.y || 0;
      const tz = typeof daten.triebwerkPos.z === 'number' ? daten.triebwerkPos.z : 0;

      // Warm-bernsteinfarbenes bis hell-goldenes Glühen (ruhig, kein schnelles Flackern)
      const triebLicht = new THREE.PointLight(0xffb454, 2.3, 11.5, 1.45);
      triebLicht.position.set(tx, ty, tz + 1.35);
      dynamikGruppe.add(triebLicht);
      animierteLichter.push({
        licht: triebLicht,
        basisIntensitaet: 2.3,
        amplitude: 0.12,
        tempo: 0.65,
        phase: 0.3,
      });

      // Äußerer weicher Bernstein-Schimmer + innerer goldener Kern
      fuegeScheinHinzu(tx, ty, tz + 0.15, 0xf5923e, 5.2, 0.3, {
        amplitude: 0.07,
        tempo: 0.65,
        phase: 0.3,
      });
      fuegeScheinHinzu(tx, ty, tz + 0.25, 0xffe09e, 2.5, 0.38, {
        amplitude: 0.06,
        tempo: 0.65,
        phase: 0.6,
      });
    }

    // --- 4. Kristall-/Akzentlichter (#ffa23e) im Steinwesen-Bereich ---
    const kristallListe = [];
    if (Array.isArray(daten.kristallPunkte) && daten.kristallPunkte.length > 0) {
      kristallListe.push(...daten.kristallPunkte);
    } else if (Array.isArray(daten.kristallAnker) && daten.kristallAnker.length > 0) {
      kristallListe.push(...daten.kristallAnker);
    } else {
      // Fallback: dezente Punkte aus den Steinwesen-Räumen oder dem steinBereich ableiten
      const steinRaeume = raeume.filter((r) => r.bereich === 'stein');
      for (const sr of steinRaeume) {
        kristallListe.push({
          x: sr.cx + sr.breite * 0.26,
          y: sr.cy + sr.hoehe * 0.12,
          z: -0.25,
        });
      }
      if (kristallListe.length === 0 && daten.steinBereich) {
        kristallListe.push({
          x: (daten.steinBereich.minX + daten.steinBereich.maxX) * 0.5,
          y: (daten.steinBereich.minY + daten.steinBereich.maxY) * 0.5,
          z: -0.2,
        });
      }
    }

    for (let i = 0; i < kristallListe.length; i++) {
      const k = kristallListe[i];
      if (!k || typeof k.x !== 'number') continue;
      const kx = k.x;
      const ky = k.y || 0;
      const kz = typeof k.z === 'number' ? k.z : -0.2;

      // Klar sichtbarer, aber ruhiger Violett-Magenta-Schein an jedem Kristall
      fuegeScheinHinzu(kx, ky, kz + 0.2, AKZENT_FARBE, 2.8, 0.34, {
        amplitude: 0.07,
        tempo: 0.5,
        phase: i * 1.7,
      });

      // Maximal MAX_KRISTALL_LICHTER echte PointLights
      if (i < MAX_KRISTALL_LICHTER) {
        const kLicht = new THREE.PointLight(AKZENT_FARBE, 2.8, 11.5, 1.3);
        kLicht.position.set(kx, ky, kz + 1.55);
        dynamikGruppe.add(kLicht);
        animierteLichter.push({
          licht: kLicht,
          basisIntensitaet: 2.8,
          amplitude: 0.08,
          tempo: 0.5,
          phase: i * 1.7,
        });
      }
    }

    // --- 5. Leichter, ruhiger Schwebestaub ---
    baueStaub(staubGrenzen, daten.steinBereich);
    setzeSparsam(sparsam);
  }

  function baueStaub(grenzen, steinBereich) {
    const anzahl = klemme(Number(optionen.staubAnzahl) || 72, 24, 140);
    const pos = new Float32Array(anzahl * 3);
    const col = new Float32Array(anzahl * 3);
    staubBasis = new Float32Array(anzahl * 5);

    const spanX = Math.max(8, grenzen.maxX - grenzen.minX);
    const spanY = Math.max(6, grenzen.maxY - grenzen.minY);

    const warmFarbe = new THREE.Color(0xffe1be);
    const sternFarbe = new THREE.Color(0xb8c8ea);
    const kristallFarbe = new THREE.Color(0xd580d9);

    for (let i = 0; i < anzahl; i++) {
      const rx = hashZahl(i * 3.1 + 1.7);
      const ry = hashZahl(i * 5.3 + 2.9);
      const rz = hashZahl(i * 7.7 + 4.1);
      const rPhase = hashZahl(i * 11.3 + 0.5) * Math.PI * 2;
      const rGeschw = 0.22 + hashZahl(i * 13.7 + 6.3) * 0.28;

      const x = grenzen.minX + rx * spanX;
      const y = grenzen.minY + ry * spanY;
      const z = -1.1 + rz * 2.4;

      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;

      staubBasis[i * 5] = x;
      staubBasis[i * 5 + 1] = y;
      staubBasis[i * 5 + 2] = z;
      staubBasis[i * 5 + 3] = rPhase;
      staubBasis[i * 5 + 4] = rGeschw;

      // Farbe je nach Zone: warm im Schiff, leicht magenta im Steinbereich, kühl außen
      const imStein =
        steinBereich &&
        x >= steinBereich.minX &&
        x <= steinBereich.maxX &&
        y >= steinBereich.minY &&
        y <= steinBereich.maxY;

      const c = imStein ? kristallFarbe : i % 4 === 0 ? sternFarbe : warmFarbe;
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }

    const geo = merkeTemp(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

    const mat = merkeTemp(
      new THREE.PointsMaterial({
        size: 0.14,
        map: staubTextur,
        vertexColors: true,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );

    staubPoints = new THREE.Points(geo, mat);
    staubPoints.name = 'schwebestaub';
    dynamikGruppe.add(staubPoints);
  }

  /**
   * Aktualisiert ruhige Licht-Atmung, langsamen Schwebestaub und Tempo-Messung.
   * Bei reduziert === true bleiben Staub und Glühen ruhig stehen.
   */
  function aktualisiere(dt, zeit = 0, reduziert = false) {
    tempoMesser.messe(dt);

    if (reduziert) {
      // Alle Lichter und Scheine ruhig auf Basiswert halten
      for (const eintrag of animierteLichter) {
        eintrag.licht.intensity = eintrag.basisIntensitaet;
      }
      for (const s of animierteScheine) {
        s.sprite.material.opacity = s.basisDeckkraft;
        s.sprite.scale.set(s.basisSkala, s.basisSkala, 1);
      }
      return;
    }

    // Sehr ruhiges, sanftes Atmen von Lampen, Triebwerk und Kristallen
    for (const eintrag of animierteLichter) {
      const welle = Math.sin(zeit * eintrag.tempo + eintrag.phase);
      eintrag.licht.intensity = eintrag.basisIntensitaet * (1 + welle * eintrag.amplitude);
    }

    for (const s of animierteScheine) {
      const welle = Math.sin(zeit * s.tempo + s.phase);
      s.sprite.material.opacity = klemme(s.basisDeckkraft * (1 + welle * s.amplitude * 1.4), 0.04, 0.85);
      const skala = s.basisSkala * (1 + welle * s.amplitude * 0.5);
      s.sprite.scale.set(skala, skala, 1);
    }

    // Langsamer, ruhiger Schwebestaub
    if (staubPoints && staubBasis) {
      const attr = staubPoints.geometry.getAttribute('position');
      const arr = attr.array;
      const anzahl = staubBasis.length / 5;
      for (let i = 0; i < anzahl; i++) {
        const x0 = staubBasis[i * 5];
        const y0 = staubBasis[i * 5 + 1];
        const z0 = staubBasis[i * 5 + 2];
        const phase = staubBasis[i * 5 + 3];
        const geschw = staubBasis[i * 5 + 4];

        arr[i * 3] = x0 + Math.sin(zeit * geschw + phase) * 0.28;
        arr[i * 3 + 1] = y0 + Math.cos(zeit * geschw * 0.72 + phase) * 0.22;
        arr[i * 3 + 2] = z0;
      }
      attr.needsUpdate = true;
    }
  }

  function holeTempo() {
    return tempoMesser.holeWerte();
  }

  function entsorge() {
    leereDynamik();
    for (const r of dauerhafteRessourcen) {
      if (r && typeof r.dispose === 'function') r.dispose();
    }
    dauerhafteRessourcen.length = 0;
    if (gruppe.parent) {
      gruppe.parent.remove(gruppe);
    }
  }

  // Direkt mit ruhiger Basis-Staubschicht initialisieren, bis bau.mjs das Layout liefert
  baueStaub(staubGrenzen, null);

  return {
    gruppe,
    aktualisiereSzene,
    setzeSparsam,
    aktualisiereLicht: aktualisiereSzene,
    aktualisiere,
    holeTempo,
    entsorge,
  };
}
