// Große Aufgabentafel: alle Sitzungen (oder Teams) auf einen Blick, wer arbeitet und woran.
// Sie liegt als normale Seite über dem Schiff, damit die Schrift bei jedem Zoom scharf bleibt.

/** Eine Karte je Gruppe, die mit den meisten Arbeitenden zuerst. */
export function ordneAufgaben(gruppen = [], helfer = []) {
  const nachId = new Map(helfer.map((h) => [h.id, h]));
  return gruppen
    .map((g) => {
      const leute = (g.helferIds || []).map((id) => nachId.get(id)).filter(Boolean);
      const zahl = (z) => leute.filter((h) => h.zustand === z).length;
      const teile = [[zahl('arbeitet'), 'aktiv'], [zahl('fertig'), 'fertig'], [zahl('wartet'), 'warten'], [zahl('gestoppt'), 'gestoppt']];
      return {
        id: g.id,
        titel: g.titel || g.id,
        aktiv: teile[0][0],
        stand: teile.filter(([n]) => n).map(([n, wort]) => `${n} ${wort}`).join(' · '),
        zeilen: leute
          .filter((h) => h.zustand === 'arbeitet')
          .map((h) => ({ id: h.id, aufgabe: h.aufgabeVoll || h.name, gerade: h.aktivitaet || 'Denkt nach' })),
      };
    })
    .filter((k) => k.stand)
    .sort((a, b) => b.aktiv - a.aktiv);
}

function teil(tag, klasse, text = '') {
  const e = document.createElement(tag);
  e.className = klasse;
  e.textContent = text;
  return e;
}

/** wurzel: das Element #aufgabentafel. beiKlick(helferId) fliegt zu einem Wesen, beiZu() läuft beim Schließen von Hand. */
export function erstelleAufgabentafel(wurzel, { beiKlick, beiZu }) {
  const liste = wurzel.querySelector('.tafel-karten');
  const standEl = wurzel.querySelector('.tafel-stand');
  let karten = [];
  let gemalt = '';
  let vonSelbst = false; // durch Hinzoomen aufgegangen, dann geht sie beim Wegzoomen wieder zu
  let warDort = false;

  const offen = () => !wurzel.classList.contains('verborgen');

  function male() {
    if (!offen()) return;
    const stand = JSON.stringify(karten);
    if (stand === gemalt) return;
    gemalt = stand;
    const aktiv = karten.reduce((s, k) => s + k.aktiv, 0);
    standEl.textContent = karten.length ? `${aktiv} arbeiten in ${karten.length} ${karten.length === 1 ? 'Bereich' : 'Bereichen'}` : 'Gerade arbeitet niemand';
    const fokus = liste.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    liste.replaceChildren(...karten.map((k) => {
      const karte = teil('li', `tafel-karte${k.aktiv ? '' : ' ruhig'}`);
      karte.append(teil('h3', '', k.titel), teil('p', 'tafel-zahl', k.stand));
      for (const z of k.zeilen) {
        const knopf = teil('button', 'tafel-zeile');
        knopf.type = 'button';
        knopf.dataset.id = z.id;
        knopf.append(teil('b', '', z.aufgabe), teil('span', '', z.gerade));
        knopf.addEventListener('click', () => {
          schliesse();
          beiKlick(z.id);
        });
        karte.append(knopf);
      }
      return karte;
    }));
    if (fokus) [...liste.querySelectorAll('button')].find((b) => b.dataset.id === fokus)?.focus({ preventScroll: true });
  }

  function oeffne() {
    wurzel.classList.remove('verborgen');
    male();
  }
  function schliesse() {
    wurzel.classList.add('verborgen');
    vonSelbst = false;
  }
  function schliesseVonHand() {
    const zurueck = vonSelbst;
    schliesse();
    if (zurueck) beiZu();
  }
  wurzel.querySelector('.tafel-zu').addEventListener('click', schliesseVonHand);

  return {
    offen,
    schliesseVonHand,
    schalte: () => (offen() ? schliesseVonHand() : oeffne()),
    setze(daten) {
      karten = daten.aktiv ? ordneAufgaben(daten.gruppen, daten.helfer) : [];
      male();
    },
    /** Jedes Bild: Ist die Kamera nah am Aufgabenraum, geht die Tafel von selbst auf. */
    pruefe(dort) {
      if (dort === warDort) return;
      warDort = dort;
      if (dort && !offen()) {
        oeffne();
        vonSelbst = true;
      } else if (!dort && vonSelbst) schliesse();
    },
  };
}
