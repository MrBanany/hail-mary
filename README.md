# Hail Mary

**Sieh deinen KI-Helfern beim Arbeiten zu.** Jeder Helfer ist ein kleines Steinwesen in einem großen 3D-Raumschiff. Kommen Helfer dazu, wächst das Schiff und neue Höhlen werden freigebuddelt.

Läuft mit **Google Antigravity** (Swarms) und **Claude Code** (Subagenten).

![Das Schiff von außen](bilder/schiff.jpg)

![Ein Wesen bei der Arbeit](bilder/hoehle.jpg)

## Was es kann

- Zeigt, wer gerade arbeitet, wartet oder fertig ist.
- Aufgabentafel: Zoom auf den Raum „Aufgabentafel“ oder klick oben auf „Aufgaben“. Dort steht groß, woran in jeder Sitzung gerade gearbeitet wird.
- Klick auf ein Wesen: was es gerade macht, was davor war und was es geschafft hat.
- Jedes Team bekommt eine passende Höhle, zum Beispiel für Musik, Bilder oder Technik.
- Neue Aufträge gleiten als Kapsel vom Hauptschiff hinüber. Auch die Schiffe untereinander schicken sich Kapseln.
- Jeder Helfer bekommt einen Rufnamen, der zu seiner Arbeit passt, altmodisch englisch: zum Beispiel Bugsworth, Pixelworth oder Quillsby.
- Der Astronaut geht durch die Station und schaut zu. Rocky ist der Aufseher und lässt ab und zu seine Peitsche knallen. Klick auf einen von beiden, dann geht die Kamera mit. Noch ein Klick, und du siehst wieder alles.
- Draußen passiert ab und zu etwas: Stürme, kleine Notfälle, Badeenten. Unten rechts unter „Steuerung“ wählst du selbst, lässt es dem Zufall oder stellst Ruhe ein. Nochmal antippen schaltet ein Ereignis wieder aus. Dort schaltest du auch die Goldringe und den Antrieb oder tauschst das Hauptschiff gegen ein kleineres.
- Arbeitest du in Claude Code in mehreren Sitzungen gleichzeitig, bekommt jede ihren Raum im selben Schiff, mit all ihren Helfern. Willst du nur eine Sitzung sehen, sag das dazu. Dann fliegen die anderen als kleine Schiffe nebenher.
- Die Wesen tippen, hämmern, schrauben, sägen, schreiben oder bauen, passend zu ihrem Raum.

## Installieren

Du brauchst [Node.js](https://nodejs.org) (Version 20 oder neuer).

### Claude Code

Im Terminal:

```
claude plugin marketplace add MrBanany/hail-mary
claude plugin install hail-mary@hail-mary
```

Dann einen neuen Chat öffnen und `/hail-mary` schreiben (oder „öffne Hail Mary“).

### Google Antigravity

Du brauchst dazu [Git](https://git-scm.com). In PowerShell:

```
git clone https://github.com/MrBanany/hail-mary "$HOME\.gemini\config\plugins\hail-mary"
```

Auf Mac oder Linux:

```
git clone https://github.com/MrBanany/hail-mary ~/.gemini/config/plugins/hail-mary
```

Dann Antigravity neu starten, einen Swarm mit `/swarm` starten und „öffne Hail Mary“ schreiben.

### Aktualisieren

- Claude Code: `claude plugin marketplace update hail-mary`, dann `claude plugin update hail-mary@hail-mary`
- Antigravity: im Plugin-Ordner `git pull`

## Nur anschauen

Ohne KI, mit einem erfundenen Schwarm:

```
git clone https://github.com/MrBanany/hail-mary
cd hail-mary
node vorschau.mjs
```

Dann http://127.0.0.1:4711 öffnen.

## Datenschutz

- Liest nur mit. Es schreibt nichts in deine Chats und steuert keine Helfer.
- Läuft nur auf deinem PC (`127.0.0.1`) und schickt nichts ins Internet.
- Angezeigt werden Aufgaben, Dateinamen, Suchbegriffe und kurze Nachrichten deiner Helfer. Denk daran, wenn du deinen Bildschirm teilst.

## Hinweis

Inoffizielles Fan-Projekt, vom Weltraum-Abenteuer inspiriert. Es hat nichts mit den Machern von Buch oder Film, mit Google oder mit Anthropic zu tun. Alle Modelle sind selbst gebaut.

Benutzt [three.js](https://threejs.org) (MIT-Lizenz, liegt in `sidecars/hail-mary/public/vendor/`).
