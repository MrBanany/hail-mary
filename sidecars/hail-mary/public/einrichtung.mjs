import { LICHT_HOEHE, LIEGE_HOEHE, RUNDUNG } from './masse.mjs';
import * as THREE from './vendor/three.module.min.js';
import { baueFels, erstelleSammler } from './fels.mjs';
import { schmuecke } from './deko.mjs';
import { kristallForm, stelleWerkzeugAuf } from './bereiche.mjs';

// Farben der Punktekugel, je Themenbereich eine
const BEREICH_REIHE = ['musik', 'labor', 'atelier', 'karten', 'zahlen', 'technik', 'bibliothek'];
const PUNKTFARBEN = [0xc8479c, 0x1fae9f, 0xd4502f, 0x5fae35, 0xdd9a1c, 0x3d77d8, 0x8557d6];

// --- Deterministische Helfer ---

function hashStr(str) {
  const s = String(str ?? '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function bereinigeText(text, maxZeichen = 80) {
  const sauber = String(text ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (sauber.length <= maxZeichen) return sauber;
  return sauber.slice(0, Math.max(1, maxZeichen - 1)).trimEnd() + '…';
}

export function brecheZeilen(ctx, text, maxBreite, maxZeilen) {
  const worte = bereinigeText(text, 160).split(' ').filter(Boolean);
  if (worte.length === 0) return [];
  const zeilen = [];
  let aktuell = '';

  for (const wort of worte) {
    const probe = aktuell ? `${aktuell} ${wort}` : wort;
    if (ctx.measureText(probe).width <= maxBreite) {
      aktuell = probe;
    } else {
      if (aktuell) {
        zeilen.push(aktuell);
        if (zeilen.length >= maxZeilen) {
          zeilen[maxZeilen - 1] = kuerzeAufBreite(ctx, zeilen[maxZeilen - 1] + '…', maxBreite);
          return zeilen;
        }
      }
      aktuell = kuerzeAufBreite(ctx, wort, maxBreite);
    }
  }
  if (aktuell && zeilen.length < maxZeilen) {
    zeilen.push(aktuell);
  }
  return zeilen;
}

function kuerzeAufBreite(ctx, text, maxBreite) {
  if (ctx.measureText(text).width <= maxBreite) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxBreite) {
    t = t.slice(0, -1);
  }
  return t + '…';
}

function erstelleCanvas(breite, hoehe) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const canvas = document.createElement('canvas');
  canvas.width = breite;
  canvas.height = hoehe;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

function normalisiereRaumTyp(typ, id) {
  const t = String(typ || id || '').toLowerCase();
  if (t === 'koordinator' || t === 'kommandoraum' || t === 'kommando') return 'koordinator';
  if (t === 'schlafhoehle' || t === 'schlafraum' || t === 'schlafen') return 'schlafhoehle';
  if (t === 'pinnwand' || t === 'garten' || t === 'ausguck') return t;
  return 'gruppe';
}

// Gemeinsame Optik aller Tafeln: dunkler Kristall, feine Linien, Türkis und Bernstein
const SCHIRM = { linie: '#6a4a2c', tuerkis: '#7cc4b6', bernstein: '#e2ac6c', text: '#eef2ec', leise: '#a3b5b0' };

/** glas: Farbverlauf der Tafel. Das Hauptschiff der Menschen hat eigene, kühle Schirme. */
export function beginneSchirm(breite, hoehe, titel, glas = ['#2a1a10', '#120b07']) {
  const c = erstelleCanvas(breite, hoehe);
  if (!c) return null;
  const { ctx } = c;
  const verlauf = ctx.createLinearGradient(0, 0, 0, hoehe);
  verlauf.addColorStop(0, glas[0]);
  verlauf.addColorStop(1, glas[1]);
  ctx.fillStyle = verlauf;
  ctx.fillRect(0, 0, breite, hoehe);
  ctx.textBaseline = 'middle';
  ctx.fillStyle = SCHIRM.bernstein;
  ctx.fillRect(36, 40, 10, 44);
  ctx.fillStyle = SCHIRM.text;
  ctx.font = '600 50px "Segoe UI", sans-serif';
  ctx.fillText(kuerzeAufBreite(ctx, bereinigeText(titel, 40), breite - 110), 66, 64);
  ctx.fillStyle = SCHIRM.linie;
  ctx.fillRect(36, 108, breite - 72, 3);
  return c;
}

// --- Haupt-Fabrik ---

export function erstelleEinrichtung(elternGruppe = null, optionen = {}) {
  const gruppe = new THREE.Group();
  gruppe.name = 'hail-mary-einrichtung';
  if (elternGruppe && typeof elternGruppe.add === 'function') {
    elternGruppe.add(gruppe);
  }

  const raumWurzel = new THREE.Group();
  raumWurzel.name = 'einrichtung-raeume';
  gruppe.add(raumWurzel);

  const zettelWurzel = new THREE.Group();
  zettelWurzel.name = 'einrichtung-zettel';
  gruppe.add(zettelWurzel);

  // Ressourcen-Verwaltung für sauberes Dispose
  const tempRessourcen = [];
  const zettelRessourcen = [];
  const dauerRessourcen = [];

  function merkeTemp(r) {
    if (r) tempRessourcen.push(r);
    return r;
  }

  function merkeDauer(r) {
    if (r) dauerRessourcen.push(r);
    return r;
  }

  function entsorgeListe(liste) {
    for (const r of liste) {
      if (r && typeof r.dispose === 'function') r.dispose();
    }
    liste.length = 0;
  }

  function leereGruppe(g) {
    while (g.children.length > 0) {
      g.remove(g.children[0]);
    }
  }

  // --- Materialien: alles aus Kristall und Stein, warm beleuchtet ---
  const stein = (color, extra = {}) =>
    merkeDauer(new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.15, flatShading: true, ...extra }));
  // Weiches Licht: hell in der Mitte, nach außen Bernstein, am Rand unsichtbar
  const fensterLeinwand = erstelleCanvas(256, 256);
  let fensterBild = null;
  if (fensterLeinwand) {
    const g = fensterLeinwand.ctx.createRadialGradient(128, 150, 6, 128, 128, 128);
    for (const [ort, farbe] of [[0, '#ffe9bd'], [0.35, '#f6bf74'], [0.7, '#b9692f'], [0.9, 'rgba(96, 46, 22, 0.85)'], [1, 'rgba(60, 28, 16, 0)']]) g.addColorStop(ort, farbe);
    fensterLeinwand.ctx.fillStyle = g;
    fensterLeinwand.ctx.fillRect(0, 0, 256, 256);
    fensterBild = merkeDauer(new THREE.CanvasTexture(fensterLeinwand.canvas));
    fensterBild.colorSpace = THREE.SRGBColorSpace;
  }
  const mat = {
    fels: stein(0xffffff, { vertexColors: true, roughness: 0.8, metalness: 0.05 }),
    basalt: stein(0x3a2a21),
    nacht: stein(0x0d1226, { emissive: 0x0d1226 }),
    boden: stein(0x4a3223, { roughness: 0.7 }),
    bronze: stein(0x7d4f2b, { roughness: 0.35, metalness: 0.4 }),
    glut: stein(0xd9bd94, { emissive: 0xc98a4a, emissiveIntensity: 0.35 }),
    glutDunkel: stein(0x54412f, { emissive: 0x5a3d22, emissiveIntensity: 0.3, side: THREE.DoubleSide }),
    platte: stein(0x2a1a12, { side: THREE.DoubleSide }),
    kristallstein: stein(0xe8e2d6, {
      transparent: true, opacity: 0.3, emissive: 0x3a332c, roughness: 0.08, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false,
    }),
    kante: merkeDauer(new THREE.LineBasicMaterial({ color: 0xe6dccb, transparent: true, opacity: 0.5 })),
    technik: stein(0x3b2a20),
    bronzeHell: stein(0xb0753c, { roughness: 0.35, metalness: 0.45, emissive: 0x2a1406 }),
    quarz: stein(0xe6e0d6, { transparent: true, opacity: 0.72, emissive: 0x4a4038, roughness: 0.12 }),
    schein: merkeDauer(new THREE.MeshBasicMaterial({ color: 0xffc873 })),
    fenster: merkeDauer(new THREE.MeshBasicMaterial({ map: fensterBild, color: 0xb59d8c, transparent: true, depthWrite: false })),
    fensterNacht: merkeDauer(new THREE.MeshBasicMaterial({ map: fensterBild, color: 0x6e574e, transparent: true, depthWrite: false })),
    leiste: merkeDauer(new THREE.MeshBasicMaterial({ color: 0xe9bd84 })),
    leisteKuehl: merkeDauer(new THREE.MeshBasicMaterial({ color: 0xc98a48 })),
    holo: merkeDauer(new THREE.PointsMaterial({ size: 0.045, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false })),
    holoStrahl: merkeDauer(new THREE.MeshBasicMaterial({ color: 0xd9a05a, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false })),
    pinMetall: stein(0xffa23e),
    rot: stein(0xa4503f),
    ocker: stein(0xbd8f4a),
    petrol: stein(0x3f7775),
    papier: stein(0xd9cfbb, { roughness: 0.8 }),
  };

  // Farbmaterialien je Etage, werden beim ersten Gebrauch angelegt
  const etagenFarben = new Map();
  function farbenVon(thema) {
    if (!etagenFarben.has(thema)) {
      const akzent = new THREE.Color(thema.akzent);
      const { h, s: saettigung } = akzent.getHSL({});
      const satt = new THREE.Color().setHSL(h, Math.min(1, saettigung * 1.25), 0.36);
      etagenFarben.set(thema, {
        kristall: stein(satt, { emissive: satt, emissiveIntensity: 0.1, roughness: 0.18, metalness: 0, transparent: true, opacity: 0.8 }),
        kern: merkeDauer(new THREE.MeshBasicMaterial({ color: akzent.clone().lerp(new THREE.Color(0xffffff), 0.2) })),
        leiste: merkeDauer(new THREE.MeshBasicMaterial({ color: akzent })),
        strahl: merkeDauer(new THREE.MeshBasicMaterial({ color: akzent, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false })),
        blatt: stein(0x66894a, { emissive: 0x24351a, emissiveIntensity: 0.6, side: THREE.DoubleSide }),
        stiel: stein(0x4b5a34),
        nacht: merkeDauer(new THREE.MeshBasicMaterial({ color: 0x0d0b1c })),
      });
    }
    return etagenFarben.get(thema);
  }

  // --- Animierbare Referenzen (sehr ruhig, nie schnelles Blinken) ---
  let animierteBildschirme = [];
  let hologramm = null;
  let raumFarben = []; // Farbe je Arbeitsraum
  let lifte = []; // { mesh, unten, oben, phase }
  let bewegtes = []; // (zeit) => … für Globus, Pegel, Roboterarm

  // --- Pinnwand-Zustand (überlebt Layout-Neuaufbau) ---
  let pinnwandFlache = null; // { x, y, z, breite, hoehe }
  const bekannteZettel = new Map(); // seq -> eintrag
  const zettelReihenfolge = []; // seq[]
  const MAX_ZETTEL = 16;

  // --- Canvas-Texturen (reiner Text, nie HTML) ---

  function alsTextur({ canvas }) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return merkeTemp(tex);
  }

  // Seitenschirm links: die Bereiche des laufenden Schwarms
  function erstelleBereicheTextur(bereiche) {
    const c = beginneSchirm(640, 512, 'Bereiche');
    if (!c) return null;
    const { ctx } = c;
    ctx.font = '34px "Segoe UI", sans-serif';
    bereiche.slice(0, 6).forEach((name, i) => {
      const y = 158 + i * 60;
      ctx.fillStyle = i % 2 ? SCHIRM.bernstein : SCHIRM.tuerkis;
      ctx.beginPath();
      ctx.arc(54, y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = SCHIRM.leise;
      ctx.fillText(kuerzeAufBreite(ctx, name, 510), 84, y);
    });
    return alsTextur(c);
  }

  // Hauptschirm: beide Schiffe und die Flugbahn der Kapsel
  function erstelleKommandoTextur(titel) {
    const c = beginneSchirm(1024, 512, titel || 'Kommandoraum');
    if (!c) return null;
    const { ctx } = c;
    ctx.strokeStyle = SCHIRM.linie;
    ctx.lineWidth = 2;
    for (let i = 0; i < 12; i += 1) {
      ctx.beginPath();
      ctx.moveTo(40 + i * 86, 130);
      ctx.lineTo(40 + i * 86, 480);
      ctx.stroke();
    }
    // Fadenschiff oben
    ctx.strokeStyle = SCHIRM.bernstein;
    for (let k = -4; k <= 4; k += 1) {
      ctx.beginPath();
      ctx.moveTo(210, 225);
      ctx.quadraticCurveTo(512, 225 + k * 36, 814, 225);
      ctx.stroke();
    }
    // Hauptschiff unten
    ctx.lineWidth = 4;
    ctx.strokeStyle = SCHIRM.text;
    ctx.strokeRect(340, 398, 190, 20);
    ctx.strokeRect(340, 424, 190, 20);
    ctx.strokeRect(536, 402, 90, 38);
    ctx.strokeRect(632, 410, 40, 22);
    // Kapselbahn
    ctx.setLineDash([12, 10]);
    ctx.strokeStyle = SCHIRM.tuerkis;
    ctx.beginPath();
    ctx.moveTo(660, 400);
    ctx.bezierCurveTo(760, 350, 700, 260, 524, 232);
    ctx.stroke();
    ctx.setLineDash([]);
    return alsTextur(c);
  }

  // Seitenschirm rechts: ruhige Wellen, wie eine Klangsprache
  function erstelleKlangTextur() {
    const c = beginneSchirm(640, 512, 'Funk');
    if (!c) return null;
    const { ctx } = c;
    ctx.lineWidth = 4;
    for (let k = 0; k < 4; k += 1) {
      ctx.strokeStyle = k % 2 ? SCHIRM.bernstein : SCHIRM.tuerkis;
      ctx.beginPath();
      for (let x = 40; x <= 600; x += 4) {
        const u = (x - 40) / 560;
        const y = 170 + k * 84 + Math.sin(u * (18 + k * 9)) * 30 * Math.sin(u * Math.PI) * Math.cos(u * (5 + k));
        if (x === 40) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    return alsTextur(c);
  }

  function erstelleZettelTextur(absender, textKurz, farbeHex) {
    const c = erstelleCanvas(192, 160);
    if (!c) return null;
    const { canvas, ctx } = c;

    ctx.fillStyle = farbeHex;
    ctx.fillRect(0, 0, 192, 160);

    // Obere leicht dunklere Kante (Klebestreifen)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.fillRect(0, 0, 192, 26);

    // Absender (reiner Text)
    ctx.fillStyle = '#221b2b';
    ctx.font = 'bold 20px sans-serif';
    ctx.textBaseline = 'top';
    const nameText = kuerzeAufBreite(ctx, bereinigeText(absender || 'Helfer', 16), 168);
    ctx.fillText(nameText, 12, 32);

    // Kurzer Zetteltext (reiner Text)
    ctx.fillStyle = '#33293f';
    ctx.font = '17px sans-serif';
    const zeilen = brecheZeilen(ctx, bereinigeText(textKurz || 'Notiz', 64), 168, 4);
    for (let i = 0; i < zeilen.length; i++) {
      ctx.fillText(zeilen[i], 12, 60 + i * 22);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    zettelRessourcen.push(tex);
    return tex;
  }

  // --- Räume: Steinmasse mit Höhlen, darin gewachsene Arbeitsplätze aus Kristall ---

  // Kantige Säule, oben schräg abgeschnitten wie ein gewachsener Kristall
  function saeule(s, material, x, y, z, r, h, neigung = 0) {
    s.dazu(new THREE.CylinderGeometry(r * 0.72, r, h, 6), material, x, y + h * 0.5, z, { rz: neigung, ry: x * 3.1 });
  }

  // Leuchtplatte mit Text in einem kantigen Kristallrahmen
  function leuchtplatte(ziel, s, linien, tex, x, y, z, b, h, phase) {
    const rahmen = [
      [-0.56, -0.5], [-0.46, -0.66], [0.4, -0.62], [0.57, -0.42],
      [0.55, 0.46], [0.42, 0.66], [-0.38, 0.62], [-0.57, 0.44],
    ].map(([px, py]) => new THREE.Vector3(x + px * b, y + py * h, z - 0.06));
    const mitte = new THREE.Vector3(x, y, z - 0.03);
    const ecken = [];
    rahmen.forEach((a, i) => {
      const c = rahmen[(i + 1) % rahmen.length];
      ecken.push(a, c, mitte);
      linien.push(a, c);
    });
    s.dazu(new THREE.BufferGeometry().setFromPoints(ecken), mat.platte, 0, 0, 0);
    const material = merkeTemp(new THREE.MeshBasicMaterial({ map: tex }));
    const mesh = new THREE.Mesh(merkeTemp(new THREE.PlaneGeometry(b, h)), material);
    mesh.position.set(x, y, z);
    ziel.add(mesh);
    animierteBildschirme.push({ material, phase });
  }

  // Pult: Bündel kantiger Säulen, einzelne Spitzen glimmen
  function steinpult(s, x, floorY, z, breite, seed) {
    const n = Math.max(4, Math.round(breite / 0.26));
    for (let i = 0; i < n; i += 1) {
      const u = (i + 0.5) / n;
      const w = hashStr(`${seed}-pult-${i}`);
      const px = x + (u - 0.5) * breite;
      const h = 0.42 + w * 0.3 + Math.sin(u * Math.PI) * 0.16;
      saeule(s, i % 3 ? mat.basalt : mat.bronze, px, floorY - 0.05, z - (w - 0.5) * 0.3, 0.19, h, (w - 0.5) * 0.16);
      if (i % 3 === 1) saeule(s, mat.glut, px, floorY + h - 0.08, z - (w - 0.5) * 0.3, 0.085, 0.16);
    }
  }

  // Holotisch: Sockel, Lichtkegel und eine Kugel aus Lichtpunkten mit einem Farbfleck pro Arbeitsraum
  function holotisch(ziel, s, x, floorY, z) {
    s.dazu(new THREE.CylinderGeometry(0.42, 0.52, 0.12, 24), mat.technik, x, floorY + 0.06, z);
    s.dazu(new THREE.CylinderGeometry(0.22, 0.34, 0.5, 12), mat.technik, x, floorY + 0.35, z);
    s.dazu(new THREE.CylinderGeometry(0.5, 0.4, 0.09, 24), mat.bronzeHell, x, floorY + 0.64, z);
    s.dazu(new THREE.TorusGeometry(0.44, 0.014, 4, 32), mat.leisteKuehl, x, floorY + 0.69, z, { rx: Math.PI / 2 });
    s.dazu(new THREE.CylinderGeometry(0.62, 0.36, 0.95, 20, 1, true), mat.holoStrahl, x, floorY + 1.17, z);
    // Punkte gleichmäßig auf der Kugel (Goldener Winkel), Flecken ebenso verteilt
    const aufKugel = (i, anzahl) => new THREE.Vector3().setFromSphericalCoords(1, Math.acos(1 - (2 * (i + 0.5)) / anzahl), i * 2.39996);
    const flecken = raumFarben.map((farbe, i) => ({ mitte: aufKugel(i, raumFarben.length), farbe: new THREE.Color(farbe) }));
    const punkte = [];
    const farben = [];
    for (let i = 0; i < 900; i += 1) {
      const v = aufKugel(i, 900);
      const farbe = new THREE.Color(0x6fb8ac).multiplyScalar(0.35);
      const nah = flecken.reduce((q, f) => (v.dot(f.mitte) > (q ? v.dot(q.mitte) : -2) ? f : q), null);
      const kern = nah ? Math.max(0, v.dot(nah.mitte) - 0.6) / 0.4 : 0; // 1 = Mitte des Flecks
      if (nah) farbe.lerp(nah.farbe, Math.min(1, kern * 1.8));
      punkte.push(v.multiplyScalar(0.47 + kern * 0.04 + hashStr(`holo-${i}`) * 0.03));
      farben.push(farbe.r, farbe.g, farbe.b);
    }
    const kugel = merkeTemp(new THREE.BufferGeometry().setFromPoints(punkte));
    kugel.setAttribute('color', new THREE.Float32BufferAttribute(farben, 3));
    hologramm = new THREE.Points(kugel, mat.holo);
    hologramm.add(new THREE.Mesh(merkeTemp(new THREE.SphereGeometry(0.45, 20, 14)), mat.basalt)); // dunkler Kern, damit die Farben wirken
    hologramm.position.set(x, floorY + 1.36, z);
    hologramm.rotation.z = 0.16;
    ziel.add(hologramm);
  }

  function richteEin(ziel, s, linien, r, zWand, bereiche, feld) {
    const { cx, cy, breite, hoehe, floorY } = r;

    // Bodenstein: flache Trittfläche, vorn unregelmäßig gebrochen
    const stuecke = Math.round(breite / 0.7);
    for (let i = 0; i < stuecke; i += 1) {
      const w = hashStr(`${r.id}-boden-${i}`);
      const bx = cx + ((i + 0.5) / stuecke - 0.5) * breite * 0.93;
      const kurz = 1 - Math.pow(Math.abs(bx - cx) / (breite * 0.5), 6) * 0.5;
      s.dazu(new THREE.DodecahedronGeometry(0.5, 0), mat.boden, bx, floorY - 0.36, 0.42 + w * 0.2, { ry: w * 6, rx: w * 3, sx: 0.95, sy: 0.6, sz: 0.7 * kurz });
    }

    s.dazu(new THREE.BoxGeometry(breite * 0.9, 0.3, 1.9), mat.boden, cx, floorY - 0.15, -0.5);

    namensschild(ziel, s, r);
    const werkzeug = {
      ziel,
      s,
      mat,
      linien,
      w: (i) => hashStr(`${i}-deko-${r.id}`),
      bewege(objekt, schritt) {
        objekt.traverse((o) => merkeTemp(o.geometry));
        schritt(0); // Grundstellung, auch wenn Bewegung ausgeschaltet ist
        ziel.add(objekt);
        bewegtes.push(schritt);
      },
    };
    baueDruse(werkzeug, r, feld);
    schmuecke(werkzeug, r, farbenVon(r.thema));
    if (r.typ === 'garten') {
      // Zwei Schmetterlinge um den Baum
      for (let i = 0; i < 2; i += 1) {
        const falter = new THREE.Group();
        const fluegel = [-1, 1].map((d) => {
          const m = new THREE.Mesh(new THREE.CircleGeometry(0.09, 5).translate(d * 0.08, 0, 0), i ? mat.glutDunkel : mat.leiste.clone());
          if (!i) merkeTemp(m.material).side = THREE.DoubleSide;
          falter.add(m);
          return m;
        });
        werkzeug.bewege(falter, (zeit) => {
          const d = zeit * 0.5 + i * 3;
          falter.position.set(cx + Math.cos(d) * 0.95, floorY + 1.6 + Math.sin(d * 1.7) * 0.35, -0.55 + Math.sin(d) * 0.3);
          falter.rotation.set(-0.7, Math.sin(d) * 0.8, 0);
          fluegel.forEach((m, k) => (m.rotation.y = (k ? -1 : 1) * (0.5 + Math.sin(zeit * 9 + i) * 0.7)));
        });
      }
    }

    if (r.typ === 'schlafhoehle') {
      // Nester: halbrunde, kantige Mulden an der Rückwand
      const n = 4;
      for (let i = 0; i < n; i += 1) {
        const nx = cx + ((i + 0.5) / n - 0.5) * breite * 0.78;
        const ny = floorY + 0.12 + (i % 2) * 1.05;
        s.dazu(new THREE.TorusGeometry(0.56, 0.13, 5, 9), mat.bronze, nx, ny + 0.55, zWand + 0.35, { rz: i, sy: 0.85 });
        s.dazu(new THREE.CircleGeometry(0.52, 9), mat.glutDunkel, nx, ny + 0.55, zWand + 0.3, { sy: 0.85 });
      }
      // Mond und Sterne hängen als Mobile über den Betten
      const mobile = new THREE.Group();
      const sichel = new THREE.Shape().absarc(0, 0, 0.24, 0.8, Math.PI * 2 - 0.8).absarc(0.13, 0, 0.176, Math.PI * 2 - 1.35, 1.35, true);
      const mond = new THREE.Mesh(new THREE.ExtrudeGeometry(sichel, { depth: 0.05, bevelEnabled: false, curveSegments: 9 }), mat.glut);
      mond.rotation.z = 0.35;
      mobile.add(mond);
      for (const [d, tief] of [[-0.62, 0.22], [0.58, 0.3], [0.32, -0.12]]) {
        const stern = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), mat.leiste);
        stern.position.set(d, -tief, 0);
        mobile.add(stern);
      }
      mobile.position.set(cx, cy + hoehe * 0.33, -0.5);
      werkzeug.bewege(mobile, (zeit) => (mobile.rotation.y = Math.sin(zeit * 0.3) * 0.8));
      // Kissen und eine Decke, die über die Kante hängt
      for (const [d, m] of [[-0.24, mat.papier], [0.06, mat.petrol], [0.26, mat.ocker]]) s.dazu(new THREE.IcosahedronGeometry(0.2, 1), m, cx + breite * d, floorY + LIEGE_HOEHE + 0.07, -1.25, { sy: 0.42, sx: 1.4 });
      s.dazu(new THREE.BoxGeometry(0.85, 0.5, 0.03), mat.petrol, cx - breite * 0.16, floorY + LIEGE_HOEHE - 0.22, -0.32, { rx: -0.08 });
      for (let i = 0; i < 3; i += 1) s.dazu(new THREE.BoxGeometry(0.86, 0.05, 0.035), i % 2 ? mat.ocker : mat.papier, cx - breite * 0.16, floorY + LIEGE_HOEHE - 0.08 - i * 0.14, -0.31 + i * 0.011, { rx: -0.08 });
      // Gewachsener Felsvorsprung als oberer Schlafplatz
      const sims = floorY + LIEGE_HOEHE;
      s.dazu(new THREE.BoxGeometry(breite * 0.66, 0.16, 1.1), mat.boden, cx, sims - 0.08, -1.05);
      for (let i = 0; i < 7; i += 1) {
        const w = hashStr(`${r.id}-sims-${i}`);
        s.dazu(new THREE.DodecahedronGeometry(0.42, 0), mat.boden, cx + ((i + 0.5) / 7 - 0.5) * breite * 0.68, sims - 0.24, -0.75 + w * 0.15, { ry: w * 6, rx: w * 3, sy: 0.5, sz: 0.7 });
      }
      return;
    }
    if (r.typ === 'pinnwand') {
      const b = 3.5;
      const h = 1.75;
      leuchtplatte(ziel, s, linien, null, cx, floorY + 1.85, zWand + 0.42, b, h, 0);
      animierteBildschirme.pop().material.color.set(0x3a2517);
      pinnwandFlache = { x: cx, y: floorY + 1.85, z: zWand + 0.45, breite: b - 0.2, hoehe: h - 0.16 };
      steinpult(s, cx, floorY, zWand + 0.45, 2.2, r.id);
      // Teeecke am Stein: Bronzekanne, Becher und Dampf
      const kx = cx - breite * 0.36;
      s.dazu(new THREE.DodecahedronGeometry(0.5, 0), mat.basalt, kx, floorY + 0.4, -0.95, { sy: 0.8, sz: 0.6 });
      s.dazu(new THREE.BoxGeometry(0.88, 0.06, 0.5), mat.boden, kx, floorY + 0.77, -0.95);
      s.dazu(new THREE.CylinderGeometry(0.1, 0.17, 0.3, 8), mat.bronzeHell, kx - 0.2, floorY + 0.95, -0.95);
      s.dazu(new THREE.ConeGeometry(0.11, 0.1, 8), mat.bronze, kx - 0.2, floorY + 1.15, -0.95);
      for (let i = 0; i < 3; i += 1) s.dazu(new THREE.CylinderGeometry(0.055, 0.045, 0.1, 8), [mat.papier, mat.petrol, mat.ocker][i], kx + 0.12 + i * 0.12, floorY + 0.85, -0.85 - (i % 2) * 0.12);
      for (let i = 0; i < 3; i += 1) {
        const dampf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 0), mat.kristallstein);
        werkzeug.bewege(dampf, (zeit) => {
          const p = (zeit * 0.25 + i / 3) % 1;
          dampf.position.set(kx + 0.12 + Math.sin(p * 6 + i) * 0.04, floorY + 0.95 + p * 0.5, -0.85);
          dampf.scale.setScalar(Math.sin(p * Math.PI) * 1.3 + 0.01);
        });
      }
      return;
    }
    if (r.typ === 'koordinator') {
      // Kommandohöhle: drei Kristalltafeln über einem Steinpult, daneben die Kugel mit allen Arbeitshöhlen
      const y = floorY + 2.1;
      leuchtplatte(ziel, s, linien, erstelleKommandoTextur(r.titel), cx, y, zWand + 0.75, 1.9, 0.95, 0);
      leuchtplatte(ziel, s, linien, erstelleBereicheTextur(bereiche), cx - 1.62, y - 0.12, zWand + 0.95, 0.95, 0.76, 2);
      leuchtplatte(ziel, s, linien, erstelleKlangTextur(), cx + 1.62, y - 0.12, zWand + 0.95, 0.95, 0.76, 4);
      steinpult(s, cx, floorY, zWand + 0.6, 2.6, r.id);
      holotisch(ziel, s, cx + breite * 0.36, floorY, -0.35);
      return;
    }
  }

  /** Aufgebrochene Felsöffnung, dahinter sanftes warmes Licht. Nichts davor, damit Wesen und Tafel wirken. */
  function baueFenster(ziel, s, w, r, a) {
    const [lx, ly] = [r.cx, r.floorY + LICHT_HOEHE];
    const gross = Math.min(1.5, a * 0.56);
    const licht = new THREE.Mesh(merkeTemp(new THREE.CircleGeometry(gross * 1.12, 32)), r.typ === 'schlafhoehle' ? mat.fensterNacht : mat.fenster);
    licht.position.set(lx, ly, -1.62);
    licht.scale.x = 1.15;
    ziel.add(licht);
    const n = 20;
    for (let i = 0; i < n; i += 1) {
      const winkel = ((i + w(i + 900) * 0.6) / n) * Math.PI * 2;
      const weit = gross * (1.06 + w(i + 910) * 0.1);
      const y = ly + Math.sin(winkel) * weit;
      if (y < r.floorY) continue;
      s.dazu(new THREE.DodecahedronGeometry(0.17 + w(i + 920) * 0.17, 0), i % 3 ? mat.boden : mat.basalt, lx + Math.cos(winkel) * weit * 1.15, y, -1.5 + w(i + 930) * 0.15, { rx: w(i + 940) * 6, ry: w(i + 950) * 6, sx: 1.3 });
    }
  }

  // Kristallhöhle: aufgebrochener Steinrand mit Quarz, eine Öffnung mit sanftem Licht,
  // große Kristalle links und rechts und eine Steinbank mit dem Werkzeug des Themas
  function baueDruse(werkzeug, r, feld) {
    const { s, w } = werkzeug;
    const f = farbenVon(r.bereich ?? r.thema);
    const [a, b] = [r.breite * 0.5, r.hoehe * 0.5];
    const wand = (winkel, mass) => {
      const [c, h] = [Math.cos(winkel), Math.sin(winkel)];
      return [r.cx + Math.sign(c) * Math.abs(c) ** (2 / RUNDUNG) * a * mass, Math.max(r.cy + Math.sign(h) * Math.abs(h) ** (2 / RUNDUNG) * b * mass, r.floorY - 0.55)];
    };

    // Steinrand: zwei Lagen Brocken, dazwischen Quarzspitzen. Vor Gängen bleibt er offen.
    const n = Math.round(r.breite * 5.2);
    for (let i = 0; i < n * 2; i += 1) {
      const winkel = ((i + w(i) * 0.7) / n) * Math.PI * 2;
      const lage = i < n ? 0 : 1;
      const [x, y] = wand(winkel, 1.07 + lage * 0.11 + w(i + 100) * 0.05);
      if (feld.hohl(x, y) < 0.12) continue;
      const vorSchild = y < r.floorY && Math.abs(x - r.cx) < 2.3; // das Namensschild bleibt frei
      const g = 0.2 + w(i + 200) * 0.2;
      s.dazu(new THREE.DodecahedronGeometry(g, 0), w(i + 300) > 0.45 ? mat.basalt : mat.technik, x, y, (vorSchild ? 0.4 : 0.62) - lage * 0.3 + w(i + 400) * 0.3, { rx: w(i + 500) * 6, ry: w(i + 600) * 6, rz: w(i + 700) * 6, sx: 1.25, sy: 0.85 });
    }
    for (let i = 0; i < 20; i += 1) {
      const winkel = -0.25 + ((i + w(i + 800)) / 20) * (Math.PI + 0.5);
      const [x, y] = wand(winkel, 1.02);
      if (feld.hohl(x, y) < -0.25 || y < r.floorY + 0.3) continue;
      const h = 0.2 + w(i + 820) ** 2 * 0.5;
      s.dazu(kristallForm(h * 0.2, h), mat.quarz, x, y, 0.7, { rz: winkel + Math.PI / 2 + (w(i + 840) - 0.5) * 1.2, rx: 0.5 });
    }

    if (r.typ === 'garten' || r.typ === 'ausguck') return;
    if (r.typ !== 'pinnwand') baueFenster(werkzeug.ziel, s, w, r, a);

    // Große Kristalle, innen glüht ein heller Kern
    const gruppe = (seite, hoch, anzahl) => {
      for (let i = 0; i < anzahl; i += 1) {
        const k = i / (anzahl - 1);
        const h = hoch * (1 - k * 0.62) * (0.88 + w(i + seite * 20 + 1100) * 0.24);
        const x = r.cx + seite * (a * 0.84 - (i % 3) * 0.24 - w(i + seite * 30 + 1200) * 0.1);
        const z = -0.95 + k * 0.7;
        const dreh = { rz: seite * (0.04 + (1 - (i % 3)) * 0.14), ry: i * 0.9 };
        s.dazu(kristallForm(h * 0.14, h), f.kristall, x, r.floorY - 0.05, z, dreh);
        if (i < 4) s.dazu(kristallForm(h * 0.06, h * 0.36), f.kern, x, r.floorY, z, dreh);
      }
    };
    gruppe(-1, 1.9, 8);
    gruppe(1, r.bereich ? 1.5 : 1.7, r.bereich ? 5 : 7);
    if (!r.bereich) return;

    // Steinbank mit Werkzeug
    const ort = { x: r.cx + a * 0.66, y: r.floorY + 0.4, z: -0.35 };
    for (const [d, g] of [[-0.35, 0.42], [0.3, 0.46], [0, 0.4]]) s.dazu(new THREE.DodecahedronGeometry(g, 0), mat.basalt, ort.x + d, r.floorY + 0.1, ort.z, { ry: d * 5, sx: 1.2, sy: 0.6, sz: 0.75 });
    s.dazu(new THREE.CylinderGeometry(0.62, 0.56, 0.12, 7), mat.boden, ort.x, ort.y - 0.05, ort.z, { sx: 1.1, sz: 0.55 });
    stelleWerkzeugAuf(werkzeug, r.bereich.art, f, ort);
  }

  // Türschild vorn an der Bodenkante: Farbe der Etage, Name des Raums, Themenbereich oder Etage
  function namensschild(ziel, s, r) {
    const c = erstelleCanvas(880, 80);
    if (!c) return;
    const { ctx } = c;
    ctx.fillStyle = '#1a110b';
    ctx.fillRect(0, 0, 880, 80);
    ctx.fillStyle = `#${(r.bereich ?? r.thema).akzent.toString(16).padStart(6, '0')}`;
    const zeichen = r.bereich?.zeichen;
    ctx.fillRect(0, 0, zeichen ? 84 : 16, 80);
    // Das Zeichen des Themas, dunkel auf seiner Farbe
    ctx.strokeStyle = '#1a110b';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const linie of zeichen ?? []) {
      ctx.beginPath();
      for (const [x, y] of linie) ctx.lineTo(42 + x * 27, 40 - y * 27);
      ctx.stroke();
    }
    ctx.textBaseline = 'middle';
    ctx.font = '600 28px "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    const art = r.bereich?.name ?? r.thema.name;
    ctx.fillText(art, 856, 43);
    const links = zeichen ? 106 : 38;
    const rest = 818 - links - ctx.measureText(art).width;
    ctx.textAlign = 'left';
    ctx.fillStyle = SCHIRM.text;
    ctx.font = '600 38px "Segoe UI", sans-serif';
    ctx.fillText(kuerzeAufBreite(ctx, r.titel, rest), links, 42);
    const b = Math.min(3.5, r.breite * 0.72);
    const h = b / 11;
    const mesh = new THREE.Mesh(merkeTemp(new THREE.PlaneGeometry(b, h)), merkeTemp(new THREE.MeshBasicMaterial({ map: alsTextur(c) })));
    mesh.position.set(r.cx, r.floorY - 0.3, 1.16);
    ziel.add(mesh);
    s.dazu(new THREE.BoxGeometry(b + 0.08, h + 0.08, 0.06), mat.bronzeHell, r.cx, r.floorY - 0.3, 1.12);
  }

  function baueVerbindung(ziel, s, v) {
    const f = farbenVon(v.thema);
    const x = (v.ax + v.bx) * 0.5;
    if (v.typ === 'gang') {
      const l = v.bx - v.ax;
      s.dazu(new THREE.BoxGeometry(l + 0.8, 0.3, 1.9), mat.boden, x, v.ay - 0.151, -0.45);
      // Zwei Quarzgruppen markieren den Durchgang
      for (const seite of [-1, 1]) {
        for (let i = 0; i < 3; i += 1) {
          const h = 0.5 - i * 0.12;
          s.dazu(kristallForm(h * 0.17, h), i ? mat.quarz : f.kristall, x + seite * (l * 0.28 + i * 0.1), v.ay, -1.05 + i * 0.1, { rz: -seite * (0.1 + i * 0.25) });
        }
      }
      return;
    }
    // Lichtlift: Strahl mit Ringen, eine Scheibe gleitet langsam auf und ab
    const unten = Math.min(v.ay, v.by);
    const oben = Math.max(v.ay, v.by);
    const z = -0.95;
    s.dazu(new THREE.CylinderGeometry(0.4, 0.4, oben - unten, 14, 1, true), mat.holoStrahl, x, (unten + oben) * 0.5, z);
    s.dazu(new THREE.CylinderGeometry(0.5, 0.58, 0.08, 14), mat.bronzeHell, x, unten + 0.04, z);
    for (const y of [unten + 0.1, oben - 1.15, oben - 0.72]) s.dazu(new THREE.TorusGeometry(0.44, 0.022, 4, 24), mat.bronzeHell, x, y, z, { rx: Math.PI / 2 });
    const scheibe = new THREE.Mesh(merkeTemp(new THREE.CylinderGeometry(0.37, 0.3, 0.07, 14)), f.kristall);
    scheibe.position.set(x, unten + 0.4, z);
    ziel.add(scheibe);
    lifte.push({ mesh: scheibe, unten: unten + 0.2, oben: oben - 0.5, phase: x });
  }

  // --- Pinnwand-Zettel aufhängen (idempotent pro seq, überlebt Layout-Neuaufbau) ---

  const ZETTEL_FARBEN = ['#f5e08a', '#f5c088', '#d7b8f0', '#b7e3b9', '#f2d399'];

  function zeichneAlleZettel() {
    leereGruppe(zettelWurzel);
    entsorgeListe(zettelRessourcen);

    if (!pinnwandFlache || zettelReihenfolge.length === 0) return;

    const spalten = 4;
    const reihen = 4;
    const zelleB = pinnwandFlache.breite / spalten;
    const zelleH = pinnwandFlache.hoehe / reihen;
    const zettelB = Math.min(0.62, zelleB * 0.84);
    const zettelH = Math.min(0.46, zelleH * 0.82);

    const startX = pinnwandFlache.x - pinnwandFlache.breite * 0.5 + zelleB * 0.5;
    const startY = pinnwandFlache.y + pinnwandFlache.hoehe * 0.5 - zelleH * 0.5;

    for (let i = 0; i < zettelReihenfolge.length; i++) {
      const seq = zettelReihenfolge[i];
      const eintrag = bekannteZettel.get(seq);
      if (!eintrag) continue;

      const col = i % spalten;
      const row = Math.floor(i / spalten) % reihen;
      const seed = hashStr(`zettel-${seq}`);

      const zx = startX + col * zelleB + (seed - 0.5) * 0.07;
      const zy = startY - row * zelleH + (hashStr(`zy-${seq}`) - 0.5) * 0.05;
      const zz = pinnwandFlache.z + 0.015 + i * 0.002;

      const farbe = ZETTEL_FARBEN[Math.abs(Number(seq) || i) % ZETTEL_FARBEN.length];
      const tex = erstelleZettelTextur(eintrag.absender, eintrag.textKurz || eintrag.text, farbe);

      const zGeo = new THREE.PlaneGeometry(zettelB, zettelH);
      zettelRessourcen.push(zGeo);
      const zMat = new THREE.MeshStandardMaterial({
        map: tex,
        color: tex ? 0xffffff : new THREE.Color(farbe),
        roughness: 0.85,
        metalness: 0.02,
      });
      zettelRessourcen.push(zMat);

      const zMesh = new THREE.Mesh(zGeo, zMat);
      zMesh.position.set(zx, zy, zz);
      zMesh.rotation.z = (seed - 0.5) * 0.14;
      zettelWurzel.add(zMesh);

      // Kleiner Pin oben mittig
      const pinGeo = new THREE.SphereGeometry(0.032, 6, 6);
      zettelRessourcen.push(pinGeo);
      const pin = new THREE.Mesh(pinGeo, mat.pinMetall);
      pin.position.set(zx, zy + zettelH * 0.39, zz + 0.025);
      zettelWurzel.add(pin);
    }
  }

  function haengeZettelAuf(eintrag) {
    if (!eintrag) return;
    const seq = eintrag.seq ?? `${eintrag.absender || 'h'}-${eintrag.textKurz || eintrag.text || zettelReihenfolge.length}`;
    if (bekannteZettel.has(seq)) return;

    bekannteZettel.set(seq, {
      seq,
      absender: bereinigeText(eintrag.absender || 'Helfer', 20),
      textKurz: bereinigeText(eintrag.textKurz || eintrag.text || '', 80),
    });
    zettelReihenfolge.push(seq);

    while (zettelReihenfolge.length > MAX_ZETTEL) {
      const alt = zettelReihenfolge.shift();
      bekannteZettel.delete(alt);
    }

    zeichneAlleZettel();
  }

  // --- Haupt-Aufbau: aktualisiereRaeume(layout) ---

  function aktualisiereRaeume({ raeume, verbindungen, feld }) {
    leereGruppe(raumWurzel);
    entsorgeListe(tempRessourcen);
    animierteBildschirme = [];
    hologramm = null;
    lifte = [];
    bewegtes = [];
    pinnwandFlache = null;

    const zWand = -1.75;
    const lampenAnker = [];
    const linien = [];
    const s = erstelleSammler();

    raumWurzel.add(new THREE.Mesh(merkeTemp(baueFels(feld, raeume)), mat.fels));

    const arbeitsraeume = raeume.filter((r) => normalisiereRaumTyp(r.typ, r.id) === 'gruppe');
    const bereiche = arbeitsraeume.map((r) => bereinigeText(r.titel || r.id, 40));
    raumFarben = arbeitsraeume.map((r, i) => PUNKTFARBEN[(r.bereich ? BEREICH_REIHE.indexOf(r.bereich.art) : i) % PUNKTFARBEN.length]);
    for (const roh of raeume) {
      const r = {
        ...roh,
        typ: normalisiereRaumTyp(roh.typ, roh.id),
        titel: bereinigeText(roh.titel || roh.id, 40),
        ziel: bereinigeText(roh.ziel, 120),
      };
      richteEin(raumWurzel, s, linien, r, zWand, bereiche, feld);
      lampenAnker.push({ x: r.cx, y: r.cy + r.hoehe * 0.34, z: -0.6, raumId: r.id });
    }
    for (const v of verbindungen) baueVerbindung(raumWurzel, s, v);

    s.fertig(raumWurzel, merkeTemp);
    raumWurzel.add(new THREE.LineSegments(merkeTemp(new THREE.BufferGeometry().setFromPoints(linien)), mat.kante));

    // Bekannte Pinnwand-Zettel auf die neue Pinnwand übertragen
    zeichneAlleZettel();
    return { lampenAnker };
  }

  // --- Ruhige Aktualisierung (pausiert bei reduziert) ---

  function aktualisiere(dt, zeit = 0, reduziert = false) {
    if (reduziert) return;
    if (hologramm) hologramm.rotation.y = zeit * 0.25;
    for (const b of bewegtes) b(zeit);
    for (const l of lifte) l.mesh.position.y = l.unten + (l.oben - l.unten) * (0.5 - 0.5 * Math.cos(zeit * 0.45 + l.phase));
    for (const b of animierteBildschirme) {
      b.material.color.setScalar(0.96 + Math.sin(zeit * 0.6 + b.phase) * 0.04);
    }
  }

  // --- Aufräumen ---

  function entsorge() {
    leereGruppe(raumWurzel);
    leereGruppe(zettelWurzel);
    entsorgeListe(tempRessourcen);
    entsorgeListe(zettelRessourcen);
    entsorgeListe(dauerRessourcen);
    animierteBildschirme = [];
    bekannteZettel.clear();
    zettelReihenfolge.length = 0;
    if (gruppe.parent) {
      gruppe.parent.remove(gruppe);
    }
  }

  return {
    gruppe,
    aktualisiereRaeume,
    haengeZettelAuf,
    aktualisiere,
    entsorge,
  };
}
