import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { erstelleServer } from '../sidecars/hail-mary/main.mjs';
import { erstelleQuelle } from '../sidecars/hail-mary/quellen/beispiel.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

describe('Hail-Mary-Server (127.0.0.1, nur lesen)', () => {
  const quelle = erstelleQuelle({ testdatenDir: join(ROOT, 'testdaten'), phaseIndex: 0 });
  const server = erstelleServer({ quelle, port: 0 });
  let baseUrl = '';

  after(async () => {
    await server.stop();
  });

  it('startet nur auf 127.0.0.1 und liefert /api/gesund, /api/zustand und lokales Three.js', async () => {
    const info = await server.start();
    baseUrl = info.url;
    assert.equal(info.host, '127.0.0.1');
    assert.ok(info.port > 0);

    const gesundRes = await fetch(`${baseUrl}/api/gesund`);
    assert.equal(gesundRes.status, 200);
    const gesund = await gesundRes.json();
    assert.equal(gesund.ok, true);
    assert.equal(gesund.quelle, 'beispiel');

    const zustandRes = await fetch(`${baseUrl}/api/zustand`);
    assert.equal(zustandRes.status, 200);
    const zustand = await zustandRes.json();
    assert.equal(zustand.aktiv, true);
    assert.equal(zustand.helfer.length, 8);

    const leerRes = await fetch(`${baseUrl}/api/zustand?leer=1`);
    assert.equal(leerRes.status, 200);
    const leer = await leerRes.json();
    assert.equal(leer.aktiv, false);
    assert.equal(leer.leerText, 'Tippe /swarm, dann geht es los.');

    // Antigravity lässt nur normale Skripte durch, keine Module.
    const seite = await (await fetch(`${baseUrl}/`)).text();
    assert.doesNotMatch(seite, /type="module"/);
    for (const [, pfad] of seite.matchAll(/<script src="([^"]+)"/g)) {
      const res = await fetch(baseUrl + pfad);
      assert.equal(res.status, 200, pfad);
      assert.match(res.headers.get('content-type') || '', /javascript/);
    }
  });

  it('lehnt schreibende HTTP-Methoden (POST, PUT, DELETE) strikt mit 405 ab', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const res = await fetch(`${baseUrl}/api/zustand`, { method });
      assert.equal(res.status, 405, `Methode ${method} muss 405 liefern`);
    }
  });

  it('liefert 404 für unbekannte Pfade', async () => {
    const res = await fetch(`${baseUrl}/gibts-nicht`);
    assert.equal(res.status, 404);
  });
});
