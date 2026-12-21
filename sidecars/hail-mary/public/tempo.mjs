/**
 * Passt den Aufwand ans Tempo an. Ist der PC ausgelastet (etwa durch ein Spiel), geht es stufenweise herunter:
 * erst weniger Auflösung (nie unter 1:1, sonst wird es unscharf), dann einfache Beleuchtung und weniger Fäden,
 * und nur auf sehr schwachen PCs auch weniger Auflösung und Bilder.
 * Der Rückgabewert der Funktion ist die neue Stufe oder null, wenn alles bleibt.
 */
export function erstelleStufen(maxAufloesung) {
  const eins = Math.min(1, maxAufloesung);
  return [
    ...(maxAufloesung > 1 ? [{ aufloesung: maxAufloesung, spar: 0 }] : []),
    { aufloesung: eins, spar: 0 },
    { aufloesung: eins, spar: 1 },
    { aufloesung: eins * 0.75, spar: 2 },
  ];
}

export function erstelleTempoRegler(stufen, start = 0) {
  let stufe = start;
  let abstaende = [];
  let gutSeit = 0;
  let schlecht = 0; // ein einzelner Ruckler zählt noch nicht
  let geduld = 8000; // Zeit bis zum nächsten Versuch nach oben, verdoppelt sich nach jedem Rückfall
  return (deltaMs) => {
    if (deltaMs > 400) return null; // Fenster ist verdeckt (dann bremst der Browser auf etwa 1 Bild pro Sekunde) oder der PC schläft
    abstaende.push(deltaMs);
    const dauer = abstaende.reduce((s, d) => s + d, 0);
    if (abstaende.length < 30 && !(abstaende.length >= 8 && dauer > 1200)) return null;
    const mitte = abstaende.sort((a, b) => a - b)[abstaende.length >> 1];
    abstaende = [];
    // In der letzten Stufe laufen höchstens 30 Bilder, dort zählt das als gut
    gutSeit = mitte < (stufen[stufe].spar === 2 ? 36 : 24) ? gutSeit + dauer : 0;
    schlecht = mitte > 38 ? schlecht + 1 : 0;
    if (schlecht > 1 && stufe < stufen.length - 1) {
      stufe += 1;
      geduld = Math.min(geduld * 2, 600000);
    } else if (gutSeit > geduld && stufe > 0) stufe -= 1;
    else return null;
    gutSeit = 0;
    schlecht = 0;
    return stufen[stufe];
  };
}
