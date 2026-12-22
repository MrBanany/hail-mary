# Schnittstellen für Hail Mary

Dieses Dokument legt das KI-unabhängige Datenformat, die HTTP-Endpunkte, die Quellen-Schnittstelle und die JS-Schnittstellen zwischen `app.mjs`, `bau.mjs` und `wesen.mjs` fest.

---

## 1. Grundregeln

- **Nur lesen**: Keine Quelle schreibt in Swarm-Daten oder steuert Helfer.
- **Nur lokal**: Der Server hört ausschließlich auf `127.0.0.1`.
- **Nur reiner Text**: Alle Texte (Titel, Aufgaben, Pinnwand-Nachrichten) sind reiner Text, niemals HTML. Das Frontend nutzt ausschließlich `textContent`.
- **Keine externen URLs zur Laufzeit**: Three.js liegt unter `public/vendor/` und steckt im Paket `hail-mary.js`.
- **Obergrenze**: Maximal **160 Helfer** im Zustand (priorisiert: Koordinator, arbeitend, fertig, wartend, gestoppt).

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
          "text": "@pruefer [done] Klang ist fertig. Bitte prüfen.",
          "zeit": "2026-12-21 13:56:07"
        }
      ]
    }
  ],
  "nachrichten": [
    {
      "seq": 8,
      "absender": "klang",
      "text": "@pruefer [done] Klang ist fertig. Bitte prüfen.",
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

- `quelle`: `"antigravity" | "claude-code" | "beispiel"`.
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
  - `geschafft`: Texte der eigenen `[done]`-Meldungen.
  - `letzteNachrichten`: bis zu 5 neueste Pinnwand-Einträge von diesem Helfer oder an ihn (`@name`), neueste zuerst.
- `nachrichten`: bis zu 20 neueste Pinnwand-Einträge des Swarms (älteste zuerst, aufsteigend nach `seq`).
- `nachbarn` (nur Claude Code, sonst fehlt es): andere Sitzungen, die gerade arbeiten, höchstens 4 (fertige verschwinden nach 30 Sekunden, stille nach 10 Minuten): `{ id, name, aktivitaet, zustand, funk }`. Sie fliegen als kleine Schiffe nebenher.
- `funk`: ändert sich, wenn eine Sitzung einer anderen etwas schickt. Dann fliegt eine Kapsel.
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
- `GET /hail-mary.js` → `public/hail-mary.js`, das Paket aus allen Modulen (`bauen.ps1`)
- `GET /api/zustand` → JSON im Format aus Abschnitt 3. In Claude Code zeigt die Adresse ohne Kennung jede Sitzung auf diesem PC als eigene Gruppe (die Sitzung selbst und ihre Helfer), ohne `nachbarn` und `auftrag`.
  - Optional `?conversationId=<id>`: wählt in Antigravity die Konversation (sonst Standard aus Sidecar-Config / neuestem lokalen Swarm).
  - Optional `?leer=1`: liefert den Leer-Zustand (`aktiv: false`), hilfreich für Tests und Screenshots.
- `GET /api/gesund` → `{ "ok": true, "quelle": "...", "zeitstempel": 1234567890 }`.

---

## 5. Quellen-Schnittstelle (`quellen/*.mjs`)

Jede Datenquelle (`antigravity.mjs`, `claude.mjs`, `beispiel.mjs`) exportiert:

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
