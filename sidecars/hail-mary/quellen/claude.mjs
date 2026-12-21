/**
 * Datenquelle für Claude Code (strikt nur lesen).
 *
 * Liest unter ~/.claude/projects/<projekt>/:
 *   <sitzung>.jsonl                               die Hauptsitzung, sie ist der Koordinator
 *   <sitzung>/subagents/agent-<id>.jsonl          was ein Helfer tut
 *   <sitzung>/subagents/agent-<id>.meta.json      seine Aufgabe und ob er fertig ist
 */
import { closeSync, openSync, readFileSync, readSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { baueZustandAusDateien, erstelleLeerZustand, leseTailZeilen, normalisiereText } from './antigravity.mjs';

export const LEER_TEXT_CLAUDE = 'Gib Claude eine Aufgabe für mehrere Helfer, dann geht es los.';
const TAIL_BYTES = 256 * 1024;
const ZEIGE_MS = 3 * 60 * 60 * 1000; // ältere Helfer sind Geschichte
const STILL_MS = 30 * 60 * 1000; // so lange darf es still sein, danach gilt der Helfer als abgebrochen
const BEFEHL_MS = 2 * 60 * 60 * 1000; // so lange darf ein einzelner Befehl laufen
const NACHBAR_MS = 10 * 60 * 1000; // so lange fliegt eine andere Sitzung nebenher
const FERTIG_MS = 30 * 1000; // ist sie fertig, fliegt sie so bald davon
const MAX_NACHBARN = 4;
const CHEF = 'Claude';
const SITZUNG_RE = /^[0-9a-f-]{8,}$/i;

const ARTEN = {
  'general-purpose': 'Aufträge',
  Explore: 'Suche und Recherche',
  'web-fetch': 'Webseiten lesen',
  Plan: 'Planung',
};

/** Ein Werkzeug-Aufruf als kurzer deutscher Satz. */
export function beschreibeWerkzeug(name, eingabe = {}) {
  const datei = basename(String(eingabe.file_path || eingabe.notebook_path || '').replace(/\\/g, '/'));
  if (name === 'Read') return `Liest ${datei}`;
  if (name === 'Write') return `Schreibt ${datei}`;
  if (/^(Multi|Notebook)?Edit$/.test(name)) return `Bearbeitet ${datei}`;
  if (name === 'Grep' || name === 'Glob') return `Sucht nach ${eingabe.pattern || 'Dateien'}`;
  if (name === 'Bash' || name === 'PowerShell') return eingabe.description || 'Führt einen Befehl aus';
  if (name === 'WebSearch') return `Sucht im Netz: ${eingabe.query || ''}`;
  if (name === 'WebFetch') {
    try {
      return `Liest ${new URL(eingabe.url).hostname}`;
    } catch {
      return 'Liest eine Webseite';
    }
  }
  if (name === 'Agent' || name === 'Task') return `Schickt einen Helfer los: ${eingabe.description || ''}`;
  if (name === 'Skill') return `Nutzt den Skill ${eingabe.skill || ''}`;
  if (name === 'SubagentHandback') return 'Gibt sein Ergebnis ab';
  if (name === 'SendMessage') return 'Schickt eine Nachricht';
  if (name.startsWith('mcp__')) return `Nutzt ${name.split('__')[1].replace(/_/g, ' ')}`;
  return `Nutzt ${name}`;
}

/** Letzter Schritt eines Protokolls. idle = die Antwort ist zu Ende, offen = ein Befehl läuft noch, abgebrochen = mit Esc gestoppt. */
export function fasseClaudeZeilenZusammen(zeilen) {
  let activity = '';
  let idle = null;
  let offen = false;
  let abgebrochen = false;
  for (let i = zeilen.length - 1; i >= 0 && !activity; i -= 1) {
    let schritt;
    try {
      schritt = JSON.parse(zeilen[i]);
    } catch {
      continue;
    }
    if (schritt?.type !== 'assistant' && schritt?.type !== 'user') continue;
    const inhalt = Array.isArray(schritt.message?.content) ? schritt.message.content : [];
    if (idle === null) {
      const text = typeof schritt.message?.content === 'string' ? schritt.message.content : inhalt.findLast((b) => b?.type === 'text')?.text;
      abgebrochen = schritt.type === 'user' && String(text ?? '').startsWith('[Request interrupted');
      offen = schritt.type === 'assistant' && inhalt.some((b) => b?.type === 'tool_use');
      idle = abgebrochen || (schritt.type === 'assistant' && schritt.message?.stop_reason === 'end_turn');
    }
    // Meine eigene Buchführung (Aufgabenliste, Zusammenfassung) ist keine Arbeit
    const aufruf = inhalt.findLast((b) => b?.type === 'tool_use' && !/^mcp__ccd_/.test(b.name));
    if (aufruf) activity = normalisiereText(beschreibeWerkzeug(String(aufruf.name), aufruf.input || {}), 80);
  }
  // Gar keine lesbare Zeile heißt: Die letzte ist riesig, da ist gerade viel passiert
  return { idle: idle ?? zeilen.length > 0, activity, offen, abgebrochen };
}

const FUNK_RE = /"id":"([^"]+)","name":"(?:mcp__ccd_session_mgmt__send_message"|SendMessage","input":\{"to":"local_)/;
/** Kennung der letzten Nachricht an eine andere Sitzung. */
const letzterFunk = (zeilen) => zeilen.findLast((z) => FUNK_RE.test(z))?.match(FUNK_RE)[1] ?? '';

function letzterEintrag(zeilen, art) {
  const zeile = zeilen.findLast((z) => z.includes(`"type":"${art}"`));
  try {
    return zeile ? JSON.parse(zeile) : null;
  } catch {
    return null;
  }
}

function liste(ordner) {
  try {
    return readdirSync(ordner, { withFileTypes: true });
  } catch {
    return [];
  }
}

function standVon(pfad) {
  try {
    return statSync(pfad);
  } catch {
    return null;
  }
}

/** Ersatzname, wenn Titel und Auftrag fehlen: die erste Nachricht, sonst der Ordnername. */
export function ersterName(pfad) {
  const puffer = Buffer.alloc(64 * 1024);
  let laenge = 0;
  try {
    const datei = openSync(pfad, 'r');
    try {
      laenge = readSync(datei, puffer, 0, puffer.length, 0);
    } finally {
      closeSync(datei);
    }
  } catch {
    return '';
  }
  let ordner = '';
  for (const zeile of puffer.toString('utf-8', 0, laenge).split('\n')) {
    let schritt;
    try {
      schritt = JSON.parse(zeile);
    } catch {
      continue; // die letzte Zeile ist meist abgeschnitten
    }
    ordner ||= basename(String(schritt?.cwd || '').replace(/\\/g, '/'));
    if (schritt?.type !== 'user' || schritt.isMeta) continue;
    const inhalt = schritt.message?.content;
    const text = typeof inhalt === 'string' ? inhalt : Array.isArray(inhalt) ? inhalt.find((b) => b?.type === 'text')?.text : '';
    const rein = normalisiereText(String(text ?? '').replace(/<[^>]*>/g, ' '), 90);
    if (rein) return rein;
  }
  return ordner;
}

/** Gleiche Namen bekommen eine Nummer. */
function freierName(members, text) {
  const kurz = normalisiereText(text, 28);
  let name = kurz;
  for (let i = 2; Object.hasOwn(members, name); i += 1) name = `${kurz} ${i}`;
  return name;
}

const alsPinnwand = (fertige) => fertige
  .sort((a, b) => a.zeit - b.zeit)
  .map((f, i) => ({ seq: i + 1, agent: f.agent, text: f.text, time: new Date(f.zeit).toLocaleTimeString('de-DE') }));

export function erstelleQuelle({ projekteDir = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'projects') } = {}) {
  const gemerkt = new Map(); // Pfad -> { stempel, wert }: nur neu lesen, was sich geändert hat
  let auftrag = { schritt: 0, textKurz: '' };

  function gelesen(pfad, stand, lies) {
    const stempel = `${stand.size}|${stand.mtimeMs}`;
    const alt = gemerkt.get(pfad);
    if (alt?.stempel === stempel) return alt.wert;
    const wert = lies(pfad, alt?.wert);
    gemerkt.set(pfad, { stempel, wert });
    return wert;
  }

  /** Alle Sitzungen, die zuletzt benutzte zuerst: [{ pfad, stand }] */
  function findeSitzungen() {
    const alle = [];
    for (const p of liste(projekteDir)) {
      if (!p.isDirectory()) continue;
      for (const d of liste(join(projekteDir, p.name))) {
        const pfad = join(projekteDir, p.name, d.name);
        const stand = d.name.endsWith('.jsonl') && standVon(pfad);
        if (stand) alle.push({ pfad, stand });
      }
    }
    return alle.sort((a, b) => b.stand.mtimeMs - a.stand.mtimeMs);
  }

  const liesSitzung = ({ pfad, stand }) => gelesen(pfad, stand, (p, alt) => {
    const zeilen = leseTailZeilen(p, TAIL_BYTES);
    // Titel und Auftrag stehen oft weit oben: einmal gesehen, bleiben sie
    const titel = letzterEintrag(zeilen, 'custom-title')?.customTitle ?? alt?.titel;
    const prompt = letzterEintrag(zeilen, 'last-prompt')?.lastPrompt ?? alt?.prompt;
    return {
      ...fasseClaudeZeilenZusammen(zeilen),
      titel,
      prompt,
      ersatz: alt?.ersatz || (titel || prompt ? '' : ersterName(p)),
      funk: letzterFunk(zeilen) || alt?.funk || '',
    };
  });

  /** Die Helfer einer Sitzung, die ältesten zuerst. */
  function leseHelfer(sitzung, jetzt) {
    const ordner = join(sitzung.slice(0, -'.jsonl'.length), 'subagents');
    const helfer = [];
    for (const d of liste(ordner)) {
      if (!d.name.endsWith('.meta.json')) continue;
      const pfad = join(ordner, d.name);
      const metaStand = standVon(pfad);
      const protokoll = pfad.replace(/\.meta\.json$/, '.jsonl');
      const log = standVon(protokoll) || metaStand;
      if (!metaStand || jetzt - log.mtimeMs > ZEIGE_MS) continue;
      let meta;
      try {
        meta = gelesen(pfad, metaStand, (p) => JSON.parse(readFileSync(p, 'utf-8')));
      } catch {
        continue; // wird gerade geschrieben
      }
      helfer.push({ meta, protokoll, log, seit: metaStand.birthtimeMs });
    }
    return helfer.sort((a, b) => a.seit - b.seit || a.protokoll.localeCompare(b.protokoll));
  }

  function liesLauf({ meta, protokoll, log }, jetzt) {
    const lauf = gelesen(protokoll, log, (p) => fasseClaudeZeilenZusammen(leseTailZeilen(p, TAIL_BYTES)));
    const still = lauf.abgebrochen || jetzt - log.mtimeMs > (lauf.offen ? BEFEHL_MS : STILL_MS);
    return { lauf, phase: meta.finished ? 'DONE' : still ? 'STOPPED' : 'RUNNING' };
  }

  /** Alle Sitzungen in einem Schiff: ein Raum je Sitzung, darin sie selbst und ihre Helfer. */
  function leseAlle(sitzungen, jetzt) {
    const members = { [CHEF]: { role: 'coordinator' } };
    const tasks = {};
    const transcripts = new Map();
    const threads = [];
    const fertige = [];
    // Nach Alter statt nach letzter Benutzung, sonst tauschen gleichnamige Wesen ständig die Plätze
    const frische = sitzungen
      .filter((s) => jetzt - s.stand.mtimeMs < ZEIGE_MS)
      .sort((a, b) => a.stand.birthtimeMs - b.stand.birthtimeMs || a.pfad.localeCompare(b.pfad));
    for (const s of frische) {
      const n = liesSitzung(s);
      const helfer = leseHelfer(s.pfad, jetzt).map((h) => ({ ...h, ...liesLauf(h, jetzt) }));
      const alter = jetzt - s.stand.mtimeMs;
      const arbeitet = !n.idle && alter < (n.offen ? BEFEHL_MS : STILL_MS);
      if (!arbeitet && alter > NACHBAR_MS && !helfer.some((h) => h.phase === 'RUNNING')) continue;
      const titel = n.titel || n.prompt || n.ersatz || 'Sitzung';
      const ich = freierName(members, titel);
      members[ich] = { role: 'worker' };
      tasks[ich] = normalisiereText(n.prompt || titel, 220);
      transcripts.set(ich, { ...n, idle: !arbeitet });
      const raum = { id: basename(s.pfad, '.jsonl'), title: normalisiereText(titel, 32), tasks: [ich] };
      for (const { meta, log, lauf, phase } of helfer) {
        const aufgabe = normalisiereText(meta.description || meta.agentType || 'Helfer', 220);
        const name = freierName(members, meta.name || aufgabe);
        members[name] = { role: 'worker', model: meta.model || '', phase };
        tasks[name] = aufgabe;
        transcripts.set(name, { ...lauf, idle: false });
        raum.tasks.push(name);
        if (phase === 'DONE') fertige.push({ agent: name, text: `[done] ${aufgabe}`, zeit: log.mtimeMs });
      }
      threads.push(raum);
    }
    if (!threads.length) return null;
    tasks[CHEF] = `Behält ${threads.length === 1 ? 'eine Sitzung' : `${threads.length} Sitzungen`} im Blick`;
    transcripts.set(CHEF, { activity: '', idle: ![...transcripts.values()].some((t) => !t.idle) });
    return baueZustandAusDateien({
      swarmId: 'alle',
      membersData: { title: 'Alle Sitzungen', members },
      planData: { threads, tasks },
      boardEntries: alsPinnwand(fertige),
      transcripts,
      quelleName: 'claude-code',
      jetzt,
    });
  }

  return {
    name: 'claude-code',
    leseZustand({ conversationId = '', leer = false, jetzt = Date.now() } = {}) {
      const ohne = { ...erstelleLeerZustand('claude-code', jetzt), leerText: LEER_TEXT_CLAUDE };
      const sitzungen = leer ? [] : findeSitzungen();
      const id = String(conversationId);
      // Ohne Kennung alle Sitzungen auf diesem PC, eine Kennung zeigt nur ihre eigene
      if (!SITZUNG_RE.test(id)) return { ...(leseAlle(sitzungen, jetzt) ?? ohne), leerText: LEER_TEXT_CLAUDE };
      const eigene = sitzungen.find((s) => basename(s.pfad) === `${id}.jsonl`);
      if (!eigene) return ohne;
      const { pfad: sitzung, stand } = eigene;

      const haupt = { ...liesSitzung(eigene) };
      const nachbarn = sitzungen
        .filter((s) => s !== eigene && jetzt - s.stand.mtimeMs < NACHBAR_MS)
        .map((s) => ({ s, n: liesSitzung(s) }))
        .filter(({ s, n }) => !n.idle || jetzt - s.stand.mtimeMs < FERTIG_MS)
        .slice(0, MAX_NACHBARN)
        .map(({ s, n }) => {
          return { id: basename(s.pfad, '.jsonl'), name: normalisiereText(n.titel || n.prompt || 'Andere Sitzung', 32), aktivitaet: n.activity || 'arbeitet', zustand: n.idle ? 'wartet' : 'arbeitet', funk: n.funk };
        });
      const text = normalisiereText(haupt.prompt || '', 90);
      if (text && text !== auftrag.textKurz) auftrag = { schritt: auftrag.schritt + 1, textKurz: text };

      const members = { [CHEF]: { role: 'coordinator' } };
      const transcripts = new Map([[CHEF, haupt]]);
      const tasks = { [CHEF]: 'Leitet die Sitzung und verteilt die Arbeit' };
      const gruppen = new Map();
      const fertige = [];

      for (const h of leseHelfer(sitzung, jetzt)) {
        const { meta, log } = h;
        const { lauf, phase } = liesLauf(h, jetzt);
        const aufgabe = normalisiereText(meta.description || meta.agentType || 'Helfer', 220);
        const name = freierName(members, meta.name || aufgabe);
        members[name] = { role: 'worker', model: meta.model || '', phase };
        tasks[name] = aufgabe;
        transcripts.set(name, { ...lauf, idle: false });
        const art = meta.agentType || 'general-purpose';
        if (!gruppen.has(art)) gruppen.set(art, { id: `art-${art}`, title: ARTEN[art] || art, tasks: [] });
        gruppen.get(art).tasks.push(name);
        if (phase === 'DONE') fertige.push({ agent: name, text: `[done] ${aufgabe}`, zeit: log.mtimeMs });
      }
      // Lange still und kein Helfer mehr unterwegs: Die Sitzung wurde wohl geschlossen
      if (jetzt - stand.mtimeMs > (haupt.offen ? BEFEHL_MS : STILL_MS) && !Object.values(members).some((m) => m.phase === 'RUNNING')) haupt.idle = true;

      return {
        ...baueZustandAusDateien({
          swarmId: basename(sitzung, '.jsonl'),
          membersData: { title: haupt.titel || 'Claude Code', members },
          planData: { threads: [...gruppen.values()], tasks },
          boardEntries: alsPinnwand(fertige),
          transcripts,
          auftrag,
          quelleName: 'claude-code',
          jetzt,
        }),
        leerText: LEER_TEXT_CLAUDE,
        nachbarn,
        funk: haupt.funk,
      };
    },
    stoppe() {},
  };
}
