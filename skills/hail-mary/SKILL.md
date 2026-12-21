---
name: hail-mary
description: Öffnet Hail Mary, die lebendige 3D-Ansicht vom Raumschiff, in dem jeder KI-Helfer als Steinwesen arbeitet. Nutzen bei "/hail-mary", "öffne Hail Mary", "zeig das Schiff" oder "zeig mir die Helfer". Außerdem von selbst öffnen, sobald in einer Aufgabe zwei oder mehr Helfer (Subagenten) gestartet werden.
---

# Hail Mary öffnen

## In Antigravity

Zeige diesen Link, ein Klick öffnet das Schiff im Seitenfenster:

[Hail Mary öffnen](sidecar://hail-mary/hail-mary/)

Läuft noch kein Swarm, sag dazu: Das Schiff ist leer, bis mit `/swarm` einer startet.

## In Claude Code

1. Starten, die Ausgabe ist die Adresse. Läuft es schon, kommt nur die Adresse zurück:

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/starten.mjs"
   ```

   Das Schiff zeigt alle Sitzungen auf diesem PC. Will der Nutzer nur diese eine sehen, häng `"${CLAUDE_SESSION_ID}"` an.

   Fehlt `node`, sag dem Nutzer, dass Node.js gebraucht wird (nodejs.org). Nicht selbst installieren.
2. Hat die App einen Browser-Bereich, die Adresse dort öffnen: `mcp__Claude_Browser__preview_start` mit `url`, danach `mcp__ccd_view__show_pane` mit `pane: "preview"`. Sonst die Adresse als Link geben.
3. Ein kurzer Satz dazu, dann mit der eigentlichen Aufgabe weitermachen.

## Immer

- Es liest nur mit und ändert nichts. Alles bleibt auf diesem PC.
- Starte keine Helfer und keinen Swarm, nur damit etwas zu sehen ist.
