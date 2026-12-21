import { brecheZeilen } from './einrichtung.mjs';
import * as THREE from './vendor/three.module.min.js';

const B = 512;
const H = 232;
const FARBE = { arbeitet: '#e2ac6c', fertig: '#7fd6a4' };

/** Woran jemand arbeitet, in einem kurzen Satz. */
export function arbeitsText(helfer) {
  if (helfer.rolle === 'beobachter') return 'Passt auf, dass keiner feststeckt';
  let text = String(helfer.aufgabeVoll || helfer.aufgabeKurz || '').trim();
  // Bei Claude heißt der Helfer wie seine Aufgabe. Dann steht hier, was er gerade tut
  if (text.startsWith(String(helfer.name || helfer.id || ' ').replace(/…?( \d+)?$/, ''))) text = helfer.zustand === 'fertig' ? 'Fertig' : helfer.aktivitaet || text;
  const satz = text.split(/(?<=[a-zäöüß)]{2}[.!?])\s/)[0].replace(/\.$/, '');
  return satz.length > 70 ? `${satz.slice(0, 70).replace(/\s+\S*$/, '')} …` : satz;
}

// Umriss der Tafel: ein langes Sechseck mit schrägen Ecken
const ECKEN = [[1.12, 0.16], [0.94, 0.52], [-0.94, 0.52], [-1.12, 0.16], [-1.02, -0.5], [1.02, -0.5]];

function tafelForm(mass) {
  const form = new THREE.ShapeGeometry(new THREE.Shape(ECKEN.map(([x, y]) => new THREE.Vector2(x * mass, y * mass))));
  const { position, uv } = form.attributes;
  for (let i = 0; i < position.count; i += 1) uv.setXY(i, position.getX(i) / 2.3 + 0.5, position.getY(i) / 1.042 + 0.5);
  return form;
}

/** Dunkle Kristalltafel über einem Wesen: seine Aufgabe und darunter fünf Rauten als Fortschritt. Sie hängt an zwei Fäden. */
export function erstelleTafel() {
  const canvas = document.createElement('canvas');
  canvas.width = B;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const textur = new THREE.CanvasTexture(canvas);
  textur.colorSpace = THREE.SRGBColorSpace;
  textur.anisotropy = 4;
  const bild = new THREE.MeshBasicMaterial({ map: textur });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd39a4a, emissive: 0x3a2008, roughness: 0.35, metalness: 0.4, flatShading: true });
  const formen = [tafelForm(1.045), tafelForm(1), new THREE.BoxGeometry(0.016, 0.62, 0.016)];
  const gruppe = new THREE.Group();
  const flaeche = new THREE.Mesh(formen[1], bild);
  flaeche.position.z = 0.03;
  gruppe.add(new THREE.Mesh(formen[0], gold), flaeche);
  for (const x of [-0.8, 0.8]) {
    const faden = new THREE.Mesh(formen[2], gold);
    faden.position.set(x, 0.82, -0.02);
    gruppe.add(faden);
  }

  let name = '';
  let text = '';
  let zustand = '';
  let naechstes = 0;

  function male(t) {
    const verlauf = ctx.createLinearGradient(0, 0, B * 0.6, H);
    verlauf.addColorStop(0, '#33231a');
    verlauf.addColorStop(0.45, '#160e0a');
    verlauf.addColorStop(1, '#0c0705');
    ctx.fillStyle = verlauf;
    ctx.fillRect(0, 0, B, H);
    const farbe = FARBE[zustand] || '#a39a8c';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = farbe;
    ctx.font = '600 30px "Segoe UI", sans-serif';
    ctx.fillText(name, B / 2, 30);
    ctx.fillStyle = '#f7efe2';
    ctx.font = '600 37px "Segoe UI", sans-serif';
    const zeilen = brecheZeilen(ctx, text, B - 76, 2);
    zeilen.forEach((z, i) => ctx.fillText(z, B / 2, (zeilen.length > 1 ? 78 : 100) + i * 46));
    // Bei der Arbeit füllen sich die Rauten immer wieder, fertig leuchten alle
    const voll = zustand === 'fertig' ? 5 : zustand === 'arbeitet' ? 1 + (Math.floor(t * 0.7) % 5) : 0;
    for (let i = 0; i < 5; i += 1) {
      const [x, y] = [B / 2 + (i - 2) * 46, 188];
      ctx.beginPath();
      ctx.moveTo(x, y - 22);
      ctx.lineTo(x + 14, y);
      ctx.lineTo(x, y + 22);
      ctx.lineTo(x - 14, y);
      ctx.closePath();
      ctx.fillStyle = i < voll ? (zustand === 'fertig' ? farbe : '#ffe2b0') : '#5a3a20';
      ctx.fill();
    }
    textur.needsUpdate = true;
  }

  return {
    gruppe,
    setze(neuerName, neuerText, neuerZustand) {
      if (neuerText === text && neuerZustand === zustand) return;
      name = neuerName;
      text = neuerText;
      zustand = neuerZustand;
      naechstes = 0;
    },
    aktualisiere(t, reduziert) {
      if (!gruppe.visible || t < naechstes) return;
      male(reduziert ? 2 : t);
      // Viermal je Sekunde reicht, eine fertige Tafel steht still
      naechstes = reduziert || zustand !== 'arbeitet' ? Infinity : t + 0.25;
    },
    entsorge() {
      for (const r of [...formen, textur, bild, gold]) r.dispose();
    },
  };
}
