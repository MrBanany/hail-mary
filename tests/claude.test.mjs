import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beschreibeWerkzeug, erstelleQuelle, ersterName } from '../sidecars/hail-mary/quellen/claude.mjs';
import { erstelleServer } from '../sidecars/hail-mary/main.mjs';
import { BUDDEL_S, losbruch } from '../sidecars/hail-mary/public/buddeln.mjs';

const SITZUNG = 'aaaaaaaa-1111-2222-3333-444444444444';
const zeile = (o) => `${JSON.stringify(o)}\n`;
const aufruf = (name, input, stop = 'tool_use') => zeile({ type: 'assistant', message: { stop_reason: stop, content: [{ type: 'tool_use', name, input }] } });

describe('Claude-Quelle', () => {
  it('zeigt Helfer mit Aufgabe, Schritt und Erfolg', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hail-mary-claude-'));
    try {
      const helfer = join(dir, 'projekt', SITZUNG, 'subagents');
      mkdirSync(helfer, { recursive: true });
      writeFileSync(join(dir, 'projekt', `${SITZUNG}.jsonl`), zeile({ type: 'custom-title', customTitle: 'Mein Spiel' }) + zeile({ type: 'last-prompt', lastPrompt: 'Bau eine Karte' }) + aufruf('Agent', { description: 'Karte bauen' }));
      const neu = (id, meta, log) => {
        writeFileSync(join(helfer, `agent-${id}.meta.json`), JSON.stringify({ agentType: 'general-purpose', ...meta }));
        writeFileSync(join(helfer, `agent-${id}.jsonl`), log);
      };
      neu('a1', { description: 'Karte bauen' }, aufruf('Edit', { file_path: 'C:\\spiel\\karte.lua' }));
      neu('a2', { description: 'Karte bauen', finished: true }, aufruf('Read', { file_path: '/x/y.md' }));
      neu('a3', { description: 'Uralt', finished: true }, '');
      const alt = new Date(Date.now() - 5 * 3600e3);
      utimesSync(join(helfer, 'agent-a3.jsonl'), alt, alt);

      const daten = erstelleQuelle({ projekteDir: dir }).leseZustand({ conversationId: SITZUNG });
      assert.equal(daten.schwarm.titel, 'Mein Spiel');
      assert.equal(daten.auftrag.textKurz, 'Bau eine Karte');
      const karte = daten.helfer.filter((h) => h.name.startsWith('Karte bauen'));
      assert.equal(karte.length, 2, 'gleiche Namen bleiben zwei Helfer, der uralte fehlt');
      assert.equal(daten.helfer.length, 3);
      const arbeitet = karte.find((h) => h.zustand === 'arbeitet');
      assert.equal(arbeitet.aktivitaet, 'Bearbeitet karte.lua');
      assert.deepEqual(karte.find((h) => h.zustand === 'fertig').geschafft, ['Karte bauen']);
      assert.equal(daten.helfer.find((h) => h.rolle === 'koordinator').aktivitaet, 'Schickt einen Helfer los: Karte bauen');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('erkennt Abbruch, lange Befehle, fremde Kennungen und andere Sitzungen', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hail-mary-claude-'));
    try {
      const NACHBAR = 'bbbbbbbb-1111-2222-3333-444444444444';
      const helfer = join(dir, 'p', SITZUNG, 'subagents');
      mkdirSync(helfer, { recursive: true });
      const abbruch = zeile({ type: 'user', message: { content: [{ type: 'text', text: '[Request interrupted by user]' }] } });
      const vor = (datei, min) => {
        const d = new Date(Date.now() - min * 60e3);
        utimesSync(datei, d, d);
      };
      writeFileSync(join(dir, 'p', `${SITZUNG}.jsonl`), aufruf('Bash', { description: 'Baut' }) + abbruch);
      writeFileSync(join(dir, 'p', `${NACHBAR}.jsonl`), zeile({ type: 'custom-title', customTitle: 'Webseite' }) + zeile({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'toolu_7', name: 'SendMessage', input: { to: 'local_x' } }] } }));
      for (const [id, log, min] of [['a1', aufruf('Bash', { description: 'Lang' }), 45], ['a2', abbruch, 1]]) {
        writeFileSync(join(helfer, `agent-${id}.meta.json`), JSON.stringify({ description: id }));
        writeFileSync(join(helfer, `agent-${id}.jsonl`), log);
        vor(join(helfer, `agent-${id}.jsonl`), min);
      }
      const quelle = erstelleQuelle({ projekteDir: dir });
      const daten = quelle.leseZustand({ conversationId: SITZUNG });
      const zustand = (name) => daten.helfer.find((h) => h.name === name).zustand;
      assert.equal(zustand('Claude'), 'wartet', 'mit Esc abgebrochen');
      assert.equal(zustand('a1'), 'arbeitet', 'ein Befehl darf lange laufen');
      assert.equal(zustand('a2'), 'gestoppt');
      assert.deepEqual(daten.nachbarn, [{ id: NACHBAR, name: 'Webseite', aktivitaet: 'Schickt eine Nachricht', zustand: 'arbeitet', funk: 'toolu_7' }]);
      assert.equal(quelle.leseZustand({ conversationId: 'cccccccc-1111-2222-3333-444444444444' }).aktiv, false, 'nie eine fremde Sitzung zeigen');
      const nebenan = join(dir, 'p', `${NACHBAR}.jsonl`);
      vor(nebenan, 2);
      assert.equal(quelle.leseZustand({ conversationId: SITZUNG }).nachbarn.length, 1, 'arbeitet noch');
      writeFileSync(nebenan, zeile({ type: 'assistant', message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Fertig' }] } }));
      assert.equal(quelle.leseZustand({ conversationId: SITZUNG }).nachbarn[0].zustand, 'wartet', 'gerade fertig: noch kurz da');
      vor(nebenan, 1);
      assert.equal(quelle.leseZustand({ conversationId: SITZUNG }).nachbarn.length, 0, 'fertige Sitzungen fliegen weg');
      vor(join(dir, 'p', `${NACHBAR}.jsonl`), 20);
      assert.equal(quelle.leseZustand({ conversationId: SITZUNG }).nachbarn.length, 0, 'ruhende Sitzungen fliegen weiter');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('zeigt ohne Kennung alle Sitzungen als eigene Gruppen', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hail-mary-claude-'));
    try {
      mkdirSync(join(dir, 'p'));
      const ende = zeile({ type: 'assistant', message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Fertig' }] } });
      const neu = (nr, titel, log, min, helfer = false) => {
        const id = `${nr}aaaaaaa-1111-2222-3333-444444444444`;
        const datei = join(dir, 'p', `${id}.jsonl`);
        writeFileSync(datei, zeile({ type: 'custom-title', customTitle: titel }) + log);
        const d = new Date(Date.now() - min * 60e3);
        utimesSync(datei, d, d);
        if (!helfer) return;
        const ordner = join(dir, 'p', id, 'subagents');
        mkdirSync(ordner, { recursive: true });
        writeFileSync(join(ordner, 'agent-a1.meta.json'), JSON.stringify({ description: 'Karte bauen' }));
        writeFileSync(join(ordner, 'agent-a1.jsonl'), aufruf('Read', { file_path: '/x/y.md' }));
      };
      neu(1, 'Arbeitet', aufruf('Bash', { description: 'Baut' }), 0, true);
      neu(2, 'Wartet auf Helfer', ende, 20, true);
      neu(3, 'Gerade fertig', ende, 5);
      neu(4, 'Lange fertig', ende, 20);

      const daten = erstelleQuelle({ projekteDir: dir }).leseZustand();
      assert.equal(daten.schwarm.titel, 'Alle Sitzungen');
      assert.deepEqual(daten.gruppen.map((g) => g.titel).sort(), ['Arbeitet', 'Gerade fertig', 'Wartet auf Helfer']);
      const zustand = (name) => daten.helfer.find((h) => h.name === name)?.zustand;
      assert.equal(zustand('Arbeitet'), 'arbeitet');
      assert.equal(zustand('Wartet auf Helfer'), 'wartet');
      assert.equal(zustand('Gerade fertig'), 'wartet');
      assert.equal(zustand('Lange fertig'), undefined);
      const karten = daten.helfer.filter((h) => h.name.startsWith('Karte bauen'));
      assert.deepEqual(karten.map((h) => h.name).sort(), ['Karte bauen', 'Karte bauen 2']);
      assert.equal(new Set(karten.map((h) => h.gruppeId)).size, 2, 'jeder Helfer im Raum seiner Sitzung');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('findet einen Ersatznamen für Sitzungen ohne Titel', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hail-mary-claude-'));
    try {
      const datei = join(dir, 'a.jsonl');
      const meta = zeile({ type: 'user', isMeta: true, cwd: 'C:\\spiele\\karte', message: { content: 'Intern' } });
      writeFileSync(datei, meta + zeile({ type: 'user', message: { content: [{ type: 'text', text: '<b>Bau</b> eine Karte' }] } }));
      assert.equal(ersterName(datei), 'Bau eine Karte');
      writeFileSync(datei, meta);
      assert.equal(ersterName(datei), 'karte');
      assert.equal(ersterName(join(dir, 'fehlt.jsonl')), '');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('bleibt ohne Sitzungen im Leer-Zustand und übersteht kaputte Adressen', () => {
    assert.equal(erstelleQuelle({ projekteDir: join(tmpdir(), 'gibt-es-nicht') }).leseZustand().aktiv, false);
    assert.equal(beschreibeWerkzeug('WebFetch', { url: 'kaputt' }), 'Liest eine Webseite');
  });
});

it('der Server antwortet nur auf seinen eigenen Namen', async () => {
  const srv = erstelleServer({ quelle: { name: 'x', leseZustand: () => ({}) }, port: 0 });
  const { port } = await srv.start();
  const hole = (host) => new Promise((ok, fehler) => request({ port, host: '127.0.0.1', path: '/api/zustand', headers: { host } }, (r) => { r.resume(); ok(r.statusCode); }).on('error', fehler).end());
  try {
    assert.equal(await hole(`127.0.0.1:${port}`), 200);
    assert.equal(await hole('boese.example'), 403);
  } finally {
    await srv.stop();
  }
});

it('beim Buddeln brechen alle Brocken rechtzeitig los, innen zuerst', () => {
  assert.ok(losbruch(0, 1) < losbruch(1, 0));
  assert.ok(losbruch(1, 1) + 1.1 <= BUDDEL_S);
});
