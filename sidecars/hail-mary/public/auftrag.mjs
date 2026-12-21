/**
 * Meldet true, sobald in der Hauptsitzung ein neuer Auftrag steht. Der erste Blick auf einen Schwarm
 * merkt sich nur den Stand. Liegt der letzte Auftrag zu weit hinten im Protokoll, fehlt er in den Daten (-1).
 */
export function erstelleAuftragsWaechter() {
  let schwarmId;
  let letzter;
  return ({ schwarm, auftrag }) => {
    const schritt = auftrag?.schritt ?? -1;
    if (schwarm?.id !== schwarmId) {
      schwarmId = schwarm?.id;
      letzter = schritt;
      return false;
    }
    if (schritt <= letzter) return false;
    letzter = schritt;
    return true;
  };
}

/** Liefert nur neue Befehle an die Helfer. Was beim ersten Blick schon da steht, gilt als erledigt. */
export function erstelleBefehlsWaechter() {
  let schwarmId;
  let letzter = null;
  return ({ schwarm, befehle = [] }) => {
    const stand = befehle.length ? befehle[befehle.length - 1].seq : 0;
    const ersterBlick = letzter === null;
    // Startet beim Zuschauen ein neuer Schwarm, sind auch seine ersten Befehle neu
    if (schwarm?.id !== schwarmId || stand < letzter) letzter = schwarm?.id !== schwarmId ? 0 : stand;
    schwarmId = schwarm?.id;
    const neu = ersterBlick ? [] : befehle.filter((b) => b.seq > letzter);
    letzter = stand;
    return neu;
  };
}
