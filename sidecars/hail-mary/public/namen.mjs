import { waehleBereich } from './bereiche.mjs';

// Jeder Helfer bekommt einen kurzen Rufnamen wie Rocky, passend zu dem, was er macht.
// Der echte Name bleibt in der Detail-Karte stehen.

const NAMEN = {
  technik: ['Skripty', 'Bugsy', 'Codey', 'Loopy', 'Hacky', 'Tippsy', 'Klammerl', 'Bitsy', 'Lua-Lutz', 'Debuggo', 'Nullo', 'Kompilo'],
  labor: ['Lupo', 'Checky', 'Testo', 'Prüfus', 'Schnüffel', 'Häkchen', 'Pingel', 'Sherlock', 'Piepsi', 'Zweifli'],
  atelier: ['Klecksi', 'Pixel', 'Pinselo', 'Kritzel', 'Bunti', 'Farbo', 'Knipsi', 'Glitzer', 'Picasso', 'Schnörkel'],
  musik: ['Brummi', 'Trällo', 'Beatsy', 'Bongo', 'Summsi', 'Dudel', 'Tröti', 'Klimper', 'Bassy', 'Pfeifo'],
  karten: ['Kompasso', 'Wegi', 'Globi', 'Stolper', 'Kolumbo', 'Inselino', 'Atlas', 'Pfadi', 'Umwegi', 'Hügel'],
  zahlen: ['Zähli', 'Rechno', 'Pi', 'Summo', 'Abakus', 'Prozento', 'Münzi', 'Nuller', 'Plusi', 'Statisto'],
  bibliothek: ['Lesi', 'Notizo', 'Schmöki', 'Zettel', 'Blätter', 'Tinti', 'Schlaubi', 'Wiki', 'Eselsohr', 'Kapitelo'],
  rest: ['Kiesel', 'Krümel', 'Murmel', 'Brocko', 'Kuller', 'Quarzi', 'Geröllo', 'Granito', 'Schotti', 'Flinti', 'Kobold', 'Knirps', 'Bröckchen', 'Lavo'],
};
const ROLLEN = { koordinator: 'Bossi', beobachter: 'Späho' };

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
    for (let i = 2; !neu; i += 1) neu = reihe.map((n) => `${n} ${i}`).find((n) => !benutzt.has(n));
    vergeben.set(id, neu);
    benutzt.add(neu);
    return neu;
  };
}
