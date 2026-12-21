/**
 * Datenquelle für Claude Code (strikt nur lesen).
 *
 * Liest unter ~/.claude/projects/<projekt>/:
 *   <sitzung>.jsonl                               die Hauptsitzung, sie ist der Koordinator
 *   <sitzung>/subagents/agent-<id>.jsonl          was ein Helfer tut
 *   <sitzung>/subagents/agent-<id>.meta.json      seine Aufgabe und ob er fertig ist
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { baueZustandAusDateien, erstelleLeerZustand, leseTailZeilen, normalisiereText } from './antigravity.mjs';

export const LEER_TEXT_CLAUDE = 'Gib Claude eine Aufgabe für mehrere Helfer, dann geht es los.';
const TAIL_BYTES = 256 * 1024;
const ZEIGE_MS = 3 * 60 * 60 * 1000; // ältere Helfer sind Geschichte
const STILL_MS = 30 * 60 * 1000; // so lange darf ein Befehl dauern, danach gilt der Helfer als abgebrochen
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

/** Letzter Schritt eines Protokolls: { idle, activity }. idle = die Antwort ist zu Ende. */
export function fasseClaudeZeilenZusammen(zeilen) {
  let activity = '';
  let idle = null;
  for (let i = zeilen.length - 1; i >= 0 && !activity; i -= 1) {
    let schritt;
    try {
      schritt = JSON.parse(zeilen[i]);
    } catch {
      continue;
    }
    if (schritt?.type !== 'assistant' && schritt?.type !== 'user') continue;
    if (idle === null) idle = schritt.type === 'assistant' && schritt.message?.stop_reason === 'end_turn';
    const inhalt = Array.isArray(schritt.message?.content) ? schritt.message.content : [];
    // Meine eigene Buchführung (Aufgabenliste, Zusammenfassung) ist keine Arbeit
    const aufruf = inhalt.findLast((b) => b?.type === 'tool_use' && !/^mcp__ccd_/.test(b.name));
    if (aufruf) activity = normalisiereText(beschreibeWerkzeug(String(aufruf.name), aufruf.input || {}), 80);
  }
  return { idle: idle ?? true, activity };
}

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

export function erstelleQuelle({ projekteDir = join(homedir(), '.claude', 'projects') } = {}) {
  const gemerkt = new Map(); // Pfad -> { stempel, wert }: nur neu lesen, was sich geändert hat
  let auftrag = { schritt: 0, textKurz: '' };

  function gelesen(pfad, stand, lies) {
    const stempel = `${stand.size}|${stand.mtimeMs}`;
    const alt = gemerkt.get(pfad);
    if (alt?.stempel === stempel) return alt.wert;
    const wert = lies(pfad);
    gemerkt.set(pfad, { stempel, wert });
    return wert;
  }

  /** Die gewünschte Sitzung, sonst die zuletzt benutzte. */
  function findeSitzung(id) {
    const projekte = liste(projekteDir).filter((d) => d.isDirectory()).map((d) => join(projekteDir, d.name));
    if (SITZUNG_RE.test(id)) {
      const da = projekte.map((p) => join(p, `${id}.jsonl`)).find((p) => existsSync(p));
      if (da) return da;
    }
    let neueste = null;
    let zeit = 0;
    for (const p of projekte) {
      for (const d of liste(p)) {
        if (!d.name.endsWith('.jsonl')) continue;
        const pfad = join(p, d.name);
        const m = standVon(pfad)?.mtimeMs || 0;
        if (m > zeit) [neueste, zeit] = [pfad, m];
      }
    }
    return neueste;
  }

  return {
    name: 'claude-code',
    leseZustand({ conversationId = '', leer = false, jetzt = Date.now() } = {}) {
      const ohne = { ...erstelleLeerZustand('claude-code', jetzt), leerText: LEER_TEXT_CLAUDE };
      const sitzung = leer ? null : findeSitzung(String(conversationId));
      const stand = sitzung && standVon(sitzung);
      if (!stand) return ohne;

      const haupt = gelesen(sitzung, stand, (p) => {
        const zeilen = leseTailZeilen(p, TAIL_BYTES);
        return { ...fasseClaudeZeilenZusammen(zeilen), titel: letzterEintrag(zeilen, 'custom-title')?.customTitle, prompt: letzterEintrag(zeilen, 'last-prompt')?.lastPrompt };
      });
      const text = normalisiereText(haupt.prompt || '', 90);
      if (text && text !== auftrag.textKurz) auftrag = { schritt: auftrag.schritt + 1, textKurz: text };

      const members = { [CHEF]: { role: 'coordinator' } };
      const transcripts = new Map([[CHEF, haupt]]);
      const tasks = { [CHEF]: 'Leitet die Sitzung und verteilt die Arbeit' };
      const gruppen = new Map();
      const fertige = [];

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
      helfer.sort((a, b) => a.seit - b.seit);

      for (const { meta, protokoll, log } of helfer) {
        const aufgabe = normalisiereText(meta.description || meta.agentType || 'Helfer', 220);
        const kurz = normalisiereText(meta.name || aufgabe, 28);
        let name = kurz;
        for (let i = 2; Object.hasOwn(members, name); i += 1) name = `${kurz} ${i}`;
        const still = jetzt - log.mtimeMs > STILL_MS;
        members[name] = { role: 'worker', model: meta.model || '', phase: meta.finished ? 'DONE' : still ? 'STOPPED' : 'RUNNING' };
        tasks[name] = aufgabe;
        transcripts.set(name, { ...gelesen(protokoll, log, (p) => fasseClaudeZeilenZusammen(leseTailZeilen(p, TAIL_BYTES))), idle: false });
        const art = meta.agentType || 'general-purpose';
        if (!gruppen.has(art)) gruppen.set(art, { id: `art-${art}`, title: ARTEN[art] || art, tasks: [] });
        gruppen.get(art).tasks.push(name);
        if (meta.finished) fertige.push({ agent: name, text: `[done] ${aufgabe}`, zeit: log.mtimeMs });
      }
      fertige.sort((a, b) => a.zeit - b.zeit);

      return {
        ...baueZustandAusDateien({
          swarmId: basename(sitzung, '.jsonl'),
          membersData: { title: haupt.titel || 'Claude Code', members },
          planData: { threads: [...gruppen.values()], tasks },
          boardEntries: fertige.map((f, i) => ({ seq: i + 1, agent: f.agent, text: f.text, time: new Date(f.zeit).toLocaleTimeString('de-DE') })),
          transcripts,
          auftrag,
          quelleName: 'claude-code',
          jetzt,
        }),
        leerText: LEER_TEXT_CLAUDE,
      };
    },
    stoppe() {},
  };
}
