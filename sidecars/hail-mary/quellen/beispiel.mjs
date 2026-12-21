/**
 * Beispiel-Datenquelle auf Basis von testdaten/ (strikt nur lesen).
 * Spielt einen lebendigen, zyklischen Ablauf inkl. Pinnwand-Nachrichten durch,
 * damit das Schiff ohne Antigravity erlebbar und prüfbar ist.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  baueZustandAusDateien,
  erstelleLeerZustand,
  parseBoardJsonl,
} from './antigravity.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const STANDARD_TESTDATEN = resolve(__dirname, '..', '..', '..', 'testdaten');

const PHASEN_DAUER_MS = 6500;
const ANZAHL_PHASEN = 6;
const SCHRITTE = ['Sucht im Netz: beliebte Spiele', 'Liest eine Webseite', 'Bearbeitet Notiz.md', 'Liest INDEX.md', 'Prüft zwei Quellen', 'Schreibt Übersicht.md'];

function leseJsonSicher(pfad) {
  try {
    return JSON.parse(readFileSync(pfad, 'utf-8'));
  } catch {
    return null;
  }
}

function leseTextSicher(pfad) {
  try {
    return readFileSync(pfad, 'utf-8');
  } catch {
    return '';
  }
}

function klone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

/** Füllt den Beispiel-Schwarm mit erfundenen Helfern auf, um große Schiffe zu prüfen. */
function fuelleAuf(membersData, plan, anzahl) {
  const themen = ['Bilder', 'Karten', 'Texte', 'Musik', 'Regeln', 'Technik', 'Zahlen'];
  for (let i = Object.keys(membersData.members).length; i < anzahl; i += 1) {
    const thema = themen[i % themen.length];
    const id = `${thema.toLowerCase()}-${i}`;
    membersData.members[id] = { role: 'worker', phase: 'RUNNING', wake_mode: i % 5 ? 'working' : 'mentions', killed: false };
    plan.tasks[id] = `${thema} sammeln und ordnen`;
    const team = plan.threads.find((t) => t.id === `t-${thema}`);
    if (team) team.tasks.push(id);
    else plan.threads.push({ id: `t-${thema}`, title: `${thema} für das Spiel`, goal: '', tasks: [id] });
  }
}

function wendePhaseAn(basisMembers, basisBoard, phaseIndex) {
  const membersData = klone(basisMembers);
  const board = klone(basisBoard);
  const m = membersData.members || {};

  // Phase 0: Original-Zustand aus testdaten/ (klang fertig mit #8, 5 Helfer arbeiten, coordinator & monitor warten)
  if (phaseIndex >= 1) {
    if (m.neulinge) m.neulinge.wake_mode = 'mentions';
    board.push({
      seq: 9,
      agent: 'neulinge',
      text: '@pruefer [done] Neulinge ist fertig. Bitte prüfen.',
      time: '2026-01-01 13:57:10',
    });
  }

  if (phaseIndex >= 2) {
    if (m.start) m.start.wake_mode = 'mentions';
    if (m.coordinator) m.coordinator.wake_mode = 'working';
    board.push({
      seq: 10,
      agent: 'start',
      text: '@pruefer [done] Start ist fertig. Bitte prüfen.',
      time: '2026-01-01 13:58:05',
    });
  }

  if (phaseIndex >= 3) {
    if (m.neuheiten) m.neuheiten.wake_mode = 'mentions';
    if (m.coordinator) m.coordinator.wake_mode = 'mentions';
    board.push({
      seq: 11,
      agent: 'neuheiten',
      text: '@pruefer [done] Neuheiten ist fertig. Bitte prüfen.',
      time: '2026-01-01 13:59:12',
    });
  }

  if (phaseIndex >= 4) {
    if (m['klein-aber-stark']) m['klein-aber-stark'].wake_mode = 'mentions';
    if (m.pruefer) m.pruefer.wake_mode = 'working';
    board.push({
      seq: 12,
      agent: 'klein-aber-stark',
      text: '@pruefer [done] Klein-aber-stark ist fertig. Bitte prüfen.',
      time: '2026-01-01 14:00:18',
    });
  }

  if (phaseIndex >= 5) {
    if (m.pruefer) m.pruefer.wake_mode = 'mentions';
    if (m.coordinator) m.coordinator.wake_mode = 'working';
    board.push({
      seq: 13,
      agent: 'pruefer',
      text: '@coordinator [done] Alle 5 Notizen geprüft und Übersicht erstellt.',
      time: '2026-01-01 14:01:40',
    });
  }

  // Zwischendurch schickt die Hauptsitzung Befehle hinüber, damit Kapseln fliegen
  const befehle = [
    [1, '@klein-aber-stark Such bitte noch zwei Beispiele'],
    [3, '@pruefer Schau dir zuerst die Musik an'],
    [3, '@start Fass alles kurz zusammen'],
    [5, '@neulinge Danke, das reicht so'],
  ];
  befehle.forEach(([ab, text], i) => {
    if (phaseIndex >= ab) board.push({ seq: 101 + i, agent: 'coordinator', kind: 'brief', text, time: '2026-01-01 14:02:00' });
  });

  return { membersData, board };
}

export function erstelleQuelle(optionen = {}) {
  const testdatenDir = resolve(optionen.testdatenDir || STANDARD_TESTDATEN);
  const phasenDauerMs = Number(optionen.phasenDauerMs) > 0 ? Number(optionen.phasenDauerMs) : PHASEN_DAUER_MS;
  const startZeit = Number.isFinite(optionen.startZeit) ? optionen.startZeit : Date.now();
  const festePhase = Number.isInteger(optionen.phaseIndex) ? optionen.phaseIndex : null;

  const basisMembers = leseJsonSicher(join(testdatenDir, 'members.json'));
  const basisPlan = leseJsonSicher(join(testdatenDir, 'plan.json'));
  const basisSwarm = leseJsonSicher(join(testdatenDir, 'swarm.json'));
  const basisBoard = parseBoardJsonl(leseTextSicher(join(testdatenDir, 'board.jsonl')));

  return {
    name: 'beispiel',
    leseZustand({ leer = false, phase = null, jetzt = Date.now() } = {}) {
      if (leer || !basisMembers) {
        return erstelleLeerZustand('beispiel', jetzt);
      }

      let phaseIndex;
      if (phase !== null && phase !== '' && Number.isInteger(Number(phase))) {
        phaseIndex = ((Number(phase) % ANZAHL_PHASEN) + ANZAHL_PHASEN) % ANZAHL_PHASEN;
      } else if (festePhase !== null) {
        phaseIndex = ((festePhase % ANZAHL_PHASEN) + ANZAHL_PHASEN) % ANZAHL_PHASEN;
      } else {
        const vergangen = Math.max(0, jetzt - startZeit);
        phaseIndex = Math.floor(vergangen / phasenDauerMs) % ANZAHL_PHASEN;
      }

      const { membersData, board } = wendePhaseAn(basisMembers, basisBoard, phaseIndex);

      // agenten: [8, 14, 24] lässt das Schiff mit jeder Phase wachsen
      const planData = klone(basisPlan);
      if (optionen.agenten?.length) fuelleAuf(membersData, planData, optionen.agenten[phaseIndex % optionen.agenten.length]);

      const zustand = baueZustandAusDateien({
        swarmId: basisSwarm?.swarm_id || 'beispiel-schwarm',
        membersData,
        planData,
        boardEntries: board,
        // Jede Runde ein neuer Auftrag, damit die Botenkapsel zu sehen ist
        auftrag: {
          schritt: Math.floor(Math.max(0, jetzt - startZeit) / (phasenDauerMs * 3)),
          textKurz: 'Recherchiert bitte noch mehr Spielideen',
        },
        quelleName: 'beispiel',
        jetzt,
      });
      const subagenten = [
        ['Bilder-Sammler', 'Sucht Bilder für die Galerie'],
        ['Quellen-Prüfer', 'Liest Webseiten nach'],
        ['Notizen-Schreiber', 'Schreibt Schwarm-Klang.md'],
      ].map(([name, aktivitaet], i) => ({ id: `sub-${i}`, name, aktivitaet, zustand: phaseIndex > i + 2 ? 'fertig' : 'arbeitet' }));
      // Jeder macht alle paar Sekunden den nächsten Schritt
      const helfer = zustand.helfer.map((h, i) => (h.zustand === 'arbeitet' ? { ...h, aktivitaet: SCHRITTE[(i + Math.floor(jetzt / 7000 + i * 0.37)) % SCHRITTE.length] } : h));
      // Zwei andere Sitzungen fliegen nebenher und schicken sich ab und zu etwas
      const nachbarn = [
        ['Webseite bauen', 'Bearbeitet index.html'],
        ['Notizen aufräumen', 'Liest Übersicht.md'],
      ].slice(0, phaseIndex).map(([name, aktivitaet], i) => ({ id: `nachbar-${i}`, name, aktivitaet, zustand: 'arbeitet', funk: i ? '' : `n${phaseIndex}` }));
      return { ...zustand, helfer, subagenten: phaseIndex > 0 ? subagenten : [], nachbarn, funk: `f${phaseIndex}` };
    },
    stoppe() {},
  };
}
