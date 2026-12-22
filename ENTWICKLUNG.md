# Entwicklung

```powershell
node vorschau.mjs                       # Beispiel-Schwarm auf http://127.0.0.1:4711
node vorschau.mjs --agenten=8,24,60,160  # das Schiff wächst
node --test                             # Tests
./bauen.ps1                             # nach jeder Änderung in public/*.mjs
```

Antigravity lädt im Seitenfenster nur ein gepacktes Skript. Deshalb gehört `public/hail-mary.js` mit ins Git.

Eine weitere KI anbinden: neue Datei in `sidecars/hail-mary/quellen/` nach dem Vorbild von `claude.mjs`, eintragen in `main.mjs`. Das Datenformat steht in `SCHNITTSTELLEN.md`.

## Was wo steckt

- **Zwei Schiffe:** Das Fadenschiff besteht aus zwei gespiegelten Flügeln mit Höhlenräumen darin (Kommandoraum, Räume je Aufgabengruppe, Schlafraum, Pinnwand). Mitten im Spalt dazwischen schwebt frei das weiße Hauptschiff, es steht für die Hauptsitzung.
- **Schiff wächst mit:** `raumplan.mjs` rechnet aus den Helfern die Räume aus (höchstens drei Wesen pro Raum, bis 160 Helfer). Ab 12 Helfern gibt es Arbeitsräume in den Armen, ganz außen immer Ausguck (Wache) und Garten (Pause für zwei Fertige).
- **Etagen:** Kommandodeck, Kristalldeck, Sternendeck, Gartendeck, Schmiede. Farben in `raumplan.mjs`, Einrichtung in `deko.mjs`. Dazwischen Tore und Lichtlifte.
- **Schiffsform:** zwei sehr lange Flügel aus tausenden dunklen und goldenen Fäden, an den Enden stufig ausgefranst (`baueFadenHuelle` in `schiff.mjs`). In der Mitte biegen sich um jeden Flügel sechs dicke Goldrippen (`baueRippen`), beim Hineinzoomen werden sie durchsichtig. Keine geschlossenen Ringe.
- **Werkzeuge:** `werkzeug.mjs` gibt den Wesen im Themenraum den passenden Gegenstand in die Hand.
- **Arbeiten:** `handwerk.mjs` bestimmt, was die Wesen tun (tippen, hämmern, zeigen, schrauben, bauen, schreiben, sägen). Alle elf Sekunden kommt das Nächste dran, passend zum Raum und bei jedem versetzt.
- **Themenhöhlen:** `bereiche.mjs` erkennt an Titel und Aufgaben, woran ein Team arbeitet: Klanghöhle, Prüfhöhle, Bilderhöhle, Kartenhöhle, Zahlenhöhle, Werkhöhle, Schriftenhöhle. Jede hat eine eigene Kristallfarbe, ein Zeichen in der Bronzescheibe und ein Werkzeug auf der Steinbank.
- **Große Schiffe prüfen:** `node vorschau.mjs --agenten=8,24,60,160`. Ab 40 Helfern bewegt sich, wer winzig oder nicht im Bild ist, seltener (`bewegeWesen` in `app.mjs`)
- **Botenkapseln:** Das Hauptschiff wirft bei jedem neuen Auftrag eine Kapsel zum Koordinator und bei jedem Befehl der Hauptsitzung (`@name …` auf der Pinnwand) eine direkt zum Helfer. Mehrere fliegen nacheinander. Andere Sitzungen bekommen ihren Auftrag als Kapsel und werfen das Ergebnis zurück. Ansehen mit `?zeige=kapsel`. Der Empfänger fängt sie, sein Schild zeigt „Liest: …“.
- **Einlagen:** kleine Szenen (`spieleEinlage` in `wesen.mjs`), z. B. tanzen, niesen, trommeln, jonglieren. Meist wird ruhig gearbeitet, einmal pro Minute ist kurz Quatschphase (`planeEinlage` in `app.mjs`). Ansehen mit `?einlage=tanzen`.
- **Notfälle und Besuche:** `notfall.mjs`: Leck, Kurzschluss, Steinschlag oder Mikroben (`mikroben.mjs`, sie fressen ein Loch in den Flügel). Der Astronaut fliegt hin und repariert. Manchmal kommt er nur zu Besuch. Erster nach etwa 95 Sekunden, danach je zwei Minuten Pause, nie mitten im Sturm. Ansehen mit `?notfall=mikroben|leck|kurzschluss|steinschlag|besuch`.
- **Raumform:** Kristallhöhlen mit Steinrand, Quarzspitzen, rundem Fenster mit sanftem Licht (`baueDruse` und `baueFenster` in `einrichtung.mjs`).
- **Bauplan des Schiffs:** steht in `fels.mjs` (`erstelleFeld`): Der Spalt in der Mitte bleibt immer frei, die Höhlen liegen in den Flügeln, nur zwei Lichtlifte verbinden sie. Mehr Räume: längeres Schiff. Mehr Etagen: dickere Flügel.
- **Aura und kleines Feuerwerk:** `effekte.mjs`. Wer viele Arbeitsschritte macht, glüht leicht, eine fertige Aufgabe gibt ein kleines Feuerwerk im Raum. Ansehen mit `?zeige=aura` oder `?zeige=feuerwerk`.
- **Freibuddeln:** Kommt beim Zuschauen ein Raum dazu, steckt er erst voller Geröll und bricht von der Mitte her auf (`buddeln.mjs`), die Wesen graben mit. Ansehen mit `?zeige=buddeln`.
- **Klick-Karte:** „Gerade“ steht immer da, darunter die letzten Schritte („Davor“) und die Erfolge („Geschafft“, aus den `[done]`-Meldungen, Feld `geschafft`). Oben zählt ein Stern alle Erfolge.
- **Mehr Bewegung:** Wer arbeitet, läuft ab und zu zur Steinbank (pro Raum immer nur einer), holt etwas und geht zurück (`planeWege` in `app.mjs`).
- **Ereignisse:** `ereignisse.mjs` lässt draußen alle paar Minuten etwas passieren: großer roter Strom, roter Strom zur Sonne, grüner Sturm (alle halten sich fest), Badeente, Sternschnuppen. Ansehen mit `?ereignis=strom|sonnenstrom|sturm|ente|sternschnuppen`.
- **Rundgang:** `rundgang.mjs`. Astronaut und Rocky gehen über Gänge und Lichtröhren (`verbindungen` aus `raumplan.mjs`) durch fünf Räume und zurück. Es ist immer nur einer unterwegs, `freierPlatz` hält Abstand zu den Wesen. Baut sich das Schiff um, gehen sie sofort heim.
- **Rufnamen:** `namen.mjs`, passend zum Thema aus `bereiche.mjs`. Der echte Name steht in der Detail-Karte.
- **Menü:** `menue.mjs` unten rechts, startet Ereignisse und Notfälle oder schaltet den Zufall ab. Nochmal antippen ruft `stoppe`, dann klingt es sanft aus. Unter „Schiff“ schaltet `schalte` in `schiff.mjs` Goldringe, Antrieb und Modell, die Wahl bleibt im `localStorage`.
- **Planet und Begleiter:** `himmel.mjs` (Planet mit Wolken, Mond, Staub), `begleiter.mjs` (andere Sitzungen als kleine Fadenschiffe).
- **Kabine im Hauptschiff:** Klick aufs Hauptschiff fährt hinein, die Außenwand schiebt sich auf (`public/kabine.mjs`). Ein kleiner Astronaut (`astronaut.mjs`) steht für die Hauptsitzung und werkelt, ein Steinwesen rollt in seiner Kugel herum und schaut durchs Fernrohr. In der Glasröhre unter der Decke sitzen bis zu fünf Subagenten. Gelesen aus `invoke_subagent` im Transcript (`subagenten` im Zustand). Fertige verschwinden beim nächsten Auftrag.
- **Kristalltafel an jedem Platz:** zeigt Name, Aufgabe in Kurzform und fünf Rauten, ohne Klick (`public/arbeit.mjs`). Bei der Arbeit füllen sich die Rauten immer wieder, sie sind kein gemessener Fortschritt. Fertig leuchten alle grün.
- **Raumwechsel:** Wer den Raum wechselt, verschwindet im Boden und taucht am neuen Platz auf. Zettel hängen die Wesen von ihrem Platz aus auf. Glaskugel und Röhre gibt es nur in der Kabine.
- **Kommandozentrale im Fadenschiff:** drei Bildschirme (Bereiche des Schwarms, Flugkarte, Funk), Pult, Leuchtringe und Holotisch.
- **Platz im Raum:** Bei vielen Helfern werden alle etwas kleiner, im Schlafraum gibt es ein oberes Brett. `tests/wesen.test.mjs` prüft, dass sich keine Hände berühren und in der Glaskugel nichts herausragt.
- **Sparstufen für schwache PCs:** `tempo.mjs` schaltet bei Ruckeln stufenweise herunter: Auflösung bis 1:1, dann einfache Beleuchtung und weniger Fäden (`sparsam.mjs`), zuletzt weniger Auflösung und 30 Bilder. Bei Luft geht es wieder hoch. Ansehen mit `?spar=0..2`.
- **Modelle aus Blender:** `modelle/bauen.py` (Steinwesen, Hauptschiff, Kapsel) und `modelle/hintergrund.py` (Gasplanet). Aufruf steht oben in jeder Datei, danach `bauen.ps1`.
- **Steinwesen für jeden Helfer (bis zu 160):** Freundliche, fünfbeinige, gesichtslose Steinwesen mit kantigem Felspanzer – in Blender modelliert. Farbe und Form werden fest aus dem Namen abgeleitet.
- **Lebendige Bewegungen:** Arbeiten (hämmern, tippen, tragen), Schlafen im Schlafraum, Jubeln wenn fertig, Auftauchen beim Start und Zettel-Aufhängen bei neuen Einträgen.
- **Echte Swarm-Daten (nur lesend):** `quellen/antigravity.mjs` liest laufende Antigravity-Swarms (`members.json`, `plan.json`, `board.jsonl`, Transcripts) nur lesend aus und übersetzt sie in das einfache, KI-unabhängige Format aus `SCHNITTSTELLEN.md`.
- **Bedienung & Details:**
  - Mausrad: Zoomen, dorthin, wo der Mauszeiger steht. Am Hauptschiff öffnet sich dabei die Kabine
  - Ziehen: Verschieben
  - Klick auf ein Wesen (oder sein Namensschild): Kamera fährt sanft hin und zeigt eine kurze Karte (Aufgabe, gerade, zuletzt), Raum, Modell und Pinnwand stehen unter „Mehr“ (alles strikt als reiner Text, nie HTML)
  - Doppelklick oder „Alles zeigen“: zurück zur Gesamtansicht
- **Ruhemodus ohne Swarm:** Ruhiges Raumschiff, ein schlafendes Steinwesen im Schlafraum und gut sichtbar der Satz *„Tippe /swarm, dann geht es los.“*
- **Flüssig & überall gut lesbar:** So viele Bilder pro Sekunde wie der Bildschirm (höchstens etwa 75), automatische Pause wenn das Fenster nicht sichtbar ist, beachtet „Bewegung reduzieren“ von Windows, funktioniert breit (Desktop) und schmal (450 px Antigravity-Seitenfenster).
- **Sicher & lokal:** Server hört ausschließlich auf `127.0.0.1` (nur `GET`), lädt nichts aus dem Internet zur Laufzeit (`three` liegt lokal unter `sidecars/hail-mary/public/vendor/`).
