# Schnittstellen für den Hail Mary

Dieses Dokument legt das KI-unabhängige Datenformat, die HTTP-Endpunkte, die Quellen-Schnittstelle und die JS-Schnittstellen zwischen `app.mjs`, `bau.mjs` und `wesen.mjs` fest.

---

## 1. Grundregeln

- **Nur lesen**: Keine Quelle schreibt in Swarm-Daten oder steuert Helfer.
- **Nur lokal**: Der Server hört ausschließlich auf `127.0.0.1`.
- **Nur reiner Text**: Alle Texte (Titel, Aufgaben, Pinnwand-Nachrichten) sind reiner Text, niemals HTML. Das Frontend nutzt ausschließlich `textContent`.
- **Keine externen URLs zur Laufzeit**: Three.js liegt lokal unter `public/vendor/three.module.min.js`.
- **Obergrenze**: Maximal **20 Helfer** im Zustand (priorisiert: Koordinator, arbeitend, fertig, wartend, gestoppt).

---

## 2. Zustands-Zuordnung (`antigravity.mjs`)

So bestimmt `quellen/antigravity.mjs` den Zustand:

| Eingabe aus `members.json` / Transcript / `board.jsonl` | Zustand im Hail Mary |
|---|---|
| `killed === true` oder `desired_state === "KILLED"` oder `phase === "KILLED"` / `"STOPPED"` / `"FAILED"` | `gestoppt` |
| `phase === "DONE"` / `"COMPLETED"` / `"FINISHED"` | `fertig` |
| Nicht gestoppt, aktuell wartend (`tr.idle === true`, oder ohne Transcript `wake_mode` ist `"mentions"` / `"anything"`), **und** letzter eigener Pinnwand-Eintrag enthält `[done]` | `fertig` |
| Nicht gestoppt, `tr.idle === false` (inkl. laufendem Hintergrund-Befehl), oder ohne Transcript `wake_mode === "working"` (oder leer) | `arbeitet` |
| Nicht gestoppt, `tr.idle === true`, oder ohne Transcript `wake_mode === "mentions"` oder `"anything"` | `wartet` |

Erlaubte Werte für `zustand` sind immer genau diese vier Strings:
`"arbeitet" | "wartet" | "fertig" | "gestoppt"`.

---

## 3. KI-unabhängiges Datenformat (`GET /api/zustand`)

```json
{
  "quelle": "antigravity",
  "aktiv": true,
  "leerText": "Tippe /swarm, dann geht es los.",
  "zeitstempel": 1766325367000,
  "schwarm": {
    "id": "00000000-0000-4000-8000-000000000001",
    "titel": "Spielideen sammeln",
    "ziel": "Fünf Themen recherchieren, Quellen prüfen und Übersicht anlegen."
  },
  "gruppen": [
    {
      "id": "t-klang-einstieg",
      "titel": "Klang und Spieler-Einstieg",
      "ziel": "Lücken bei Sounds und den ersten 5 Minuten schließen.",
      "helferIds": ["klang", "neulinge"]
    }
  ],
  "helfer": [
    {
      "id": "klang",
      "name": "klang",
      "rolle": "helfer",
      "gruppeId": "t-klang-einstieg",
      "aufgabeKurz": "Freie Sounds und Lizenzen prüfen",
      "aufgabeVoll": "Freie Sounds, Musik und Roblox-Lizenzen prüfen",
      "aktivitaet": "",
      "modell": "gemini-4-neon-medium",
      "zustand": "fertig",
      "arbeitsArt": "tippen",
      "letzteNachrichten": [
        {
          "seq": 8,
          "absender": "klang",
          "text": "@pruefer [done] Schwarm-Klang.md ist fertig (74 Zeilen). Bitte Quellen prüfen.",
          "zeit": "2026-12-21 13:56:07"
        }
      ]
    }
  ],
  "nachrichten": [
    {
      "seq": 8,
      "absender": "klang",
      "text": "@pruefer [done] Schwarm-Klang.md ist fertig (74 Zeilen). Bitte Quellen prüfen.",
      "zeit": "2026-12-21 13:56:07"
    }
  ],
  "ereignis": {
    "seq": 8,
    "typ": "pinnwand",
    "helferId": "klang",
    "textKurz": "Schwarm-Klang.md ist fertig (74 Zeilen)."
  }
}
```

### Felder im Detail

- `quelle`: `"antigravity" | "beispiel"` (später z. B. `"claude-code"`).
- `aktiv`: `true`, wenn ein Swarm läuft; `false` im Leer-Zustand.
- `leerText`: Immer `"Tippe /swarm, dann geht es los."`.
- `schwarm`: `null` wenn `aktiv === false`.
- `gruppen`: Liste der Aufgabengruppen (aus `plan.json` `threads`, oder eine Fallback-Gruppe `"allgemein"`, falls kein `plan.json` existiert).
- `helfer[]`:
  - `id`: eindeutiger Schlüssel (z. B. Roster-Name).
  - `name`: Anzeigename (reiner Text).
  - `rolle`: `"koordinator" | "helfer" | "beobachter"`.
  - `gruppeId`: ID einer Gruppe aus `gruppen`, oder `null` (z. B. beim Koordinator).
  - `aufgabeKurz`: max. ~42 Zeichen für das schwebende Label.
  - `aufgabeVoll`: volle Aufgabenbeschreibung für die Detail-Ansicht.
  - `aktivitaet`: aktuelle Aktion aus Transcript (z. B. `"Edit app.mjs"`) oder `""`.
  - `modell`: Modellname (z. B. `"gemini-4-neon-medium"`) oder `""`.
  - `zustand`: `"arbeitet" | "wartet" | "fertig" | "gestoppt"`.
  - `arbeitsArt`: `"haemmern" | "tippen" | "tragen"` (Hinweis für die Arbeits-Animation).
  - `letzteNachrichten`: bis zu 5 neueste Pinnwand-Einträge von diesem Helfer oder an ihn (`@name`), neueste zuerst.
- `nachrichten`: bis zu 20 neueste Pinnwand-Einträge des Swarms (älteste zuerst, aufsteigend nach `seq`).
- `ereignis`: letzter Pinnwand-Vorfall `{ seq, typ: "pinnwand", helferId, textKurz }` oder `null`. Wenn sich `ereignis.seq` erhöht, schickt `app.mjs` das passende Wesen zur Pinnwand-Höhle.

### Leer-Zustand (`aktiv: false`)

```json
{
  "quelle": "antigravity",
  "aktiv": false,
  "leerText": "Tippe /swarm, dann geht es los.",
  "zeitstempel": 1766325367000,
  "schwarm": null,
  "gruppen": [],
  "helfer": [],
  "nachrichten": [],
  "ereignis": null
}
```

Wenn `aktiv === false`, zeigt `app.mjs` einen ruhigen Bau mit einem schlafenden Steinwesen in der Schlafhöhle und dem Text aus `leerText`.

---

## 4. HTTP-Endpunkte (`main.mjs`)

Alle Endpunkte sind nur `GET`, laufen nur auf `127.0.0.1`:

- `GET /` → `public/index.html`
- `GET /style.css` → `public/style.css`
- `GET /app.mjs` → `public/app.mjs`
- `GET /bau.mjs` → `public/bau.mjs`
- `GET /wesen.mjs` → `public/wesen.mjs`
- `GET /schiff.mjs` → `public/schiff.mjs`
- `GET /einrichtung.mjs` → `public/einrichtung.mjs`
- `GET /licht.mjs` → `public/licht.mjs`
- `GET /vendor/three.module.min.js` → `public/vendor/three.module.min.js`
- `GET /vendor/three.core.js` → `public/vendor/three.core.js`
- `GET /api/zustand` → JSON im Format aus Abschnitt 3.
  - Optional `?conversationId=<id>`: wählt in Antigravity die Konversation (sonst Standard aus Sidecar-Config / neuestem lokalen Swarm).
  - Optional `?leer=1`: liefert den Leer-Zustand (`aktiv: false`), hilfreich für Tests und Screenshots.
- `GET /api/gesund` → `{ "ok": true, "quelle": "...", "zeitstempel": 1234567890 }`.

---

## 5. Quellen-Schnittstelle (`quellen/*.mjs`)

Jede Datenquelle (jetzt `antigravity.mjs`, `beispiel.mjs`; später z. B. `claude-code.mjs`) exportiert:

```js
export function erstelleQuelle(optionen = {}) {
  return {
    name: '...',
    leseZustand({ conversationId = '', leer = false } = {}) {
      // gibt Zustand-Objekt nach Abschnitt 3 zurück (synchron oder Promise)
    },
    stoppe() {},
  };
}
```

---

## 6. JS-Schnittstellen im Browser

Alle Browser-Module importieren Three.js lokal:

```js
import * as THREE from './vendor/three.module.min.js';
```

### 6.1 `bau.mjs` (`@hoehlenbauer`)

```js
export function erstelleBau(scene, camera, domElement, optionen = {})
```

Rückgabe-Objekt `bau`:

- `aktualisiereLayout(gruppen)`
  - `gruppen`: Array aus `daten.gruppen` (`[{ id, titel, ziel, helferIds }]`).
  - Baut/aktualisiert die Kammern dynamisch:
    - Feste Kammern (Code-IDs bleiben stabil; UI-Bezeichnung in Klammern): `"koordinator"` (Kommandoraum in der Mitte), `"schlafhoehle"` (Schlafraum mit Kojen für Wartende/Schlafende), `"pinnwand"` (Pinnwand-Raum).
    - Gruppen-Kammern: eine Kammer pro `gruppe.id`.
  - Gibt ein Verzeichnis der Kammern zurück: `Map<string, { id, titel, mittelpunkt: { x, y, z } }>`.
- `holeAnker(kammerId, slotIndex = 0)` → `{ x, y, z }`
  - Liefert eine feste Standposition am Boden der Kammer `kammerId` für Platz `slotIndex` (`0, 1, 2, ...`).
- `haengeZettelAuf(eintrag)`
  - `eintrag`: `{ seq, absender, textKurz }`. Hängt einen sichtbaren kleinen Zettel an die Pinnwand in der Pinnwand-Höhle (idempotent pro `seq`).
- `fokussierePunkt(pos)`
  - Fährt die Kamera sanft zu `{ x, y, z }` (zoomt moderat heran).
- `zeigeAlles()`
  - Fährt die Kamera sanft zurück zur Gesamtansicht des Baus.
- `anpassenGroesse(breite, hoehe)`
  - Passt Kamera-Ausschnitt/Zoom-Grenzen an die Fenstergröße an (inkl. schmal 450px).
- `aktualisiere(dt, zeit, reduziert)`
  - `dt`: Sekunden seit letztem Frame (gedeckelt), `zeit`: Gesamtzeit in Sekunden, `reduziert`: Boolean (`prefers-reduced-motion`).
- `entsorge()`
  - Räumt Event-Listener und Ressourcen auf.

Kamera-Bedienung (in `bau.mjs` auf `domElement`):
- Mausrad: sanft zoomen.
- Ziehen mit gedrückter Maustaste: Ansicht verschieben (Pan).
- Doppelklick: `zeigeAlles()`.
- Kurzer Klick (ohne Drag) bleibt frei für die Wesen-Auswahl in `app.mjs`.

### 6.2 `wesen.mjs` (`@gestalter`)

```js
export function erstelleWesen(daten)
```

`daten`: `{ id, name, rolle, zustand, arbeitsArt }` (kann das komplette `helfer`-Objekt aus `/api/zustand` sein).

Rückgabe-Objekt `wesen`:

- `id`: String (`daten.id`).
- `gruppe`: `THREE.Group` — Wurzel-Objekt für `scene.add(wesen.gruppe)`. Alle klickbaren Meshes darunter (oder `gruppe`) tragen `userData.helferId = daten.id`.
- `setzePosition(pos)` — setzt das Wesen direkt auf `{ x, y, z }` (Bodenkontakt bei `y`).
- `starteAuftauchen(zielPos)` — lässt das Wesen bei `zielPos` aus dem Boden krabbeln.
- `setzeZustand(zustand, arbeitsArt)` — setzt `"arbeitet" | "wartet" | "fertig" | "gestoppt"` und `"haemmern" | "tippen" | "tragen"`.
- `laufePfad(wegpunkte, onAngekommen)` — läuft mit 5 abwechselnden Beinen (ohne Rutschen) entlang `wegpunkte` und ruft optional `onAngekommen()` auf.
- `setzeZettel(sichtbar)` — zeigt/versteckt einen kleinen Zettel, den das Wesen zur Pinnwand trägt.
- `spieleZettelAufhaengen(onFertig)` — kurze Aufhäng-Bewegung an der Pinnwand, ruft danach `onFertig()` auf.
- `setzeHervorgehoben(aktiv)` — dezente visuelle Hervorhebung, wenn ausgewählt.
- `holeKopfPosition(zielVektor)` → `THREE.Vector3` — Weltposition direkt über dem Wesen (für das 2D-Namenslabel in `app.mjs`).
- `aktualisiere(dt, zeit, reduziert)` — animiert Laufen, Arbeiten, Schlafen/Atmen, Jubeln, Auftauchen.
- `entsorge()` — gibt Geometrien und Materialien frei.

### 6.3 Zusammenspiel in `app.mjs` (`@zusammenbauer`)

1. Pollt `/api/zustand` (z. B. alle 1500 ms, pausiert wenn `document.hidden`).
2. Render-Loop mit höchstens etwa **75 FPS**, pausiert wenn `document.hidden`, beachtet `prefers-reduced-motion`.
3. Bei `aktiv === false`: `bau.aktualisiereLayout([])`, genau ein ruhiges schlafendes Wesen in `"schlafhoehle"`, Banner mit `daten.leerText`.
4. Bei `aktiv === true`:
   - `bau.aktualisiereLayout(daten.gruppen)`.
   - Zielkammer pro Helfer:
     - `zustand === "wartet"` oder `"gestoppt"` → `"schlafhoehle"` (Koordinator darf bei `"wartet"` auch in `"koordinator"` bleiben oder schlafen — Empfehlung: Koordinator bleibt in `"koordinator"`, alle anderen Wartenden gehen in `"schlafhoehle"`).
     - `rolle === "koordinator"` → `"koordinator"`.
     - sonst → `helfer.gruppeId` (Fallback `"koordinator"`).
   - Neue Helfer starten mit `starteAuftauchen(zielPos)`.
   - Wenn `ereignis && ereignis.typ === "pinnwand"` eine neue `seq` hat: passendes Wesen spielt an seinem Platz `spieleZettelAufhaengen`, danach `bau.haengeZettelAuf(ereignis)`.
   - Raumwechsel: `wechslePlatz(pos)` (Ab- und Auftauchen). Zwischen Räumen läuft niemand, sonst ginge es durch Fels und andere Wesen.
   - Steigt `auftrag.schritt` (`auftrag: { schritt, textKurz } | null`): `bau.werfeKapsel(ziel, angekommen)`, danach liest der Koordinator 8 s lang vor.
   - `befehle: [{ seq, an, textKurz }]`: Nachrichten des Koordinators, die mit `@name` beginnen. Neue `seq` → Kapsel direkt zu `an` (`null` = an alle, geht an den Koordinator). Der Empfänger spielt `spieleEinlage('fangen')` und liest vor.
   - Klick (Raycasting auf `wesen.gruppe`): `bau.fokussierePunkt(...)`, `wesen.setzeHervorgehoben(true)`, Detail-Karte mit `textContent` befüllen.
