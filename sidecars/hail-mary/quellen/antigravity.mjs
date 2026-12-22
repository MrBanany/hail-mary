/**
 * Datenquelle für echte Antigravity-Swarms (strikt nur lesen).
 *
 * Liest:
 *   <appData>/brain/<conv>/.system_generated/swarm/members.json
 *   <appData>/brain/<conv>/.system_generated/swarm/board.jsonl
 *   <appData>/brain/<conv>/.system_generated/swarm/plan.json (optional)
 *   <appData>/brain/<memberConv>/.system_generated/logs/transcript.jsonl (optional)
 *
 * Zustands-Zuordnung.
 * Schreibt niemals Dateien und steuert niemals Helfer.
 */
import {
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  realpathSync,
  statSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, isAbsolute, join, relative } from 'node:path';

export const LEER_TEXT = 'Tippe /swarm, dann geht es los.';
export const MAX_HELFER = 160;

const ID_RE = /^[0-9a-f-]{8,}$/i;
const LANGE_ID_RE = /^v\d(\/[\w.@-]{1,255}){3,4}$/;
const ROLE_WORKER_RE = /^(?:narrator|monitor)(?:-\d+)?$/i;
const DONE_RE = /\[done\]/i;
const TRANSCRIPT_TAIL_BYTES = 64 * 1024;

const ZUSTAND_PRIO = {
  arbeitet: 1,
  fertig: 2,
  wartet: 3,
  gestoppt: 4,
};

const ARBEITS_ARTEN = ['haemmern', 'tippen', 'tragen'];

// ---------------------------------------------------------------------------
// Reine Hilfsfunktionen (Text, Zustands-Zuordnung, Daten-Konvertierung)
// ---------------------------------------------------------------------------

export function normalisiereText(text, maxLen = 0) {
  const sauber = String(text ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\s+/g, ' ')
    .trim();
  if (!maxLen || sauber.length <= maxLen) return sauber;
  return `${sauber.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

export function kuerzeAufgabe(text, maxLen = 42) {
  const sauber = normalisiereText(text);
  if (!sauber) return '';
  const ohnePrefix = sauber.replace(/^Aufgabe:\s*/i, '');
  return normalisiereText(ohnePrefix, maxLen);
}

export function hashName(name) {
  let h = 2166136261;
  const s = String(name ?? '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function waehleArbeitsArt(name, aktivitaet = '') {
  const a = String(aktivitaet || '').toLowerCase();
  if (/edit|write|read|search|test|code|datei|prüf|pruef|schreib/.test(a)) return 'tippen';
  if (/run|build|command|install|bau|zimmer|hämmer|haemmer/.test(a)) return 'haemmern';
  if (/post|board|trag|sammel|hol|upload/.test(a)) return 'tragen';
  return ARBEITS_ARTEN[hashName(name) % ARBEITS_ARTEN.length];
}

export function bestimmeRolle(name, mitglied) {
  const raw = typeof mitglied?.role === 'string' ? mitglied.role.toLowerCase() : '';
  if (raw === 'coordinator' || String(name).toLowerCase() === 'coordinator') return 'koordinator';
  if (raw && raw !== 'worker') return 'beobachter';
  if (ROLE_WORKER_RE.test(String(name ?? ''))) return 'beobachter';
  return 'helfer';
}

/**
 * Bestimmt den Zustand eines Helfers:
 *   - normalizeMembers: killed = !!m.killed || m.desired_state === 'KILLED' || phase === 'KILLED'
 *   - statusOf: killed -> gestoppt; sonst Transcript idle -> wartet/arbeitet;
 *     ohne Transcript Fallback auf wake_mode ('mentions' | 'anything' -> wartet, sonst arbeitet).
 *   - Ergänzung für Hail Mary: explizite End-Phase ('DONE'/'COMPLETED'/'FINISHED') oder
 *     wartend nach eigenem [done]-Post -> 'fertig'.
 *
 * @returns {'arbeitet' | 'wartet' | 'fertig' | 'gestoppt'}
 */
export function bestimmeZustand(mitglied, { transcript = null, letzteNachricht = null } = {}) {
  if (!mitglied || typeof mitglied !== 'object') return 'gestoppt';

  const phase = typeof mitglied.phase === 'string' && mitglied.phase.trim()
    ? mitglied.phase.trim().toUpperCase()
    : 'RUNNING';
  const desired = typeof mitglied.desired_state === 'string'
    ? mitglied.desired_state.trim().toUpperCase()
    : '';

  if (
    Boolean(mitglied.killed)
    || desired === 'KILLED'
    || phase === 'KILLED'
    || phase === 'STOPPED'
    || phase === 'FAILED'
    || phase === 'ERROR'
  ) {
    return 'gestoppt';
  }

  if (phase === 'DONE' || phase === 'COMPLETED' || phase === 'FINISHED') {
    return 'fertig';
  }

  let istWartend;
  if (transcript && typeof transcript.idle === 'boolean') {
    istWartend = transcript.idle;
  } else {
    const wake = typeof mitglied.wake_mode === 'string' ? mitglied.wake_mode.trim().toLowerCase() : '';
    istWartend = wake === 'mentions' || wake === 'anything';
  }

  if (!istWartend) {
    return 'arbeitet';
  }

  const letzteText = typeof letzteNachricht?.text === 'string' ? letzteNachricht.text : '';
  if (letzteText && DONE_RE.test(letzteText)) {
    return 'fertig';
  }

  return 'wartet';
}

export function erstelleLeerZustand(quelleName = 'antigravity', jetzt = Date.now()) {
  return {
    quelle: quelleName,
    aktiv: false,
    leerText: LEER_TEXT,
    zeitstempel: jetzt,
    schwarm: null,
    gruppen: [],
    helfer: [],
    nachrichten: [],
    ereignis: null,
  };
}

export function parseBoardJsonl(text) {
  const out = [];
  for (const line of String(text ?? '').split('\n')) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line);
      if (entry && typeof entry === 'object') out.push(entry);
    } catch {
      // Unvollständige letzte Zeile überspringen
    }
  }
  return out;
}

function extrahiereAufgabeAusBrief(briefText) {
  const zeilen = String(briefText ?? '').split(/\r?\n/).map((z) => z.trim()).filter(Boolean);
  for (const zeile of zeilen) {
    if (/^Aufgabe:/i.test(zeile)) {
      return normalisiereText(zeile.replace(/^Aufgabe:\s*/i, ''), 220);
    }
  }
  if (!zeilen.length) return '';
  return normalisiereText(zeilen[0].replace(/^@\S+\s*/, ''), 220);
}

function erwaehntHelfer(text, name) {
  if (!text || !name) return false;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(^|[^A-Za-z0-9_-])@${escaped}(?![A-Za-z0-9_-])`, 'i');
  return re.test(text);
}

function zuNachricht(m, fallbackSeq) {
  return {
    seq: Number.isFinite(Number(m.seq)) ? Number(m.seq) : fallbackSeq,
    absender: normalisiereText(m.agent || '', 64),
    text: String(m.text ?? ''),
    zeit: normalisiereText(m.time || '', 40),
  };
}

export function baueZustandAusDateien({
  swarmId = '',
  membersData = null,
  planData = null,
  boardEntries = [],
  transcripts = new Map(),
  auftrag = null,
  quelleName = 'antigravity',
  jetzt = Date.now(),
} = {}) {
  const rawMembers = membersData && typeof membersData === 'object' && membersData.members && typeof membersData.members === 'object'
    ? membersData.members
    : null;

  if (!rawMembers || Object.keys(rawMembers).length === 0) {
    return erstelleLeerZustand(quelleName, jetzt);
  }

  const meldungen = Array.isArray(boardEntries) ? boardEntries.filter((m) => m && typeof m === 'object') : [];
  const nachrichtenAlle = meldungen.map((m, idx) => zuNachricht(m, idx + 1));

  // Neueste Nicht-Brief-Nachricht pro Helfer (für [done]-Erkennung)
  const letzteEigeneNachricht = new Map();
  const briefProHelfer = new Map();
  const geschafft = new Map(); // Helfer -> Texte seiner [done]-Meldungen
  for (const m of meldungen) {
    const seq = Number.isFinite(Number(m.seq)) ? Number(m.seq) : 0;
    const text = String(m.text ?? '');
    const agent = String(m.agent ?? '');
    if (m.kind === 'brief') {
      const zielMatch = /^@([A-Za-z0-9_-]+)/.exec(text.trim());
      if (zielMatch && !briefProHelfer.has(zielMatch[1])) {
        briefProHelfer.set(zielMatch[1], text);
      }
    } else if (agent) {
      letzteEigeneNachricht.set(agent, { seq, agent, text, time: String(m.time ?? '') });
      if (DONE_RE.test(text)) {
        const kurz = normalisiereText(text.replace(/^(\s*@[\w-]+)+/, '').replace(DONE_RE, ''), 90);
        geschafft.set(agent, [...(geschafft.get(agent) || []), kurz || 'Aufgabe erledigt']);
      }
    }
  }

  // Gruppen aus plan.json (threads)
  const gruppen = [];
  const helferZuGruppe = new Map();
  const planThreads = Array.isArray(planData?.threads) ? planData.threads : [];
  for (let i = 0; i < planThreads.length; i++) {
    const t = planThreads[i];
    if (!t || typeof t !== 'object') continue;
    const id = normalisiereText(t.id || `gruppe-${i + 1}`, 64);
    const titel = normalisiereText(t.title || id, 64);
    const ziel = normalisiereText(t.goal || '', 180);
    const helferIds = Array.isArray(t.tasks)
      ? t.tasks.filter((x) => typeof x === 'string' && Object.hasOwn(rawMembers, x))
      : [];
    gruppen.push({ id, titel, ziel, helferIds });
    for (const hid of helferIds) {
      if (!helferZuGruppe.has(hid)) helferZuGruppe.set(hid, id);
    }
  }

  const planTasks = planData?.tasks && typeof planData.tasks === 'object' ? planData.tasks : {};

  // Helfer-Liste aufbauen
  const alleHelfer = [];
  const ohneGruppe = [];

  for (const [name, m] of Object.entries(rawMembers)) {
    if (!m || typeof m !== 'object') continue;
    const rolle = bestimmeRolle(name, m);
    const transcript = transcripts instanceof Map ? transcripts.get(name) || null : null;
    const letzteNachricht = letzteEigeneNachricht.get(name) || null;
    const zustand = bestimmeZustand(m, { transcript, letzteNachricht });
    const aktivitaet = normalisiereText(transcript?.activity || '', 80);

    let aufgabeVoll = '';
    if (typeof planTasks[name] === 'string' && planTasks[name].trim()) {
      aufgabeVoll = normalisiereText(planTasks[name], 220);
    } else if (briefProHelfer.has(name)) {
      aufgabeVoll = extrahiereAufgabeAusBrief(briefProHelfer.get(name));
    } else if (rolle === 'koordinator') {
      aufgabeVoll = normalisiereText(planData?.goal?.line || 'Koordiniert den Schwarm', 220);
    } else if (rolle === 'beobachter') {
      aufgabeVoll = 'Überwacht den Schwarm';
    }

    const gruppeId = rolle === 'koordinator' ? null : (helferZuGruppe.get(name) || null);
    if (rolle !== 'koordinator' && !gruppeId) {
      ohneGruppe.push(name);
    }

    const relevanteNachrichten = [];
    for (let i = nachrichtenAlle.length - 1; i >= 0 && relevanteNachrichten.length < 5; i--) {
      const n = nachrichtenAlle[i];
      if (n.absender === name || erwaehntHelfer(n.text, name)) {
        relevanteNachrichten.push(n);
      }
    }

    alleHelfer.push({
      id: name,
      name: normalisiereText(name, 40),
      rolle,
      gruppeId,
      aufgabeKurz: kuerzeAufgabe(aktivitaet || aufgabeVoll, 42),
      aufgabeVoll,
      aktivitaet,
      modell: normalisiereText(m.model || m.applied_model || m.desired_model || '', 64),
      zustand,
      arbeitsArt: waehleArbeitsArt(name, aktivitaet || aufgabeVoll),
      letzteNachrichten: relevanteNachrichten,
      geschafft: geschafft.get(name) || [],
    });
  }

  // Fallback-Gruppe, wenn Helfer keiner Gruppe zugeordnet sind
  if (ohneGruppe.length > 0) {
    const fallbackId = gruppen.length === 0 ? 'allgemein' : 'weitere';
    const fallbackTitel = gruppen.length === 0 ? 'Arbeitskammer' : 'Weitere Aufgaben';
    gruppen.push({
      id: fallbackId,
      titel: fallbackTitel,
      ziel: '',
      helferIds: ohneGruppe,
    });
    for (const h of alleHelfer) {
      if (h.rolle !== 'koordinator' && !h.gruppeId) {
        h.gruppeId = fallbackId;
      }
    }
  }

  // Sortieren & auf MAX_HELFER begrenzen
  alleHelfer.sort((a, b) => {
    const ka = a.rolle === 'koordinator' ? 0 : 1;
    const kb = b.rolle === 'koordinator' ? 0 : 1;
    if (ka !== kb) return ka - kb;
    const pa = ZUSTAND_PRIO[a.zustand] ?? 9;
    const pb = ZUSTAND_PRIO[b.zustand] ?? 9;
    if (pa !== pb) return pa - pb;
    return a.name.localeCompare(b.name);
  });

  const helfer = alleHelfer.slice(0, MAX_HELFER);
  const helferSet = new Set(helfer.map((h) => h.id));
  for (const g of gruppen) {
    g.helferIds = g.helferIds.filter((id) => helferSet.has(id));
  }

  // Letztes Pinnwand-Ereignis (nur echte Posts, keine Briefs)
  let ereignis = null;
  for (let i = meldungen.length - 1; i >= 0; i--) {
    const m = meldungen[i];
    if (m.kind === 'brief') continue;
    const absender = normalisiereText(m.agent || '', 64);
    if (!absender || !helferSet.has(absender)) continue;
    const seq = Number.isFinite(Number(m.seq)) ? Number(m.seq) : i + 1;
    ereignis = {
      seq,
      typ: 'pinnwand',
      helferId: absender,
      textKurz: normalisiereText(String(m.text ?? '').replace(/^@\S+\s*/, ''), 72),
    };
    break;
  }

  // Befehle der Hauptsitzung (sie ist der Koordinator) an einzelne Helfer oder an alle
  const chefs = new Set(helfer.filter((h) => h.rolle === 'koordinator').map((h) => h.id));
  const befehle = meldungen
    .filter((m) => chefs.has(m.agent) && Number.isFinite(Number(m.seq)))
    .map((m) => ({ seq: Number(m.seq), text: String(m.text ?? '').trim(), an: /^@([\w-]+)/.exec(String(m.text ?? '').trim())?.[1], brief: m.kind === 'brief' }))
    .filter((b) => b.an && !chefs.has(b.an))
    .slice(-MAX_HELFER)
    .map((b) => ({ seq: b.seq, an: helferSet.has(b.an) ? b.an : null, textKurz: normalisiereText(b.brief ? extrahiereAufgabeAusBrief(b.text) : b.text.replace(/^(@[\w-]+[\s,]*)+/, ''), 90) }));

  const schwarmTitel = normalisiereText(
    membersData.title || planData?.goal?.title || 'Laufender Schwarm',
    80,
  );
  const schwarmZiel = normalisiereText(planData?.goal?.line || '', 180);

  return {
    quelle: quelleName,
    aktiv: true,
    leerText: LEER_TEXT,
    zeitstempel: jetzt,
    schwarm: {
      id: normalisiereText(swarmId, 128),
      titel: schwarmTitel,
      ziel: schwarmZiel,
    },
    gruppen,
    helfer,
    nachrichten: nachrichtenAlle.slice(-20),
    ereignis,
    auftrag,
    befehle,
  };
}

// ---------------------------------------------------------------------------
// Dateisystem-Helfer (strikt nur lesen)
// ---------------------------------------------------------------------------

/** Kurze Gesprächs-Kennung oder die lange Form mit Schrägstrichen. Punkte zum Hochklettern sind verboten. */
export function isValidId(id) {
  return typeof id === 'string' && !id.includes('..') && (ID_RE.test(id) || LANGE_ID_RE.test(id));
}

function safeReaddir(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

function safeStat(filePath) {
  try {
    return statSync(filePath);
  } catch {
    return null;
  }
}

function safeReadJson(filePath) {
  try {
    const raw = readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function safeReadText(filePath) {
  try {
    return readFileSync(filePath, 'utf-8');
  } catch {
    return '';
  }
}

/** Liegt die Datei wirklich im brain-Ordner? Verknüpfungen nach draußen zählen nicht. */
function liegtImGehirn(appData, pfad) {
  try {
    const weg = relative(realpathSync(join(appData, 'brain')), realpathSync(pfad));
    return !weg.startsWith('..') && !isAbsolute(weg) && statSync(pfad).isFile();
  } catch {
    return false;
  }
}

function gehirnPfad(appData, id, ...rest) {
  return isValidId(id) ? join(appData, 'brain', ...id.split('/'), ...rest) : null;
}

/** Ordner, in denen Antigravity Gespräche ablegt. Als Sidecar nennt Antigravity ihn, sonst suchen wir unter ~/.gemini. */
export function findeAppDataVerzeichnisse(overrideDir = '') {
  const mitGehirn = (ordner) => ordner.filter((o) => existsSync(join(o, 'brain')));
  const vorgabe = overrideDir || process.env.ANTIGRAVITY_SIDECAR_APP_DATA_DIR;
  if (vorgabe) return isAbsolute(vorgabe) ? mitGehirn([vorgabe]) : [];
  const eigener = process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR;
  if (eigener) {
    const stelle = eigener.search(/[\\/]sidecar_data([\\/]|$)/);
    return stelle > 0 ? mitGehirn([eigener.slice(0, stelle)]) : [];
  }
  const gemini = join(homedir(), '.gemini');
  return mitGehirn(safeReaddir(gemini).sort().map((name) => join(gemini, name)));
}

// ---------------------------------------------------------------------------
// Protokoll eines Helfers auswerten
// ---------------------------------------------------------------------------

/** Werte in Werkzeug-Aufrufen stehen oft doppelt verpackt da: '"text"' wird zu 'text'. */
function entpacke(wert) {
  const text = String(wert ?? '').trim();
  try {
    const innen = JSON.parse(text);
    return typeof innen === 'string' ? innen : text;
  } catch {
    return text;
  }
}

const TAETIGKEIT = {
  swarm_wait: 'Wartet auf Pinnwand',
  read_board: 'Liest Pinnwand',
  post_message: 'Schreibt Pinnwand',
  send_message: 'Schickt eine Nachricht',
};
const DATEI_VERB = { read_file: 'Liest', write_file: 'Schreibt', edit_file: 'Bearbeitet' };

function nenneTaetigkeit({ name = '', args } = {}) {
  if (TAETIGKEIT[name]) return TAETIGKEIT[name];
  const kurz = entpacke(args?.toolSummary || args?.toolAction);
  if (kurz) return normalisiereText(kurz, 64);
  const datei = entpacke(args?.Path || args?.AbsolutePath || args?.TargetFile);
  return datei && DATEI_VERB[name] ? `${DATEI_VERB[name]} ${basename(datei)}` : name;
}

/** Geht das Protokoll von vorn nach hinten durch und merkt sich, wie es gerade steht. */
function verfolge(zeilen) {
  const stand = { taetigkeit: '', aufrufe: null, ergebnisse: [], unklar: false, laeuftNebenbei: new Map() };
  let planNummer = 0;
  for (const zeile of zeilen) {
    let schritt = null;
    try {
      schritt = JSON.parse(zeile);
    } catch {}
    const text = typeof schritt?.content === 'string' ? schritt.content : '';
    if (schritt?.type === 'PLANNER_RESPONSE') {
      stand.aufrufe = Array.isArray(schritt.tool_calls) ? schritt.tool_calls : [];
      stand.ergebnisse = [];
      stand.unklar = false;
      planNummer = schritt.step_index;
      if (stand.aufrufe.some((a) => a?.name === 'swarm_wait')) stand.taetigkeit = '';
      else stand.taetigkeit = stand.aufrufe.map((a) => nenneTaetigkeit(a ?? {})).findLast(Boolean) || stand.taetigkeit;
    } else if (schritt?.type === 'GENERIC') {
      const abstand = schritt.step_index - planNummer - 1;
      const aufruf = stand.aufrufe?.[abstand >= 0 ? abstand : stand.ergebnisse.length];
      stand.ergebnisse.push(schritt);
      merkeNebenbei(stand.laeuftNebenbei, aufruf, schritt.status, text);
    } else if (schritt?.type === 'SYSTEM_MESSAGE') {
      if (!text && !schritt.error && !schritt.media?.length) continue; // nur für die Anzeige gedacht
      if (/sender=system\b/.test(text) && text.includes('background tasks have been stopped')) stand.laeuftNebenbei.clear();
      for (const id of stand.laeuftNebenbei.keys()) if (text.includes(`Task id "${id}" `)) stand.laeuftNebenbei.delete(id);
      stand.unklar = true;
    } else {
      if (schritt?.type === 'USER_INPUT') stand.taetigkeit = '';
      stand.unklar = true;
    }
  }
  return stand;
}

/** Befehle, die im Hintergrund weiterlaufen: Der Helfer wartet dann zwar, ist aber noch beschäftigt. */
function merkeNebenbei(laeuft, aufruf, status, text) {
  if (aufruf?.name === 'run_command' && status === 'RUNNING' && entpacke(aufruf.args?.IsDaemon) !== 'true') {
    const id = text.match(/background task with task id: (\S+)/)?.[1];
    if (id) laeuft.set(id, nenneTaetigkeit(aufruf));
  }
  if (aufruf?.name === 'manage_task' && status === 'DONE' && entpacke(aufruf.args?.Action) === 'kill') {
    const ziel = entpacke(aufruf.args?.TaskId);
    for (const id of laeuft.keys()) if (`/${id}`.endsWith(`/${ziel}`)) laeuft.delete(id);
  }
}

/** Zug beendet: Die letzte Antwort rief nichts auf, oder sie wartet auf die Pinnwand und alles davor ist zurück. */
function ruht({ aufrufe, ergebnisse, unklar }) {
  if (!aufrufe || unklar) return false;
  if (!aufrufe.length) return !ergebnisse.length;
  const warten = aufrufe.findIndex((a) => a?.name === 'swarm_wait');
  return warten >= 0 && ergebnisse.length >= aufrufe.length && ergebnisse[warten].status === 'DONE';
}

export function turnEndedAusZeilen(zeilen) {
  return ruht(verfolge(zeilen));
}

export function fasseTranscriptZeilenZusammen(zeilen) {
  if (!Array.isArray(zeilen) || !zeilen.length) return null;
  const stand = verfolge(zeilen);
  const nebenbei = [...stand.laeuftNebenbei.values()].at(-1);
  if (ruht(stand) && nebenbei !== undefined) return { idle: false, activity: nebenbei || stand.taetigkeit };
  return { idle: ruht(stand), activity: stand.taetigkeit };
}

export function leseTailZeilen(filePath, maxBytes = TRANSCRIPT_TAIL_BYTES) {
  let fd = -1;
  try {
    const st = statSync(filePath);
    if (!st.isFile() || st.size === 0) return [];
    const len = Math.min(st.size, maxBytes);
    const offset = st.size - len;
    const buf = Buffer.allocUnsafe(len);
    fd = openSync(filePath, 'r');
    let read = 0;
    while (read < len) {
      const n = readSync(fd, buf, read, len - read, offset + read);
      if (n <= 0) break;
      read += n;
    }
    const text = buf.subarray(0, read).toString('utf-8');
    const rawLines = text.split('\n');
    if (offset > 0) rawLines.shift(); // Evtl. abgeschnittene erste Zeile entfernen
    return rawLines.filter((l) => l.trim().length > 0);
  } catch {
    return [];
  } finally {
    if (fd >= 0) {
      try { closeSync(fd); } catch {}
    }
  }
}

function leseTranscriptSummary(appData, convId) {
  const p = gehirnPfad(appData, convId, '.system_generated', 'logs', 'transcript.jsonl');
  if (!p || !liegtImGehirn(appData, p)) return null;
  const lines = leseTailZeilen(p);
  return fasseTranscriptZeilenZusammen(lines);
}

// ---------------------------------------------------------------------------
// Swarm-Verzeichnis auflösen
// ---------------------------------------------------------------------------

function listeSchwarmOrdner(appDataDirs) {
  const gefunden = [];
  for (const appData of appDataDirs) {
    const brainDir = join(appData, 'brain');
    for (const id of safeReaddir(brainDir)) {
      if (!ID_RE.test(id)) continue;
      const dir = gehirnPfad(appData, id, '.system_generated', 'swarm');
      const membersPath = dir && join(dir, 'members.json');
      if (!membersPath || !liegtImGehirn(appData, membersPath)) continue;
      const st = safeStat(membersPath);
      if (st) gefunden.push({ appData, id, dir, mtime: st.mtimeMs });
    }
  }
  gefunden.sort((a, b) => b.mtime - a.mtime);
  return gefunden;
}

function loeseSchwarmAuf(conversationId, appDataDirs) {
  const alle = listeSchwarmOrdner(appDataDirs);
  if (conversationId && isValidId(conversationId)) {
    const direkt = alle.find((e) => e.id === conversationId);
    if (direkt) return direkt;
    for (const eintrag of alle) {
      const roster = safeReadJson(join(eintrag.dir, 'members.json'));
      const members = roster?.members && typeof roster.members === 'object' ? roster.members : {};
      for (const m of Object.values(members)) {
        if (m && m.conversation_id === conversationId) {
          return eintrag;
        }
      }
    }
    return null;
  }
  // Ohne conversationId (z. B. Standalone): neuesten lokalen Swarm anzeigen
  return alle[0] || null;
}

/** Letzter Auftrag des Nutzers in der Hauptsitzung: { schritt, textKurz } oder null. */
export function findeAuftrag(lines) {
  for (let i = lines.length - 1; i >= 0; i--) {
    let step;
    try {
      step = JSON.parse(lines[i]);
    } catch {
      continue;
    }
    if (step?.type !== 'USER_INPUT' || !Number.isInteger(step.step_index)) continue;
    const text = /<USER_REQUEST>([\s\S]*?)(?:<\/USER_REQUEST>|$)/.exec(step.content || '')?.[1] ?? step.content;
    return { schritt: step.step_index, textKurz: normalisiereText(text || '', 90) };
  }
  return null;
}

function leseAuftrag(appData, convId) {
  const p = gehirnPfad(appData, convId, '.system_generated', 'logs', 'transcript.jsonl');
  return p && liegtImGehirn(appData, p) ? findeAuftrag(leseTailZeilen(p)) : null;
}

/**
 * Subagenten, die die Hauptsitzung gestartet hat. istRuhig(conversationId) sagt, ob einer fertig ist.
 * Fertige aus früheren Aufträgen fallen weg.
 */
export function findeSubagenten(lines, leseStand, max = 5) {
  let calls = [];
  let plannerIndex = NaN;
  let letzterAuftrag = -1;
  const alle = [];
  for (const line of lines) {
    let step;
    try {
      step = JSON.parse(line);
    } catch {
      continue;
    }
    if (step?.type === 'USER_INPUT') letzterAuftrag = step.step_index;
    if (step?.type === 'PLANNER_RESPONSE') {
      calls = Array.isArray(step.tool_calls) ? step.tool_calls : [];
      plannerIndex = step.step_index;
    }
    if (step?.type !== 'GENERIC') continue;
    const call = calls[step.step_index - plannerIndex - 1];
    const id = /"conversationId": "([\w-]+)"/.exec(step.content || '')?.[1];
    if (call?.name === 'invoke_subagent' && id) {
      // „Agent 3 - Dashboard CSS“ wird zu „Dashboard CSS“
      const name = normalisiereText(entpacke(call.args?.Role), 40).replace(/^Agent \d+\s*[-–:]?\s*(?=\S)/i, '') || 'Subagent';
      alle.push({ id, name, schritt: step.step_index });
    }
  }
  return alle
    .map(({ id, name, schritt }) => {
      const stand = leseStand(id);
      return { id, name, schritt, zustand: stand && !stand.idle ? 'arbeitet' : 'fertig', aktivitaet: stand?.activity || '' };
    })
    .filter((a) => a.zustand === 'arbeitet' || a.schritt > letzterAuftrag)
    .sort((a, b) => (a.zustand > b.zustand) - (a.zustand < b.zustand) || b.schritt - a.schritt)
    .slice(0, max)
    .map(({ schritt, ...rest }) => rest);
}

function leseSubagenten(appDataDirs, convId) {
  for (const appData of appDataDirs) {
    const p = gehirnPfad(appData, convId, '.system_generated', 'logs', 'transcript.jsonl');
    if (p && liegtImGehirn(appData, p)) return findeSubagenten(leseTailZeilen(p, 512 * 1024), (id) => leseTranscriptSummary(appData, id));
  }
  return [];
}

// ---------------------------------------------------------------------------
// Quellen-Fabrik
// ---------------------------------------------------------------------------

export function erstelleQuelle(optionen = {}) {
  const overrideAppData = optionen.appDataDir || '';
  const direkterOrdner = optionen.swarmDir || '';
  const standardConvId = optionen.conversationId || process.env.ANTIGRAVITY_CONVERSATION_ID || '';

  return {
    name: 'antigravity',
    leseZustand({ conversationId = '', leer = false } = {}) {
      if (leer) {
        return erstelleLeerZustand('antigravity');
      }

      if (direkterOrdner) {
        const membersData = safeReadJson(join(direkterOrdner, 'members.json'));
        if (!membersData) return erstelleLeerZustand('antigravity');
        const planData = safeReadJson(join(direkterOrdner, 'plan.json'));
        const boardEntries = parseBoardJsonl(safeReadText(join(direkterOrdner, 'board.jsonl')));
        const swarmJson = safeReadJson(join(direkterOrdner, 'swarm.json'));
        return baueZustandAusDateien({
          swarmId: swarmJson?.swarm_id || basename(direkterOrdner),
          membersData,
          planData,
          boardEntries,
          quelleName: 'antigravity',
        });
      }

      const appDataDirs = findeAppDataVerzeichnisse(overrideAppData);
      if (appDataDirs.length === 0) {
        return erstelleLeerZustand('antigravity');
      }

      const conv = conversationId || standardConvId;
      const treffer = loeseSchwarmAuf(conv, appDataDirs);
      if (!treffer) {
        // Ohne Schwarm kann die Hauptsitzung trotzdem Subagenten haben
        return { ...erstelleLeerZustand('antigravity'), subagenten: leseSubagenten(appDataDirs, conv) };
      }

      const membersPath = join(treffer.dir, 'members.json');
      const boardPath = join(treffer.dir, 'board.jsonl');
      const planPath = join(treffer.dir, 'plan.json');

      const membersData = liegtImGehirn(treffer.appData, membersPath) ? safeReadJson(membersPath) : null;
      if (!membersData) return erstelleLeerZustand('antigravity');

      const planData = liegtImGehirn(treffer.appData, planPath) ? safeReadJson(planPath) : null;
      const boardEntries = liegtImGehirn(treffer.appData, boardPath)
        ? parseBoardJsonl(safeReadText(boardPath))
        : [];

      const transcripts = new Map();
      const rawMembers = membersData.members && typeof membersData.members === 'object'
        ? membersData.members
        : {};
      for (const [name, m] of Object.entries(rawMembers)) {
        if (m?.conversation_id) {
          const summary = leseTranscriptSummary(treffer.appData, m.conversation_id);
          if (summary) transcripts.set(name, summary);
        }
      }

      const zustand = baueZustandAusDateien({
        swarmId: treffer.id,
        membersData,
        planData,
        boardEntries,
        transcripts,
        auftrag: leseAuftrag(treffer.appData, treffer.id),
        quelleName: 'antigravity',
      });
      return { ...zustand, subagenten: leseSubagenten([treffer.appData], treffer.id) };
    },
    stoppe() {},
  };
}
