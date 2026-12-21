import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beschreibeWerkzeug, erstelleQuelle } from '../sidecars/hail-mary/quellen/claude.mjs';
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
