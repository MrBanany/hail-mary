/**
 * Startet Hail Mary als lokale Vorschau ohne Antigravity.
 * Nutzt die Beispieldaten aus testdaten/ und spielt einen lebendigen Ablauf durch.
 *
 * Aufruf:
 *   node vorschau.mjs
 *   node vorschau.mjs --port=4711
 *   node vorschau.mjs --agenten=8,14,24,40   (Schiff wächst mit jeder Phase)
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { erstelleServer } from './sidecars/hail-mary/main.mjs';
import { erstelleQuelle } from './sidecars/hail-mary/quellen/beispiel.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

function lesePort() {
  for (const arg of process.argv.slice(2)) {
    const m = /^--port=(\d+)$/.exec(arg);
    if (m) return Number(m[1]);
  }
  const envPort = Number(process.env.PORT);
  return Number.isInteger(envPort) && envPort >= 0 ? envPort : 4711;
}

const port = lesePort();
const agenten = process.argv.find((a) => a.startsWith('--agenten='))?.slice(10).split(',').map(Number);
const quelle = erstelleQuelle({ testdatenDir: join(__dirname, 'testdaten'), agenten });
const server = erstelleServer({ quelle, port });

const info = await server.start();
console.log(`Hail-Mary-Vorschau läuft lokal auf ${info.url}`);
console.log(`Leer-Zustand prüfen: ${info.url}/?leer=1`);
console.log('Beenden mit Strg+C.');

const beenden = async () => {
  await server.stop();
  process.exit(0);
};
process.on('SIGINT', beenden);
process.on('SIGTERM', beenden);
