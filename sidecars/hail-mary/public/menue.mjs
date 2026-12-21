// Das kleine Menü unten rechts: Zufall oder Ruhe, dazu ein Tipp auf ein Ereignis im All oder einen Notfall an Bord.
// Nur createElement und textContent, nie innerHTML.

const SVG_NS = 'http://www.w3.org/2000/svg';
const SCHLUESSEL = 'hail-mary-ruhe';
const SCHLUESSEL_SCHIFF = 'hail-mary-schiff-';

// Einfache Striche in einer 16er-Fläche, die Farbe kommt aus dem Text
const ZEICHEN = {
  rocky: 'M2 13.5L6 9.5C8 5.5 13.5 2 14 5.5S9 9 11 11.5M2.8 14.3L1.4 12.9',
  zu: 'M4 4l8 8M12 4l-8 8',
  ringe: 'M4 8a2 5.5 0 1 0 4 0a2 5.5 0 1 0-4 0M8 8a2 5.5 0 1 0 4 0a2 5.5 0 1 0-4 0',
  antrieb: 'M14 5.5H9L7 4v8l2-1.5h5M5 6.5L1.5 8 5 9.5M14 5.5v5',
  modell: 'M2 6h8l4 2-4 2H2zM5 6V3M5 10v3',
  menue: 'M8 2l1.4 4.6L14 8l-4.6 1.4L8 14l-1.4-4.6L2 8l4.6-1.4z',
  strom: 'M1.5 5.5q3.2-3 6.5 0t6.5 0M1.5 10.5q3.2-3 6.5 0t6.5 0',
  sturm: 'M2 6h7.5a2 2 0 1 0-2-2M2 9h10.5a2 2 0 1 1-2 2M2 12h5',
  sonnenstrom: 'M2 13.5Q3 6.5 9 5.5M9.6 4.5a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0-4.4 0',
  sternschnuppen: 'M13.5 2.5L3 13M10.5 2.5l.01 0M13.5 5.5l.01 0M6 4l.01 0',
  ente: 'M8.6 6.7C8.4 8.4 7.6 9 5.8 9 3.8 9 2.3 10.4 2.3 12c0 1.5 2 2.5 5.2 2.5s5.2-1.1 5.2-3c0-1.3-.9-2.6-2-3.8M8.5 5a2 2 0 1 0 4 0a2 2 0 1 0-4 0M12.5 4.8l2 .6-2 .6',
  leck: 'M8 2.5S4 7 4 10a4 4 0 0 0 8 0c0-3-4-7.5-4-7.5z',
  kurzschluss: 'M9 2L4.5 9H8l-1 5 4.5-7H8z',
  steinschlag: 'M2.5 11.5L4.5 5.5 9 2.5l3.5 3 1 5-4.5 3zM4.5 5.5L8 8.5l4.5-3M8 8.5v5',
  mikroben: 'M5 8a3 3 0 1 0 6 0a3 3 0 1 0-6 0M8 2v2M8 12v2M2 8h2M12 8h2M3.8 3.8l1.4 1.4M10.8 10.8l1.4 1.4M12.2 3.8l-1.4 1.4M5.2 10.8l-1.4 1.4',
  besuch: 'M4.5 7.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0M6 7.2h4v1.4H6zM3.5 14.5c0-2.2 2-3.4 4.5-3.4s4.5 1.2 4.5 3.4',
};
const IM_ALL = [['strom', 'Roter Strom'], ['sturm', 'Grüner Sturm'], ['sonnenstrom', 'Strom zur Sonne'], ['sternschnuppen', 'Sternschnuppen'], ['ente', 'Badeente']];
// Schalter, die an bleiben: [was, Name, am Anfang an]
const SCHIFF = [['ringe', 'Goldringe', true], ['antrieb', 'Antrieb', true], ['modell', 'Kleines Hauptschiff', false]];
const CREW = [['rocky', 'Rocky mit Peitsche']];
const AN_BORD = [['leck', 'Leck'], ['kurzschluss', 'Kurzschluss'], ['steinschlag', 'Steinschlag'], ['mikroben', 'Mikroben'], ['besuch', 'Besuch']];

function el(tag, klasse, text, attribute = {}) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text) e.textContent = text;
  for (const [k, v] of Object.entries(attribute)) e.setAttribute(k, v);
  return e;
}

function zeichen(art) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  const pfad = document.createElementNS(SVG_NS, 'path');
  pfad.setAttribute('d', ZEICHEN[art]);
  svg.append(pfad);
  return svg;
}

function liesWahl(schluessel, sonst) {
  try {
    const wert = window.localStorage.getItem(schluessel);
    return wert === null ? sonst : wert === '1';
  } catch {
    return sonst; // im Seitenfenster kann der Speicher gesperrt sein
  }
}

function merkeWahl(schluessel, an) {
  try {
    window.localStorage.setItem(schluessel, an ? '1' : '0');
  } catch {
    /* gesperrt: dann gilt die Wahl nur bis zum Neuladen */
  }
}

/**
 * bau: schalteSchiff(was, an), starteEreignis, starteNotfall, stoppeEreignis, stoppeNotfall, setzeZufall (siehe bau.mjs), rufeRocky, schickeRockyHeim (siehe app.mjs).
 * reduziert(): ist "Bewegung reduzieren" an? Dann laufen keine Ereignisse, und das Menü sagt es.
 * Liefert aktualisiere(ereignis, notfall), das jedes Bild gerufen wird und nur bei Änderungen etwas tut.
 */
export function erstelleMenue(eltern, bau, reduziert) {
  const wurzel = el('div', null, null, { id: 'menue' });
  const knopf = el('button', 'menue-knopf', null, { type: 'button', 'aria-label': 'Steuerung öffnen', 'aria-expanded': 'false', 'aria-controls': 'menue-tafel', title: 'Schiff und Ereignisse steuern' });
  knopf.append(zeichen('menue'), el('span', null, 'Steuerung'));
  const tafel = el('div', 'menue-tafel', null, { id: 'menue-tafel', role: 'group', 'aria-label': 'Steuerung' });

  const kopf = el('div', 'menue-kopf');
  const zu = el('button', 'menue-zu', null, { type: 'button', 'aria-label': 'Schließen' });
  zu.append(zeichen('zu'));
  kopf.append(el('b', null, 'Steuerung'), zu);
  const erklaerung = el('p', 'menue-hinweis', 'Antippen startet, nochmal antippen schaltet aus. „Zufall“ macht es ab und zu von selbst, bei „Ruhe“ bleibt es still.');

  // Zufall oder Ruhe
  const ablauf = el('div', 'menue-ablauf', null, { role: 'group', 'aria-label': 'Ablauf' });
  const modi = new Map();
  for (const [ruhe, name] of [[false, 'Zufall'], [true, 'Ruhe']]) {
    const b = el('button', null, name, { type: 'button', 'aria-pressed': 'false' });
    b.addEventListener('click', () => setzeRuhe(ruhe));
    modi.set(ruhe, b);
    ablauf.append(b);
  }
  const hinweis = el('p', 'menue-hinweis', 'Bewegung reduzieren ist an, deshalb bleibt es draußen und an Bord ruhig.');
  hinweis.hidden = true;

  // Zwei Gruppen zum Antippen
  const tasten = new Map(); // art -> Knopf
  const gruppen = el('div', 'menue-gruppen');
  for (const [id, titel, liste] of [['im-all', 'Im All', IM_ALL], ['an-bord', 'An Bord', AN_BORD], ['crew', 'Crew', CREW]]) {
    const gruppe = el('div', null, null, { role: 'group', 'aria-labelledby': `menue-${id}` });
    gruppe.append(el('p', 'menue-titel', titel, { id: `menue-${id}` }));
    for (const [art, name] of liste) {
      const b = el('button', 'menue-eintrag', null, { type: 'button', 'aria-pressed': 'false' });
      b.append(zeichen(art), el('span', null, name));
      b.addEventListener('click', () => starte(art));
      tasten.set(art, b);
      gruppe.append(b);
    }
    gruppen.append(gruppe);
  }
  // Das Schiff umbauen. Die Wahl bleibt gespeichert.
  const schiff = el('div', null, null, { role: 'group', 'aria-labelledby': 'menue-schiff' });
  schiff.append(el('p', 'menue-titel', 'Schiff', { id: 'menue-schiff' }));
  for (const [was, name, anfang] of SCHIFF) {
    const b = el('button', 'menue-eintrag', null, { type: 'button' });
    b.append(zeichen(was), el('span', null, name));
    let an = liesWahl(SCHLUESSEL_SCHIFF + was, anfang);
    const zeige = () => {
      b.classList.toggle('aktiv', an);
      b.setAttribute('aria-pressed', String(an));
      bau.schalteSchiff(was, an);
    };
    b.addEventListener('click', () => {
      an = !an;
      merkeWahl(SCHLUESSEL_SCHIFF + was, an);
      zeige();
    });
    zeige();
    schiff.append(b);
  }
  tafel.append(kopf, schiff, erklaerung, ablauf, hinweis, gruppen);
  wurzel.append(knopf, tafel);
  eltern.append(wurzel);

  const markiere = (b, an) => {
    b.classList.toggle('aktiv', an);
    b.setAttribute('aria-pressed', String(an));
  };
  function setzeRuhe(ruhe) {
    for (const [r, b] of modi) markiere(b, r === ruhe);
    bau.setzeZufall(!ruhe);
    merkeWahl(SCHLUESSEL, ruhe);
  }
  function starte(art) {
    // Nochmal antippen schaltet es wieder aus
    const an = gezeigt.split(',').includes(art);
    if (art === 'rocky') bau[an ? 'schickeRockyHeim' : 'rufeRocky']();
    else if (IM_ALL.some(([a]) => a === art)) bau[an ? 'stoppeEreignis' : 'starteEreignis'](art);
    else bau[an ? 'stoppeNotfall' : 'starteNotfall'](art);
  }
  // Wer sich die Ruhe gemerkt hat, startet ruhig. Zufall ist ohnehin der Anfang.
  const ruheAnfang = liesWahl(SCHLUESSEL, false);
  for (const [r, b] of modi) markiere(b, r === ruheAnfang);
  if (ruheAnfang) bau.setzeZufall(false);

  function oeffne(auf) {
    wurzel.classList.toggle('offen', auf);
    knopf.setAttribute('aria-expanded', String(auf));
  }
  // Die offene Tafel liegt über dem Knopf in der Ecke, deshalb wandert der Fokus mit
  const schliesse = () => {
    oeffne(false);
    knopf.focus();
  };
  knopf.addEventListener('click', () => {
    oeffne(true);
    zu.focus();
  });
  zu.addEventListener('click', schliesse);
  document.addEventListener('pointerdown', (ev) => {
    if (!wurzel.contains(ev.target)) oeffne(false);
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || !wurzel.classList.contains('offen')) return;
    schliesse();
  });

  let still = null;
  let gezeigt = '';
  function aktualisiere(ereignis, notfall, rockyGerufen = false) {
    const stumm = reduziert();
    if (stumm !== still) {
      still = stumm;
      hinweis.hidden = !stumm;
      ablauf.hidden = gruppen.hidden = erklaerung.hidden = stumm;
    }
    // Gewählt ist, was als Nächstes kommt, sonst was läuft (und nicht schon ausklingt)
    const jetzt = [ereignis, notfall].map((e) => e.wunsch ?? (e.endet ? null : e.art)).concat(rockyGerufen ? 'rocky' : null);
    if (jetzt.join() === gezeigt) return;
    gezeigt = jetzt.join();
    for (const [art, b] of tasten) markiere(b, jetzt.includes(art));
  }
  return { aktualisiere };
}
