import * as THREE from './vendor/three.module.min.js';

// Themenhöhlen: Woran ein Team arbeitet, sieht man an der Farbe der Kristalle und am Werkzeug auf der Steinbank.
// woerter erkennt das Thema in Titel und Aufgaben, zeichen ist in die Bronzescheibe an der Wand geschnitzt.

const BEREICHE = {
  musik: {
    name: 'Klanghöhle',
    akzent: 0x4f9be8,
    woerter: /musik|klang|sound|audio|melodie|\bton\b|töne|stimme|sprachausgabe|song|podcast/gi,
    zeichen: [[[-0.5, -0.6], [-0.5, 0.7], [0.6, 0.95], [0.6, -0.35]], [[-0.5, -0.6], [-0.85, -0.75], [-0.85, -0.45], [-0.5, -0.4]], [[0.6, -0.35], [0.25, -0.5], [0.25, -0.2], [0.6, -0.15]]],
  },
  labor: {
    name: 'Prüfhöhle',
    akzent: 0x4fc98a,
    woerter: /prüf|pruef|\btest|review|kontroll|qualität|audit|verif|fehlersuche/gi,
    zeichen: [[[-0.25, 0.9], [-0.25, 0.2], [-0.8, -0.8], [0.8, -0.8], [0.25, 0.2], [0.25, 0.9]], [[-0.4, 0.9], [0.4, 0.9]], [[-0.5, -0.25], [0.5, -0.25]]],
  },
  atelier: {
    name: 'Bilderhöhle',
    akzent: 0xe0709a,
    woerter: /(?<!vor|aus|fort)bild(?!ung)|grafik|design|farbe|zeichn|foto|video|logo|icon|animation|\bui\b|oberfläche|layout|thumbnail|3d/gi,
    zeichen: [[[-0.9, -0.7], [-0.9, 0.7], [0.9, 0.7], [0.9, -0.7], [-0.9, -0.7]], [[-0.7, -0.5], [-0.25, 0.25], [0.1, -0.2], [0.35, 0.1], [0.7, -0.5]]],
  },
  karten: {
    name: 'Kartenhöhle',
    akzent: 0xf0a03c,
    woerter: /karte|\bmap|level|welt|terrain|landschaft|insel|reise|\bort(e|en)?\b|route/gi,
    zeichen: [[[0, -0.9], [-0.55, 0.05], [-0.55, 0.5], [-0.25, 0.9], [0.25, 0.9], [0.55, 0.5], [0.55, 0.05], [0, -0.9]], [[-0.18, 0.4], [0, 0.58], [0.18, 0.4], [0, 0.22], [-0.18, 0.4]]],
  },
  zahlen: {
    name: 'Zahlenhöhle',
    akzent: 0xe8d060,
    woerter: /zahl|\bdaten|statistik|geld|budget|umsatz|preis|markt|kosten|wachstum|finanz|analys|messen|messung|rechnung/gi,
    zeichen: [[[-0.9, 0.9], [-0.9, -0.8], [0.9, -0.8]], [[-0.6, -0.4], [-0.15, 0.1], [0.2, -0.15], [0.8, 0.75]], [[0.4, 0.75], [0.8, 0.75], [0.8, 0.35]]],
  },
  technik: {
    name: 'Werkhöhle',
    akzent: 0xf0714a,
    woerter: /\bcod(e|ing)|program|technik|skript|script|server|\bapi\b|\bbug|\bfix|plugin|datenbank|install|umsetz|implement|backend|frontend|deploy/gi,
    zeichen: [[[-0.45, 0.6], [-0.95, 0], [-0.45, -0.6]], [[0.45, 0.6], [0.95, 0], [0.45, -0.6]], [[0.2, 0.75], [-0.2, -0.75]]],
  },
  bibliothek: {
    name: 'Schriftenhöhle',
    akzent: 0x9a7cf0,
    woerter: /recherch|quelle|text|schreib|notiz|dokument|\bdoku|lesen|regeln|neuheit|artikel|wissen|sammel|finden|suche|erforsch|beispiel|research/gi,
    zeichen: [[[0, -0.6], [-0.45, -0.4], [-0.95, -0.5], [-0.95, 0.55], [-0.45, 0.65], [0, 0.45], [0, -0.6]], [[0, -0.6], [0.45, -0.4], [0.95, -0.5], [0.95, 0.55], [0.45, 0.65], [0, 0.45]]],
  },
};
for (const [art, b] of Object.entries(BEREICHE)) b.art = art;

/** Der Titel zählt dreifach. Bibliothek ist oft nur Beiwerk ("Zahlen sammeln") und gewinnt deshalb nur, wenn sonst nichts passt. */
export function waehleBereich(titel, aufgaben = '') {
  const punkte = (b) => (titel.match(b.woerter)?.length || 0) * 3 + (aufgaben.match(b.woerter)?.length || 0);
  const { bibliothek, ...rest } = BEREICHE;
  const bester = Object.values(rest).reduce((a, b) => (punkte(b) > punkte(a) ? b : a));
  if (punkte(bester)) return bester;
  return punkte(bibliothek) ? bibliothek : null;
}

// --- Werkzeuge: alles aus Stein, Kristall und Bronze. x, y, z ist die Mitte der Steinbank oben ---

const kiste = (b, h, t) => new THREE.BoxGeometry(b, h, t);
const rohr = (oben, unten, h, n = 6) => new THREE.CylinderGeometry(oben, unten, h, n);

/** Gewachsener Kristall: sechs Kanten, oben spitz. Steht mit dem Fuß im Nullpunkt. */
export const kristallForm = (r, h) => new THREE.LatheGeometry([[0, 0], [r * 0.8, 0], [r, h * 0.12], [r * 0.9, h * 0.74], [0, h]].map(([x, y]) => new THREE.Vector2(x, y)), 6);

function zahnrad(bewege, material, x, y, z, gross, zaehne, tempo) {
  const rad = new THREE.Group();
  rad.add(new THREE.Mesh(new THREE.TorusGeometry(gross * 0.75, gross * 0.2, 5, 16), material));
  for (let k = 0; k < zaehne; k += 1) {
    const d = (k / zaehne) * Math.PI * 2;
    const zahn = new THREE.Mesh(kiste(gross * 0.26, gross * 0.26, 0.07), material);
    zahn.position.set(Math.cos(d) * gross, Math.sin(d) * gross, 0);
    zahn.rotation.z = d;
    rad.add(zahn);
  }
  rad.position.set(x, y, z);
  bewege(rad, (zeit) => (rad.rotation.z = zeit * tempo));
}

const WERKZEUG = {
  // Stehende Klangplatten, zwei Schlägel tippen sie der Reihe nach an
  musik({ s, mat, bewege }, f, x, y, z) {
    for (let i = 0; i < 7; i += 1) {
      const u = i / 3 - 1;
      s.dazu(kristallForm(0.075, 0.62 - Math.abs(u) * 0.2), f.kristall, x + u * 0.48, y, z - 0.12 + Math.abs(u) * 0.14, { sz: 0.35 });
    }
    for (const d of [0, 1]) {
      const schlaegel = new THREE.Group();
      const stiel = new THREE.Mesh(rohr(0.012, 0.012, 0.34, 5), mat.bronzeHell);
      stiel.position.y = 0.17;
      schlaegel.add(stiel, new THREE.Mesh(new THREE.IcosahedronGeometry(0.045, 0), mat.bronzeHell));
      bewege(schlaegel, (zeit) => {
        const takt = zeit * 1.1 + d * 0.5;
        schlaegel.position.set(x + (((Math.floor(takt) * (d ? 3 : 2)) % 7) / 3 - 1) * 0.48, y + 0.5 + Math.abs(Math.sin(takt * Math.PI)) * 0.16, z + 0.12);
        schlaegel.rotation.x = 0.7;
      });
    }
  },
  // Gravierte Tafeln stehen im Gestell, eine schwebt heraus und dreht sich
  bibliothek({ s, mat, w, bewege }, f, x, y, z) {
    s.dazu(kiste(1.1, 0.06, 0.3), mat.bronze, x, y + 0.03, z);
    for (let i = 0; i < 6; i += 1) {
      const h = 0.4 + w(i + 3) * 0.2;
      s.dazu(kiste(0.07, h, 0.26), i % 2 ? f.kristall : mat.quarz, x - 0.45 + i * 0.13, y + 0.06 + h / 2, z, { rz: (w(i + 9) - 0.5) * 0.16 });
    }
    const tafel = new THREE.Group();
    tafel.add(new THREE.Mesh(kiste(0.3, 0.4, 0.035), f.kristall));
    for (let i = 0; i < 4; i += 1) {
      const zeile = new THREE.Mesh(kiste(0.2 - (i % 2) * 0.05, 0.02, 0.045), mat.schein);
      zeile.position.y = 0.12 - i * 0.08;
      tafel.add(zeile);
    }
    bewege(tafel, (zeit) => {
      tafel.position.set(x + 0.42, y + 0.42 + Math.sin(zeit * 0.9) * 0.05, z + 0.05);
      tafel.rotation.y = Math.sin(zeit * 0.4) * 0.8;
    });
  },
  // Ein Bild aus bunten Kristallsplittern, davor Farbsteine
  atelier({ s, mat, w, bewege }, f, x, y, z) {
    const steine = [f.kristall, mat.quarz, mat.petrol, mat.ocker, mat.rot];
    s.dazu(kiste(0.86, 0.72, 0.04), mat.bronze, x - 0.05, y + 0.4, z - 0.1, { rx: -0.15 });
    for (let i = 0; i < 20; i += 1) s.dazu(new THREE.CircleGeometry(0.1, 5), steine[Math.floor(w(i + 20) * 5)], x - 0.35 + (i % 5) * 0.15, y + 0.17 + Math.floor(i / 5) * 0.155, z - 0.04 - Math.floor(i / 5) * 0.022, { rx: -0.15, rz: w(i) * 6 });
    for (let i = 0; i < 4; i += 1) s.dazu(new THREE.DodecahedronGeometry(0.07, 0), steine[i + 1] ?? f.kristall, x - 0.3 + i * 0.18, y + 0.04, z + 0.16, { ry: i });
    const splitter = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), f.kristall);
    bewege(splitter, (zeit) => {
      const p = (zeit * 0.16) % 1;
      splitter.position.set(x + 0.55 - p * 0.45, y + 0.15 + Math.sin(p * Math.PI) * 0.55, z + 0.12);
      splitter.rotation.set(zeit, zeit * 0.7, 0);
    });
  },
  // Zwei Zahnräder greifen ineinander, ein Kristall treibt sie an
  technik({ s, mat, bewege }, f, x, y, z) {
    zahnrad(bewege, mat.bronze, x - 0.22, y + 0.38, z, 0.27, 10, 0.4);
    zahnrad(bewege, mat.bronzeHell, x + 0.2, y + 0.29, z, 0.16, 6, -0.667);
    s.dazu(kristallForm(0.09, 0.5), f.kristall, x + 0.48, y, z);
    s.dazu(new THREE.DodecahedronGeometry(0.13, 0), mat.basalt, x + 0.4, y + 0.05, z + 0.2, { sy: 0.7 });
  },
  // Gravierte Kristallkarten und ein Astrolabium, dessen Ringe sich drehen
  karten({ s, mat, bewege }, f, x, y, z) {
    for (let i = 0; i < 3; i += 1) {
      s.dazu(kiste(0.26, 0.4 - i * 0.05, 0.03), f.kristall, x - 0.42 + i * 0.17, y + 0.2, z - 0.12 + i * 0.1, { ry: 0.35, rx: -0.12 });
      s.dazu(new THREE.TorusGeometry(0.07, 0.008, 4, 12), mat.schein, x - 0.41 + i * 0.17, y + 0.21, z - 0.1 + i * 0.1, { ry: 0.35, rx: -0.12 });
    }
    s.dazu(rohr(0.03, 0.12, 0.18), mat.bronze, x + 0.32, y + 0.09, z);
    s.dazu(new THREE.IcosahedronGeometry(0.1, 0), f.kristall, x + 0.32, y + 0.45, z);
    const ringe = new THREE.Group();
    for (let i = 0; i < 3; i += 1) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.27 - i * 0.045, 0.014, 5, 24), i % 2 ? mat.bronze : mat.bronzeHell);
      ringe.add(ring);
    }
    ringe.position.set(x + 0.32, y + 0.45, z);
    bewege(ringe, (zeit) => ringe.children.forEach((ring, i) => ring.rotation.set(zeit * (0.2 + i * 0.13), zeit * (0.35 - i * 0.1) + i, 0)));
  },
  // Rechenrahmen mit Kristallperlen, eine Reihe wandert
  zahlen({ s, mat, bewege }, f, x, y, z) {
    for (const d of [-0.45, 0.45]) s.dazu(kiste(0.05, 0.72, 0.07), mat.bronze, x + d, y + 0.36, z);
    for (const h of [0.03, 0.7]) s.dazu(kiste(0.95, 0.05, 0.07), mat.bronze, x, y + h, z);
    for (let k = 0; k < 4; k += 1) {
      const h = y + 0.15 + k * 0.14;
      s.dazu(rohr(0.008, 0.008, 0.88, 4), mat.bronzeHell, x, h, z, { rz: Math.PI / 2 });
      const perlen = new THREE.Group();
      for (let i = 0; i < 3 + (k % 3); i += 1) {
        const perle = new THREE.Mesh(new THREE.OctahedronGeometry(0.058, 0), k % 2 ? mat.quarz : f.kristall);
        perle.position.x = i * 0.1;
        perlen.add(perle);
      }
      bewege(perlen, (zeit) => perlen.position.set(x - 0.37 + (0.5 - 0.5 * Math.cos(zeit * 0.3 + k * 1.7)) * (0.5 - (k % 3) * 0.1), h, z));
    }
  },
  // Bronzewaage, die leise pendelt, daneben Prismen
  labor({ s, mat, bewege }, f, x, y, z) {
    s.dazu(rohr(0.09, 0.14, 0.06), mat.bronze, x - 0.12, y + 0.03, z);
    s.dazu(rohr(0.02, 0.03, 0.72), mat.bronzeHell, x - 0.12, y + 0.4, z);
    const balken = new THREE.Mesh(kiste(0.72, 0.03, 0.04), mat.bronzeHell);
    const schalen = [-1, 1].map((d) => {
      const g = new THREE.Group();
      const faden = new THREE.Mesh(rohr(0.006, 0.006, 0.3, 3), mat.bronzeHell);
      faden.position.y = -0.15;
      const schale = new THREE.Mesh(rohr(0.14, 0.07, 0.05, 9), mat.bronze);
      schale.position.y = -0.31;
      const probe = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), d > 0 ? f.kristall : mat.quarz);
      probe.position.y = -0.23;
      g.add(faden, schale, probe);
      return g;
    });
    const waage = new THREE.Group();
    waage.add(balken, ...schalen);
    waage.position.set(x - 0.12, y + 0.76, z);
    bewege(waage, (zeit) => {
      balken.rotation.z = Math.sin(zeit * 0.7) * 0.13;
      schalen.forEach((g, i) => g.position.set((i ? 1 : -1) * 0.34, Math.sin(balken.rotation.z) * (i ? 0.34 : -0.34), 0));
    });
    for (let i = 0; i < 3; i += 1) s.dazu(kristallForm(0.055, 0.2 + i * 0.09), i % 2 ? mat.quarz : f.kristall, x + 0.42 + (i % 2) * 0.12, y, z - 0.14 + i * 0.13);
  },
};

/** werkzeug: { s, mat, w(i) → 0..1, bewege(objekt, (zeit) => …) }, f: Farbmaterialien, ort: Mitte der Steinbank oben */
export function stelleWerkzeugAuf(werkzeug, art, f, { x, y, z }) {
  WERKZEUG[art](werkzeug, f, x, y, z);
}
