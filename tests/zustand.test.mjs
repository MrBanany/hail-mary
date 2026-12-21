import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  bestimmeZustand,
  fasseTranscriptZeilenZusammen,
  turnEndedAusZeilen,
} from '../sidecars/hail-mary/quellen/antigravity.mjs';

describe('Zustands-Zuordnung aus phase, wake_mode, killed, Transcript und [done]', () => {
  it('gestoppt bei killed=true, desired_state=KILLED oder gestoppter phase', () => {
    assert.equal(bestimmeZustand({ phase: 'RUNNING', wake_mode: 'working', killed: true }), 'gestoppt');
    assert.equal(bestimmeZustand({ phase: 'RUNNING', wake_mode: 'working', desired_state: 'KILLED' }), 'gestoppt');
    assert.equal(bestimmeZustand({ phase: 'KILLED', wake_mode: 'working' }), 'gestoppt');
    assert.equal(bestimmeZustand({ phase: 'STOPPED', wake_mode: 'working' }), 'gestoppt');
    assert.equal(bestimmeZustand({ phase: 'FAILED', wake_mode: 'working' }), 'gestoppt');
    assert.equal(bestimmeZustand({ phase: 'ERROR', wake_mode: 'mentions' }), 'gestoppt');
  });

  it('fertig bei expliziter End-Phase', () => {
    assert.equal(bestimmeZustand({ phase: 'DONE', wake_mode: 'mentions' }), 'fertig');
    assert.equal(bestimmeZustand({ phase: 'COMPLETED', wake_mode: 'mentions' }), 'fertig');
    assert.equal(bestimmeZustand({ phase: 'FINISHED', wake_mode: 'working' }), 'fertig');
  });

  it('Fallback über wake_mode ohne Transcript richtig', () => {
    assert.equal(bestimmeZustand({ phase: 'RUNNING', wake_mode: 'working', killed: false }), 'arbeitet');
    assert.equal(bestimmeZustand({ phase: 'RUNNING', wake_mode: '', killed: false }), 'arbeitet');
    assert.equal(bestimmeZustand({ phase: 'RUNNING', wake_mode: 'mentions', killed: false }), 'wartet');
    assert.equal(bestimmeZustand({ phase: 'RUNNING', wake_mode: 'anything', killed: false }), 'wartet');
  });

  it('wartend + [done]-Post ergibt fertig, aber arbeitend + [done]-Post bleibt arbeitet', () => {
    const donePost = { seq: 8, text: '@pruefer [done] Schwarm-Klang.md ist fertig.' };
    const normalPost = { seq: 9, text: '@pruefer Zwischenstand folgt.' };

    assert.equal(
      bestimmeZustand({ phase: 'RUNNING', wake_mode: 'mentions' }, { letzteNachricht: donePost }),
      'fertig',
    );
    assert.equal(
      bestimmeZustand({ phase: 'RUNNING', wake_mode: 'anything' }, { letzteNachricht: donePost }),
      'fertig',
    );
    assert.equal(
      bestimmeZustand({ phase: 'RUNNING', wake_mode: 'mentions' }, { letzteNachricht: normalPost }),
      'wartet',
    );
    assert.equal(
      bestimmeZustand({ phase: 'RUNNING', wake_mode: 'working' }, { letzteNachricht: donePost }),
      'arbeitet',
    );
  });

  it('Transcript idle überschreibt wake_mode', () => {
    // Geparkt in wake_mode=mentions, aber durch Hintergrundaufgabe/User wieder aktiv (idle=false)
    assert.equal(
      bestimmeZustand(
        { phase: 'RUNNING', wake_mode: 'mentions', killed: false },
        { transcript: { idle: false, activity: 'Liest main.mjs' } },
      ),
      'arbeitet',
    );
    // wake_mode=working, aber Turn ist beendet (idle=true)
    assert.equal(
      bestimmeZustand(
        { phase: 'RUNNING', wake_mode: 'working', killed: false },
        { transcript: { idle: true, activity: '' } },
      ),
      'wartet',
    );
    // wake_mode=working, Turn beendet + [done]-Post -> fertig
    assert.equal(
      bestimmeZustand(
        { phase: 'RUNNING', wake_mode: 'working', killed: false },
        {
          transcript: { idle: true, activity: '' },
          letzteNachricht: { seq: 10, text: '@coordinator [done] alles fertig' },
        },
      ),
      'fertig',
    );
  });

  it('turnEndedAusZeilen & fasseTranscriptZeilenZusammen erkennen swarm_wait, Aktivität und Hintergrundbefehle', () => {
    const parkedLines = [
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        step_index: 1,
        tool_calls: [{ name: 'swarm_wait', args: { since: '7' } }],
      }),
      JSON.stringify({ type: 'GENERIC', step_index: 2, status: 'DONE', content: 'ok' }),
      JSON.stringify({ type: 'SYSTEM_MESSAGE', source: 'SYSTEM_SDK', status: 'DONE', content: '' }),
    ];
    assert.equal(turnEndedAusZeilen(parkedLines), true);
    assert.equal(fasseTranscriptZeilenZusammen(parkedLines).idle, true);

    const activeLines = [
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        step_index: 3,
        tool_calls: [{ name: 'edit_file', args: { Path: '"c:/test/app.mjs"' } }],
      }),
    ];
    assert.equal(turnEndedAusZeilen(activeLines), false);
    const activeSummary = fasseTranscriptZeilenZusammen(activeLines);
    assert.equal(activeSummary.idle, false);
    assert.equal(activeSummary.activity, 'Bearbeitet app.mjs');

    const bgLines = [
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        step_index: 4,
        tool_calls: [
          { name: 'run_command', args: { toolSummary: '"Unit test execution"', IsDaemon: 'false' } },
          { name: 'swarm_wait', args: { since: '8' } },
        ],
      }),
      JSON.stringify({
        type: 'GENERIC',
        step_index: 5,
        status: 'RUNNING',
        content: 'Tool is running as a background task with task id: conv/task-1',
      }),
      JSON.stringify({ type: 'GENERIC', step_index: 6, status: 'DONE', content: 'parked' }),
    ];
    const bgSummary = fasseTranscriptZeilenZusammen(bgLines);
    assert.equal(bgSummary.idle, false);
    assert.equal(bgSummary.activity, 'Unit test execution');
  });
});
