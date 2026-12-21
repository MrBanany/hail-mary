/**
 * Startet Hail Mary für Claude Code im Hintergrund und nennt die Adresse (für den Skill /hail-mary).
 * Läuft er schon, wird er weiter benutzt. Ohne Zuschauer beendet er sich nach 30 Minuten selbst.
 *
 * Aufruf: node starten.mjs [sitzungs-id], ohne Kennung zeigt es alle Sitzungen
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PORT = 4717;
const adresse = `http://127.0.0.1:${PORT}`;

async function laeuft() {
  try {
    const antwort = await fetch(`${adresse}/api/gesund`, { signal: AbortSignal.timeout(1500) });
    return (await antwort.json()).quelle === 'claude-code';
  } catch {
    return false;
  }
}

if (!(await laeuft())) {
  spawn(process.execPath, [fileURLToPath(new URL('./sidecars/hail-mary/main.mjs', import.meta.url))], {
    env: { ...process.env, HAIL_MARY_QUELLE: 'claude', HAIL_MARY_RUHE_MIN: '30', PORT: String(PORT) },
    detached: true,
    windowsHide: true,
    stdio: 'ignore',
  }).unref();
  for (let i = 0; i < 20 && !(await laeuft()); i += 1) await new Promise((r) => setTimeout(r, 250));
}
if (!(await laeuft())) {
  console.error(`Hail Mary startet nicht. Vielleicht benutzt ein anderes Programm Port ${PORT}.`);
  process.exit(1);
}
const id = /^[0-9a-f-]{8,}$/i.test(process.argv[2] || '') ? process.argv[2] : '';
console.log(`${adresse}/${id ? `?conversationId=${id}` : ''}`);
