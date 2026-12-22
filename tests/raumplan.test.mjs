import assert from 'node:assert/strict';
import { it } from 'node:test';
import { erstelleEffekte, neueGlut } from '../sidecars/hail-mary/public/effekte.mjs';
import { erstelleFeld } from '../sidecars/hail-mary/public/fels.mjs';
import * as THREE from '../sidecars/hail-mary/public/vendor/three.module.min.js';
import { waehleBereich } from '../sidecars/hail-mary/public/bereiche.mjs';
import { planeRaeume, PRO_RAUM } from '../sidecars/hail-mary/public/raumplan.mjs';

const schwarm = (teams, proTeam) =>
  Array.from({ length: teams }, (_, t) => ({ id: `t${t}`, titel: `Team ${t}`, helferIds: Array.from({ length: proTeam }, (_, i) => `h${t}-${i}`) }));

it('wächst mit den Helfern, ohne dass sich Räume überlappen oder abgeschnitten sind', () => {
  const breiten = new Map();
  for (const [teams, proTeam] of [[0, 0], [1, 1], [4, 2], [7, 2], [1, 13], [6, 4], [1, 39], [8, 5], [39, 1], [6, 26], [159, 1]]) {
    const fall = `${teams} Teams mit ${proTeam}`;
    const { raeume, verbindungen, zuordnung } = planeRaeume(schwarm(teams, proTeam));
    assert.equal(new Set(raeume.map((r) => r.id)).size, raeume.length, fall);
    for (const [i, a] of raeume.entries()) {
      for (const b of raeume.slice(i + 1)) {
        const frei = Math.abs(a.cx - b.cx) >= (a.breite + b.breite) / 2 || Math.abs(a.cy - b.cy) >= (a.hoehe + b.hoehe) / 2;
        assert.ok(frei, `${fall}: ${a.id} liegt auf ${b.id}`);
      }
    }
    // Jeder Helfer hat einen Raum, höchstens drei teilen ihn sich
    assert.equal(zuordnung.size, teams * proTeam, fall);
    for (const r of raeume) assert.ok([...zuordnung.values()].filter((id) => id === r.id).length <= PRO_RAUM, fall);
    for (const id of zuordnung.values()) assert.ok(raeume.some((r) => r.id === id), fall);
    // Vom Kommandoraum aus ist jeder Raum erreichbar
    const da = new Set(['koordinator']);
    for (let k = 0; k < raeume.length; k += 1) for (const v of verbindungen) if (da.has(v.von) || da.has(v.nach)) da.add(v.von).add(v.nach);
    assert.equal(da.size, raeume.length, `${fall}: nicht alles verbunden`);
    breiten.set(teams * proTeam, Math.max(...raeume.map((r) => r.cx + r.breite / 2)));
  }
  assert.ok(breiten.get(8) < breiten.get(14) && breiten.get(14) < breiten.get(40), 'Schiff wächst nicht');
});

it('gibt jedem Team den Raum, der zu seiner Aufgabe passt', () => {
  for (const [titel, aufgaben, art] of [
    ['Klang und Spieler-Einstieg', 'Freie Sounds, Musik und Roblox-Lizenzen prüfen', 'musik'],
    ['Quellenprüfung und Übersicht', 'Quellen prüfen, Übersicht schreiben', 'labor'],
    ['Start ohne Geld und Vorbilder', 'Kleine Erfolgs-Teams finden', 'zahlen'],
    ['Roblox-Neuheiten ab Sept 2026', 'Neuheiten und Regeln sammeln', 'bibliothek'],
    ['Arbeitskammer', 'Thumbnail und Logo zeichnen', 'atelier'],
    ['Arbeitskammer', 'Fix the login script', 'technik'],
    ['Neue Welt', 'Insel bauen', 'karten'],
    ['Arbeitskammer', '', undefined],
  ]) {
    assert.equal(waehleBereich(titel, aufgaben)?.art, art, `${titel}: ${aufgaben}`);
  }
});

it('Bauplan: riesiges, langes Schiff, jede Höhle ist klein und liegt ganz in einem Flügel, der Spalt bleibt frei', () => {
  const laengen = [];
  for (const [teams, proTeam] of [[0, 0], [4, 2], [8, 5], [6, 26]]) {
    const plan = planeRaeume(schwarm(teams, proTeam));
    const feld = erstelleFeld(plan);
    assert.ok(feld.spitze > feld.dicke * 2.5, 'lang und flach');
    for (const r of plan.raeume) {
      assert.ok(r.breite < feld.spitze * 0.12, `${r.id} ist zu groß`);
      for (const x of [r.cx - r.breite / 2, r.cx, r.cx + r.breite / 2]) {
        assert.ok(Math.abs(r.cy) + r.hoehe / 2 + 0.5 < feld.huelle(x), `${r.id} ragt aus dem Flügel`);
        assert.ok(Math.abs(r.cy) - r.hoehe / 2 > feld.spalt(x), `${r.id} ragt in den Spalt`);
      }
    }
    for (let x = 0; x < feld.spitze; x += 1) assert.ok(feld.huelle(x) > feld.spalt(x), 'der Flügel hat überall Dicke');
    const { x, y } = feld.befallsort;
    assert.ok(y > feld.spalt(x) + 1.5 && y < feld.huelle(x) - 1.5, 'die Mikroben fressen im Flügel');
    laengen.push(feld.spitze);
  }
  assert.ok(laengen[0] < laengen[1] && laengen[1] < laengen[2] && laengen[2] < laengen[3]);
});

it('Aura glüht nur bei Arbeit und kühlt ab, das Feuerwerk geht von selbst aus', () => {
  let g = 0;
  for (let i = 0; i < 4; i += 1) g = neueGlut(g, true, true, 0.1);
  assert.equal(g, 1);
  for (let i = 0; i < 1200; i += 1) g = neueGlut(g, true, false, 0.1);
  assert.ok(g > 0.25 && g < 0.35);
  for (let i = 0; i < 10; i += 1) g = neueGlut(g, false, true, 0.1);
  assert.equal(g, 0);
  const e = erstelleEffekte(new THREE.Group());
  const funken = e.gruppe.children[1];
  e.aktualisiere(0.1, 0, []);
  assert.equal(funken.visible, false);
  e.feuerwerk(1, 2);
  e.aktualisiere(0.1, 0.1, [{ x: 0, y: 0, mass: 1, glut: 1 }]);
  assert.ok(funken.visible && e.gruppe.children[0].visible);
  for (let t = 0; t < 3; t += 0.1) e.aktualisiere(0.1, t, []);
  assert.equal(funken.visible, false);
  e.entsorge();
});
