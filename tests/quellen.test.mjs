import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MAX_HELFER,
  baueZustandAusDateien,
  erstelleQuelle as erstelleAntigravityQuelle,
} from '../sidecars/hail-mary/quellen/antigravity.mjs';
import { erstelleAuftragsWaechter, erstelleBefehlsWaechter } from '../sidecars/hail-mary/public/auftrag.mjs';
import { findeAuftrag, findeSubagenten } from '../sidecars/hail-mary/quellen/antigravity.mjs';
import { erstelleQuelle as erstelleBeispielQuelle } from '../sidecars/hail-mary/quellen/beispiel.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const TESTDATEN = join(ROOT, 'testdaten');

function sha256(pfad) {
  return createHash('sha256').update(readFileSync(pfad)).digest('hex');
}

describe('Beispiel-Quelle (testdaten/)', () => {
  it('bildet Phase 0 exakt nach testdaten/ ab', () => {
    const quelle = erstelleBeispielQuelle({ testdatenDir: TESTDATEN, phaseIndex: 0 });
    const daten = quelle.leseZustand();

    assert.equal(daten.quelle, 'beispiel');
    assert.equal(daten.aktiv, true);
    assert.equal(daten.leerText, 'Tippe /swarm, dann geht es los.');
    assert.equal(daten.schwarm.titel, 'Spielideen sammeln');
    assert.equal(daten.gruppen.length, 4);
    assert.equal(daten.helfer.length, 8);

    const nachId = new Map(daten.helfer.map((h) => [h.id, h]));
    assert.equal(nachId.get('coordinator').rolle, 'koordinator');
    assert.equal(nachId.get('coordinator').zustand, 'wartet');
    assert.equal(nachId.get('klang').zustand, 'fertig');
    assert.equal(nachId.get('neulinge').zustand, 'arbeitet');
    assert.equal(nachId.get('start').zustand, 'arbeitet');
    assert.equal(nachId.get('neuheiten').zustand, 'arbeitet');
    assert.equal(nachId.get('klein-aber-stark').zustand, 'arbeitet');
    assert.equal(nachId.get('pruefer').zustand, 'arbeitet');
    assert.equal(nachId.get('monitor').rolle, 'beobachter');
    assert.equal(nachId.get('monitor').zustand, 'wartet');

    assert.equal(daten.ereignis.typ, 'pinnwand');
    assert.equal(daten.ereignis.helferId, 'klang');
    assert.equal(daten.ereignis.seq, 8);
  });

  it('spielt Phasen 1..5 mit neuen Pinnwand-Ereignissen durch', () => {
    const quelle = erstelleBeispielQuelle({ testdatenDir: TESTDATEN });
    const p1 = quelle.leseZustand({ phase: 1 });
    assert.equal(p1.ereignis.helferId, 'neulinge');
    assert.equal(p1.ereignis.seq, 9);
    assert.equal(p1.helfer.find((h) => h.id === 'neulinge').zustand, 'fertig');

    const p5 = quelle.leseZustand({ phase: 5 });
    assert.equal(p5.ereignis.helferId, 'pruefer');
    assert.equal(p5.ereignis.seq, 13);
    assert.equal(p5.helfer.find((h) => h.id === 'pruefer').zustand, 'fertig');
  });

  it('liefert bei leer=true den Leer-Zustand', () => {
    const quelle = erstelleBeispielQuelle({ testdatenDir: TESTDATEN });
    const daten = quelle.leseZustand({ leer: true });

    assert.equal(daten.aktiv, false);
    assert.equal(daten.leerText, 'Tippe /swarm, dann geht es los.');
    assert.equal(daten.schwarm, null);
    assert.deepEqual(daten.gruppen, []);
    assert.deepEqual(daten.helfer, []);
    assert.equal(daten.ereignis, null);
  });

  it('begrenzt Helfer auf maximal 160 und behält den Koordinator', () => {
    const members = {
      coordinator: { role: 'coordinator', phase: 'RUNNING', wake_mode: 'mentions', killed: false },
    };
    for (let i = 1; i <= 200; i++) {
      members[`helfer-${i}`] = {
        role: 'worker',
        phase: 'RUNNING',
        wake_mode: i <= 10 ? 'working' : 'mentions',
        killed: i > 22,
      };
    }
    const daten = baueZustandAusDateien({
      swarmId: 'gross-test',
      membersData: { title: 'Großer Schwarm', members },
    });
    assert.equal(daten.helfer.length, MAX_HELFER);
    assert.equal(daten.helfer.length, 160);
    assert.equal(daten.helfer[0].id, 'coordinator');
  });
});

describe('Antigravity-Quelle & Nur-Lesen-Verhalten', () => {
  it('liest echten Brain-Ordner read-only über Koordinator- und Worker-ID', () => {
    const tempAppData = mkdtempSync(join(tmpdir(), 'hail-mary-test-'));
    try {
      const coordId = 'aaaaaaaa-1111-2222-3333-444444444444';
      const workerId = 'bbbbbbbb-1111-2222-3333-444444444444';
      const swarmDir = join(tempAppData, 'brain', coordId, '.system_generated', 'swarm');
      const workerLogDir = join(tempAppData, 'brain', workerId, '.system_generated', 'logs');
      mkdirSync(swarmDir, { recursive: true });
      mkdirSync(workerLogDir, { recursive: true });

      const membersPath = join(swarmDir, 'members.json');
      const boardPath = join(swarmDir, 'board.jsonl');
      const transcriptPath = join(workerLogDir, 'transcript.jsonl');

      writeFileSync(
        membersPath,
        JSON.stringify({
          title: 'Test-Schwarm',
          members: {
            coordinator: { conversation_id: coordId, role: 'coordinator', phase: 'RUNNING', wake_mode: 'mentions', killed: false },
            bauer: { conversation_id: workerId, role: 'worker', phase: 'RUNNING', wake_mode: 'mentions', killed: false, model: 'test-model' },
          },
        }),
      );
      writeFileSync(
        boardPath,
        `${JSON.stringify({ seq: 1, agent: 'bauer', text: 'Baue gerade eine Höhle', time: '2026-12-21 14:00:00' })}\n`,
      );
      // Worker hat wake_mode=mentions, aber aktives Transcript -> muss 'arbeitet' sein!
      writeFileSync(
        transcriptPath,
        `${JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 1, tool_calls: [{ name: 'write_file', args: { Path: '"c:/x/bau.mjs"' } }] })}\n`,
      );

      const vorMembers = sha256(membersPath);
      const vorBoard = sha256(boardPath);
      const vorTranscript = sha256(transcriptPath);

      const quelle = erstelleAntigravityQuelle({ appDataDir: tempAppData });
      const ueberWorker = quelle.leseZustand({ conversationId: workerId });

      assert.equal(ueberWorker.aktiv, true);
      assert.equal(ueberWorker.schwarm.titel, 'Test-Schwarm');
      const bauer = ueberWorker.helfer.find((h) => h.id === 'bauer');
      assert.equal(bauer.zustand, 'arbeitet');
      assert.equal(bauer.aktivitaet, 'Schreibt bau.mjs');

      // Unbekannte Konversation -> Leer-Zustand
      const unbekannt = quelle.leseZustand({ conversationId: 'cccccccc-1111-2222-3333-444444444444' });
      assert.equal(unbekannt.aktiv, false);

      // Dateien wurden nicht verändert (nur lesen!)
      assert.equal(sha256(membersPath), vorMembers);
      assert.equal(sha256(boardPath), vorBoard);
      assert.equal(sha256(transcriptPath), vorTranscript);
    } finally {
      rmSync(tempAppData, { recursive: true, force: true });
    }
  });

  it('Quellcode von Server und Quellen enthält keine Schreibfunktionen auf node:fs', () => {
    const dateien = [
      join(ROOT, 'sidecars', 'hail-mary', 'main.mjs'),
      join(ROOT, 'sidecars', 'hail-mary', 'quellen', 'antigravity.mjs'),
      join(ROOT, 'sidecars', 'hail-mary', 'quellen', 'beispiel.mjs'),
      join(ROOT, 'vorschau.mjs'),
    ];
    const verboten = /\b(writeFileSync|writeFile|appendFileSync|appendFile|rmSync|rm|unlinkSync|unlink|mkdirSync|mkdir|renameSync|rename|copyFileSync|copyFile|createWriteStream)\b/;
    for (const pfad of dateien) {
      const text = readFileSync(pfad, 'utf-8');
      assert.equal(verboten.test(text), false, `Schreibfunktion gefunden in ${pfad}`);
    }
  });
});

describe('findeAuftrag', () => {
  it('nimmt den letzten Auftrag des Nutzers und nur dessen Text', () => {
    const zeile = (step_index, type, content) => JSON.stringify({ step_index, type, content });
    const zeilen = [
      zeile(0, 'USER_INPUT', '<USER_REQUEST>\nerster\n</USER_REQUEST>'),
      zeile(4, 'USER_INPUT', '<USER_REQUEST>\nzweiter\nAuftrag\n</USER_REQUEST><ZUSATZ>geheim</ZUSATZ>'),
      zeile(5, 'PLANNER_RESPONSE', 'ok'),
      '{kaputt',
    ];
    assert.deepEqual(findeAuftrag(zeilen), { schritt: 4, textKurz: 'zweiter Auftrag' });
    assert.equal(findeAuftrag([zeile(1, 'GENERIC', 'x')]), null);
  });
});

describe('erstelleAuftragsWaechter', () => {
  it('meldet nur wirklich neue Aufträge, auch wenn vorher keiner sichtbar war', () => {
    const neu = erstelleAuftragsWaechter();
    const sieh = (id, schritt) => neu({ schwarm: { id }, auftrag: schritt === null ? null : { schritt } });
    assert.equal(sieh('a', null), false);
    assert.equal(sieh('a', 40), true);
    assert.equal(sieh('a', 40), false);
    assert.equal(sieh('a', null), false); // aus dem Protokoll-Ende gerutscht
    assert.equal(sieh('a', 40), false);
    assert.equal(sieh('a', 90), true);
    assert.equal(sieh('b', 95), false); // anderer Schwarm
  });
});

describe('findeSubagenten', () => {
  it('ordnet Rolle und Gespräch richtig zu und lässt alte Fertige weg', () => {
    const z = (step_index, type, mehr) => JSON.stringify({ step_index, type, ...mehr });
    const start = (rolle) => ({ name: 'invoke_subagent', args: { Role: JSON.stringify(rolle), Prompt: '"geheim"' } });
    const zeilen = [
      z(1, 'PLANNER_RESPONSE', { tool_calls: [start('Agent 1 Alt')] }),
      z(2, 'GENERIC', { content: '{ "conversationId": "alt" }' }),
      z(3, 'USER_INPUT', { content: 'neu' }),
      z(4, 'PLANNER_RESPONSE', { tool_calls: [{ name: 'update_steps', args: {} }, start('Agent 2 - Bilder'), start('Prüfer')] }),
      z(5, 'GENERIC', { content: 'OK' }),
      z(6, 'GENERIC', { content: '{ "conversationId": "b" }' }),
      z(7, 'GENERIC', { content: '{ "conversationId": "c" }' }),
    ];
    const stand = { alt: { idle: true }, b: { idle: true, activity: 'x' }, c: { idle: false, activity: 'Liest a.md' } };
    assert.deepEqual(findeSubagenten(zeilen, (id) => stand[id]), [
      { id: 'c', name: 'Prüfer', zustand: 'arbeitet', aktivitaet: 'Liest a.md' },
      { id: 'b', name: 'Bilder', zustand: 'fertig', aktivitaet: 'x' },
    ]);
  });
});

describe('Befehle der Hauptsitzung', () => {
  it('nimmt nur Nachrichten des Koordinators an Helfer', () => {
    const membersData = { members: { coordinator: { role: 'coordinator' }, bauer: { role: 'worker' } } };
    const boardEntries = [
      { seq: 1, agent: 'coordinator', kind: 'brief', text: '@bauer Du bist der Bauer.\nAufgabe: Haus bauen' },
      { seq: 2, agent: 'bauer', text: '@coordinator [done] fertig' },
      { seq: 3, agent: 'coordinator', text: '@all Pause machen' },
      { seq: 4, agent: 'coordinator', text: '[done] alles fertig' },
    ];
    assert.deepEqual(baueZustandAusDateien({ swarmId: 's', membersData, boardEntries }).befehle, [
      { seq: 1, an: 'bauer', textKurz: 'Haus bauen' },
      { seq: 3, an: null, textKurz: 'Pause machen' },
    ]);
  });

  it('meldet jeden Befehl genau einmal und beim ersten Blick keinen', () => {
    const neu = erstelleBefehlsWaechter();
    const sieh = (id, ...seqs) => neu({ schwarm: { id }, befehle: seqs.map((seq) => ({ seq })) }).map((b) => b.seq);
    assert.deepEqual(sieh('a', 1, 2), []);
    assert.deepEqual(sieh('a', 1, 2, 5, 6), [5, 6]);
    assert.deepEqual(sieh('a', 1, 2, 5, 6), []);
    assert.deepEqual(sieh('a', 1), []); // Beispiel-Ablauf beginnt von vorn
    assert.deepEqual(sieh('a', 1, 2), [2]);
    assert.deepEqual(sieh('b', 1, 2), [1, 2]); // neuer Schwarm, während man zuschaut
  });
});
