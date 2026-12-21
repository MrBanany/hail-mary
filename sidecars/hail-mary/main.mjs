/**
 * Hail-Mary-Server (strikt nur lesen, hört nur auf 127.0.0.1).
 *
 * Läuft sowohl als Antigravity-Sidecar (mit sidecar_sdk) als auch
 * eigenständig ohne Antigravity (node:http auf 127.0.0.1).
 */
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { erstelleQuelle as erstelleAntigravityQuelle } from './quellen/antigravity.mjs';
import { erstelleQuelle as erstelleBeispielQuelle } from './quellen/beispiel.mjs';
import { erstelleQuelle as erstelleClaudeQuelle } from './quellen/claude.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const STANDARD_PUBLIC_DIR = join(__dirname, 'public');

const STATISCHE_DATEIEN = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/hail-mary.js': ['hail-mary.js', 'application/javascript; charset=utf-8'],
};

const SICHERHEITS_HEADER = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

function leseStatischeDatei(publicDir, relPfad) {
  const vollPfad = join(publicDir, relPfad);
  if (!existsSync(vollPfad)) return null;
  try {
    return readFileSync(vollPfad);
  } catch {
    return null;
  }
}

function istLeerFlag(val) {
  return val === '1' || val === 'true' || val === true;
}

/**
 * Erstellt einen lokalen HTTP-Server (immer 127.0.0.1, nur GET).
 */
export function erstelleServer({
  quelle = null,
  port = 4711,
  publicDir = STANDARD_PUBLIC_DIR,
} = {}) {
  const aktiveQuelle = quelle || erstelleAntigravityQuelle();
  const host = '127.0.0.1';
  const resolvedPublic = resolve(publicDir);

  let letzterAbruf = Date.now();
  const server = createServer(async (req, res) => {
    letzterAbruf = Date.now();
    // Fremde Webseiten sollen die Daten nicht über einen umgebogenen Namen lesen können
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) {
      res.writeHead(403, SICHERHEITS_HEADER);
      res.end();
      return;
    }
    const method = (req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, {
        ...SICHERHEITS_HEADER,
        'Content-Type': 'application/json; charset=utf-8',
        Allow: 'GET, HEAD',
      });
      res.end(JSON.stringify({ fehler: 'Nur GET erlaubt (Nur-Lesen-Modus).' }));
      return;
    }

    const url = new URL(req.url || '/', `http://${host}`);
    const pfad = url.pathname;

    if (pfad === '/api/gesund') {
      const body = JSON.stringify({
        ok: true,
        quelle: aktiveQuelle.name,
        zeitstempel: Date.now(),
      });
      res.writeHead(200, {
        ...SICHERHEITS_HEADER,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(method === 'HEAD' ? undefined : body);
      return;
    }

    if (pfad === '/api/zustand') {
      try {
        const zustand = await aktiveQuelle.leseZustand({
          conversationId: url.searchParams.get('conversationId') || '',
          leer: istLeerFlag(url.searchParams.get('leer')),
          phase: url.searchParams.get('phase'),
        });
        const body = JSON.stringify(zustand);
        res.writeHead(200, {
          ...SICHERHEITS_HEADER,
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(method === 'HEAD' ? undefined : body);
      } catch (err) {
        res.writeHead(500, {
          ...SICHERHEITS_HEADER,
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(JSON.stringify({ fehler: String(err?.message || 'Interner Fehler') }));
      }
      return;
    }

    // Die Brücke gibt es nur in Antigravity, in der Vorschau bleibt sie leer.
    if (pfad === '/preload.js') {
      res.writeHead(200, { ...SICHERHEITS_HEADER, 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end();
      return;
    }

    const eintrag = STATISCHE_DATEIEN[pfad];
    if (eintrag) {
      const [relDatei, contentType] = eintrag;
      const inhalt = leseStatischeDatei(resolvedPublic, relDatei);
      if (inhalt !== null) {
        res.writeHead(200, {
          ...SICHERHEITS_HEADER,
          'Content-Type': contentType,
          'Cache-Control': 'no-store',
        });
        res.end(method === 'HEAD' ? undefined : inhalt);
        return;
      }
    }

    res.writeHead(404, {
      ...SICHERHEITS_HEADER,
      'Content-Type': 'text/plain; charset=utf-8',
    });
    res.end(method === 'HEAD' ? undefined : 'Nicht gefunden');
  });

  let gebundenerPort = port;

  return {
    host,
    get letzterAbruf() {
      return letzterAbruf;
    },
    get port() {
      return gebundenerPort;
    },
    get url() {
      return `http://${host}:${gebundenerPort}`;
    },
    start() {
      return new Promise((resolveStart, rejectStart) => {
        server.once('error', rejectStart);
        server.listen(port, host, () => {
          server.off('error', rejectStart);
          const addr = server.address();
          if (addr && typeof addr === 'object') {
            gebundenerPort = addr.port;
          }
          resolveStart({ host, port: gebundenerPort, url: `http://${host}:${gebundenerPort}` });
        });
      });
    },
    stop() {
      return new Promise((resolveStop) => {
        try { aktiveQuelle.stoppe?.(); } catch {}
        server.close(() => resolveStop());
      });
    },
  };
}

async function starteAlsSidecarOderStandalone() {
  const quelleTyp = (process.env.HAIL_MARY_QUELLE || 'antigravity').toLowerCase();
  const quelle = ({ beispiel: erstelleBeispielQuelle, claude: erstelleClaudeQuelle }[quelleTyp] || erstelleAntigravityQuelle)();

  // Prüfe, ob wir in Antigravity mit sidecar_sdk laufen
  let sidecarSdk = null;
  try {
    sidecarSdk = await import('sidecar_sdk');
  } catch {
    sidecarSdk = null;
  }

  if (sidecarSdk?.SidecarApp && sidecarSdk?.Response) {
    const { SidecarApp, Response } = sidecarSdk;
    const app = new SidecarApp();

    app.page('/', () => {
      const html = leseStatischeDatei(STANDARD_PUBLIC_DIR, 'index.html');
      return html ? html.toString('utf-8') : '<!doctype html><title>Hail Mary</title>';
    });

    for (const [route, [relDatei, contentType]] of Object.entries(STATISCHE_DATEIEN)) {
      if (route === '/') continue;
      app.api(route, () => {
        const data = leseStatischeDatei(STANDARD_PUBLIC_DIR, relDatei);
        if (data === null) return new Response('Nicht gefunden', { status: 404 });
        return new Response(data, { contentType });
      }, 'GET');
    }

    app.api('/api/gesund', () => ({
      ok: true,
      quelle: quelle.name,
      zeitstempel: Date.now(),
    }), 'GET');

    app.api('/api/zustand', async (data) => {
      const conv = data?.conversationId || app.config?.conversationId || '';
      return quelle.leseZustand({
        conversationId: conv,
        leer: istLeerFlag(data?.leer),
        phase: data?.phase ?? null,
      });
    }, 'GET');

    app.run();
    return;
  }

  // Standalone ohne Antigravity (nur 127.0.0.1)
  const port = Number(process.env.PORT || process.env.ANTIGRAVITY_SIDECAR_WEB_PORT || 4711);
  const srv = erstelleServer({ quelle, port });
  const info = await srv.start();
  console.log(`[hail-mary] Läuft lokal auf ${info.url} (Quelle: ${quelle.name}, nur lesen)`);

  const beenden = async () => {
    await srv.stop();
    process.exit(0);
  };
  process.on('SIGINT', beenden);
  // Vom Skill gestartet: Schaut eine Weile keiner mehr zu, beendet er sich selbst
  const ruheMs = Number(process.env.HAIL_MARY_RUHE_MIN) * 60000;
  if (ruheMs > 0) setInterval(() => Date.now() - srv.letzterAbruf > ruheMs && beenden(), 60000);
  process.on('SIGTERM', beenden);
}

const istDirektAufgerufen = process.argv[1]
  && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (istDirektAufgerufen) {
  starteAlsSidecarOderStandalone().catch((err) => {
    console.error('[hail-mary] Start fehlgeschlagen:', err);
    process.exit(1);
  });
}
