import { it } from 'node:test';
import assert from 'node:assert/strict';
import { erstelleStufen, erstelleTempoRegler } from '../sidecars/hail-mary/public/tempo.mjs';

it('spart bei Ruckeln stufenweise und erholt sich danach mit Geduld', () => {
  const regler = erstelleTempoRegler(erstelleStufen(1.5));
  let stufe = { aufloesung: 1.5, spar: 0 };
  const lauf = (ms, bilder) => { for (let i = 0; i < bilder; i += 1) stufe = regler(ms) ?? stufe; };
  lauf(16.7, 600);
  lauf(1000, 100); // verdeckt: 1 Bild pro Sekunde darf nicht als schwacher PC zählen
  assert.deepEqual(stufe, { aufloesung: 1.5, spar: 0 });
  lauf(60, 30);
  assert.equal(stufe.aufloesung, 1.5); // ein kurzer Ruckler ändert nichts
  lauf(16.7, 30);
  lauf(60, 60);
  assert.deepEqual(stufe, { aufloesung: 1, spar: 0 });
  lauf(60, 200);
  assert.deepEqual(stufe, { aufloesung: 0.75, spar: 2 });
  lauf(2000, 100); // verdecktes Fenster ändert nichts
  assert.equal(stufe.spar, 2);
  lauf(16.7, 600); // nach 10 Sekunden noch nicht zurück, sonst flackert es hin und her
  assert.equal(stufe.spar, 2);
  lauf(16.7, 20000);
  assert.deepEqual(stufe, { aufloesung: 1.5, spar: 0 });
});
