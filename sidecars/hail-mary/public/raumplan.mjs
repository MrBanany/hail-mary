// Raumplan: Wie viele Räume braucht der Schwarm und wo liegen sie? Reine Rechnung ohne 3D.
// Etage 0 und höher liegen im oberen Flügel, Etage -1 und tiefer im unteren. Links und rechts laufen Räume in die Arme aus.

import { waehleBereich } from './bereiche.mjs';

export const PRO_RAUM = 3;
const DECK = 6.1; // Abstand der Etagen
const SCHRITT = 8.4; // Abstand der Räume auf einer Etage
const LUFT = 2.1;
const GROESSE = { 1: 5.2, 2: 5.8, 3: 6.3 }; // Breite der Höhle je nach Zahl der Bewohner
const ERSTE_ETAGE = 7.4; // Abstand der beiden innersten Etagen zur Schiffsmitte. Dazwischen liegt der offene Spalt mit dem Hauptschiff
const BODEN = -1.43; // Boden unter der Mitte eines Raums

// Jede Etage hat eigene Farben und eigene Einrichtung
const THEMEN = {
  kommando: { name: 'Kommandodeck', akzent: 0xe9bd84, fels: 0x4a2e1c, glanz: 0xb87a42, licht: 0xffd7a0 },
  kristall: { name: 'Kristalldeck', akzent: 0x74cbc2, fels: 0x46301f, glanz: 0xb07a48, licht: 0xc9f0e8 },
  garten: { name: 'Gartendeck', akzent: 0xa3c884, fels: 0x3c3020, glanz: 0x9a8048, licht: 0xf4e6ae },
  sterne: { name: 'Sternendeck', akzent: 0xafa2e6, fels: 0x2e2a46, glanz: 0x7d72b2, licht: 0xd9d0ff },
  schmiede: { name: 'Schmiede', akzent: 0xf0925a, fels: 0x4a2918, glanz: 0xb8643a, licht: 0xffbb88 },
};

function themaFuer(reihe) {
  if (!reihe) return THEMEN.kommando;
  const erste = Math.abs(reihe) % 2 === 1;
  if (reihe > 0) return erste ? THEMEN.kristall : THEMEN.sterne;
  return erste ? THEMEN.garten : THEMEN.schmiede;
}

/** Freie Plätze im Kern, die nächsten zuerst. Weite nach oben und unten zählt mehr, damit das Schiff länglich bleibt. */
function kernPlaetze(anzahl, besetzt) {
  const liste = [];
  const weit = Math.ceil(anzahl / 2) + 3;
  for (let reihe = -weit; reihe <= weit; reihe += 1) {
    for (let k = -weit; k <= weit; k += 1) {
      const x = (k + (reihe % 2 ? 0.5 : 0)) * SCHRITT;
      if (!besetzt.has(`${x}|${reihe}`)) liste.push({ x, reihe, kosten: Math.abs(x) + (reihe < 0 ? -reihe - 1 : reihe) ** 2.2 * 12 });
    }
  }
  return liste.sort((a, b) => a.kosten - b.kosten || b.reihe - a.reihe || a.x - b.x).slice(0, anzahl);
}

/**
 * gruppen: [{ id, titel, ziel, helferIds, aufgaben: { helferId: Text } }]
 * Liefert { raeume, verbindungen, zuordnung }, zuordnung: helferId -> raumId.
 */
export function planeRaeume(gruppen = []) {
  // Große Gruppen auf mehrere Räume verteilen, höchstens drei Wesen pro Raum
  const zuordnung = new Map();
  const teile = [];
  for (const g of gruppen) {
    const ids = g.helferIds || [];
    const n = Math.max(1, Math.ceil(ids.length / PRO_RAUM));
    for (let i = 0; i < n; i += 1) {
      const mitglieder = ids.slice(Math.round((i * ids.length) / n), Math.round(((i + 1) * ids.length) / n));
      const id = i ? `${g.id}#${i + 1}` : g.id;
      for (const h of mitglieder) zuordnung.set(h, id);
      teile.push({ id, titel: (g.titel || g.id) + (n > 1 ? ` ${i + 1}` : ''), ziel: g.ziel || '', anzahl: mitglieder.length, bereich: waehleBereich(g.titel || '', mitglieder.map((h) => g.aufgaben?.[h] || '').join(' ')) });
    }
  }
  const gesamt = gruppen.reduce((s, g) => s + (g.helferIds?.length || 0), 0);

  const raum = (id, titel, ziel, typ, x, reihe, thema = themaFuer(reihe), breite = 6.3, hoehe = 3.7) => {
    const floorY = (reihe < 0 ? (reihe + 1) * DECK - ERSTE_ETAGE : reihe * DECK + ERSTE_ETAGE) + BODEN;
    return { id, titel, ziel, typ, thema, reihe, cx: x, cy: floorY + hoehe * 0.5 - 0.42, breite, hoehe, floorY };
  };

  // Ab 12 Helfern arbeiten kleine Teams auch in den Armen
  const armTeile = [];
  const armZahl = gesamt >= 24 ? 4 : gesamt >= 12 ? 2 : 0;
  for (let i = teile.length - 1; i > 0 && armTeile.length < armZahl; i -= 1) {
    if (teile[i].anzahl <= 2) armTeile.push(...teile.splice(i, 1));
  }

  const raeume = [
    raum('koordinator', 'Kommandoraum', 'Koordination & Übersicht', 'koordinator', 0, 0),
    raum('schlafhoehle', 'Schlafraum', 'Nester für Wartende', 'schlafhoehle', -SCHRITT / 2, -1),
    raum('pinnwand', 'Aufgabentafel', 'Woran gearbeitet wird', 'pinnwand', SCHRITT / 2, -1),
  ];
  // Weitere Schlafräume abwechselnd links und rechts davon
  [16, 30, 60, 90, 120, 150].forEach((ab, i) => {
    if (gesamt >= ab) raeume.push(raum(`schlafhoehle#${i + 2}`, `Schlafraum ${i + 2}`, '', 'schlafhoehle', (i % 2 ? 1 : -1) * SCHRITT * (1.5 + (i >> 1)), -1));
  });

  const besetzt = new Set(raeume.map((r) => `${r.cx}|${r.reihe}`));
  kernPlaetze(teile.length, besetzt).forEach((p, i) => {
    const t = teile[i];
    raeume.push({ ...raum(t.id, t.titel, t.ziel, 'gruppe', p.x, p.reihe, themaFuer(p.reihe), GROESSE[t.anzahl] ?? 5.8), bereich: t.bereich });
  });

  // Die Arme: erst Arbeitsräume, ganz außen links der Ausguck und rechts der Garten
  const mitteHalb = Math.max(...raeume.filter((r) => r.reihe === 0).map((r) => Math.abs(r.cx) + r.breite / 2));
  [-1, 1].forEach((seite, s) => {
    let rand = mitteHalb;
    const setze = (id, titel, ziel, typ, thema, breite, hoehe, bereich) => {
      raeume.push({ ...raum(id, titel, ziel, typ, seite * (rand + LUFT + breite / 2), 0, thema, breite, hoehe), arm: true, bereich });
      rand += LUFT + breite;
    };
    armTeile.forEach((t, i) => {
      if (i % 2 === s) setze(t.id, t.titel, t.ziel, 'gruppe', THEMEN.kommando, 4.8, 3.2, t.bereich);
    });
    if (s) setze('garten', 'Garten', 'Pause für fertige Helfer', 'garten', THEMEN.garten, 4.1, 2.8);
    else setze('ausguck', 'Ausguck', 'Wache über den Schwarm', 'ausguck', THEMEN.sterne, 4.1, 2.8);
  });

  // Zwischen den beiden Flügeln führen nur zwei Lichtlifte durch den offenen Spalt (offen: ohne Fels ringsum).
  // Durchgänge zwischen Nachbarn und ein Lichtlift von jedem Raum zur nächsten Etage Richtung Mitte
  const verbindungen = [];
  for (const reihe of new Set(raeume.map((r) => r.reihe))) {
    const etage = raeume.filter((r) => r.reihe === reihe).sort((a, b) => a.cx - b.cx);
    for (let i = 1; i < etage.length; i += 1) {
      const [a, b] = [etage[i - 1], etage[i]];
      const ende = a.cx + a.breite / 2;
      const anfang = b.cx - b.breite / 2;
      if (reihe && anfang - ende > 4) continue; // dazwischen liegt fester Stein
      verbindungen.push({ von: a.id, nach: b.id, typ: 'gang', ax: ende - 0.55, ay: a.floorY, bx: anfang + 0.55, by: b.floorY, thema: a.arm ? b.thema : a.thema });
    }
  }
  for (const r of raeume) {
    if (!r.reihe || (r.reihe === -1 && !['schlafhoehle', 'pinnwand'].includes(r.id))) continue;
    const innen = raeume.filter((q) => q.reihe === r.reihe - Math.sign(r.reihe) && !q.arm);
    const ziel = innen.reduce((a, b) => (Math.abs(b.cx - r.cx) < Math.abs(a.cx - r.cx) ? b : a));
    const x = (r.cx + ziel.cx) / 2;
    verbindungen.push({ von: r.id, nach: ziel.id, typ: 'schacht', offen: r.reihe === -1, ax: x, ay: r.floorY, bx: x, by: ziel.floorY, thema: r.thema });
  }
  return { raeume, verbindungen, zuordnung };
}
