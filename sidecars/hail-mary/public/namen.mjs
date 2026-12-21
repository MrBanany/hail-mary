import { waehleBereich } from './bereiche.mjs';

// Jeder Helfer bekommt einen Rufnamen wie aus einem alten englischen Dorf: vorn seine Arbeit, hinten
// -worth, -wick, -bury, -by oder -ington. Der echte Name bleibt in der Detail-Karte stehen.

const NAMEN = {
  technik: ['Bugsworth', 'Codington', 'Scriptbury', 'Loopwick', 'Byteworth', 'Hackaby', 'Patchwick', 'Glitchbury', 'Debugsby', 'Nullworth', 'Compilton', 'Luaby'],
  labor: ['Checkworth', 'Testington', 'Proofbury', 'Sniffwick', 'Doubtworth', 'Probeby', 'Quibblewick', 'Auditbury', 'Snoopington', 'Clueworth'],
  atelier: ['Pixelworth', 'Paintbury', 'Doodlewick', 'Sketchington', 'Splotworth', 'Brushby', 'Glitterby', 'Canvasbury', 'Inkington', 'Colourwick'],
  musik: ['Humsworth', 'Bassington', 'Drumbury', 'Fiddlewick', 'Tootsworth', 'Beatsby', 'Chimewick', 'Tunesbury', 'Whistleby', 'Bellington'],
  karten: ['Mapsworth', 'Wanderby', 'Compassbury', 'Trailwick', 'Roamington', 'Atlasby', 'Islewick', 'Globesworth', 'Pathbury', 'Hillsby'],
  zahlen: ['Countsworth', 'Sumbury', 'Tallywick', 'Digitsby', 'Plusington', 'Coinsbury', 'Ledgerwick', 'Mathsby', 'Pennywick', 'Tenworth'],
  bibliothek: ['Booksworth', 'Inkbury', 'Pagewick', 'Quillsby', 'Scrollworth', 'Notesbury', 'Readington', 'Dustwick', 'Chapterby', 'Penworth'],
  rest: ['Pebblesworth', 'Cobblewick', 'Graniteby', 'Boulderbury', 'Mossington', 'Flintworth', 'Gravelby', 'Quartzbury', 'Rubblewick', 'Stonesby', 'Crumbleby', 'Slateworth', 'Dustington', 'Marblewick'],
};
const ROLLEN = { koordinator: 'Bossworth', beobachter: 'Watchbury' };
const NACH = ['', '', ' II', ' III', ' IV', ' V']; // Namensvettern zählen wie Könige

/** Liefert rufname(helfer). Derselbe Helfer behält seinen Namen, auch wenn sich seine Aufgabe ändert. */
export function erstelleNamen() {
  const vergeben = new Map(); // id -> Rufname
  const benutzt = new Set();
  return function rufname({ id, name = '', rolle, aufgabeVoll = '' }) {
    if (vergeben.has(id)) return vergeben.get(id);
    const topf = ROLLEN[rolle] ? [ROLLEN[rolle]] : [...NAMEN[waehleBereich(name, aufgabeVoll)?.art ?? 'rest']];
    // Der Anfang hängt an der id, damit nach dem Neuladen meist wieder derselbe Name kommt
    const start = [...String(id)].reduce((h, z) => (h * 31 + z.charCodeAt(0)) >>> 0, 7) % topf.length;
    const reihe = [...topf.slice(start), ...topf.slice(0, start)];
    let neu = reihe.find((n) => !benutzt.has(n));
    for (let i = 2; !neu; i += 1) neu = reihe.map((n) => `${n}${NACH[i] ?? ` ${i}`}`).find((n) => !benutzt.has(n));
    vergeben.set(id, neu);
    benutzt.add(neu);
    return neu;
  };
}
