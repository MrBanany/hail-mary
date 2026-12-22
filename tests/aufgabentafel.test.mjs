import assert from 'node:assert/strict';
import { it } from 'node:test';
import { ordneAufgaben } from '../sidecars/hail-mary/public/aufgabentafel.mjs';

it('zeigt je Gruppe, woran gearbeitet wird, die fleißigste zuerst', () => {
  const h = (id, zustand, aktivitaet = '') => ({ id, name: id, zustand, aufgabeVoll: `Aufgabe ${id}`, aktivitaet });
  const karten = ordneAufgaben(
    [{ id: 'a', titel: 'Ruhig', helferIds: ['1'] }, { id: 'b', titel: 'Fleißig', helferIds: ['2', '3', '4'] }, { id: 'c', titel: 'Leer', helferIds: ['weg'] }],
    [h('1', 'wartet'), h('2', 'arbeitet', 'Liest x'), h('3', 'arbeitet'), h('4', 'fertig')],
  );
  assert.deepEqual(karten.map((k) => [k.titel, k.stand]), [['Fleißig', '2 aktiv · 1 fertig'], ['Ruhig', '1 warten']]);
  assert.deepEqual(karten[0].zeilen, [{ id: '2', aufgabe: 'Aufgabe 2', gerade: 'Liest x' }, { id: '3', aufgabe: 'Aufgabe 3', gerade: 'Denkt nach' }]);
  assert.deepEqual(ordneAufgaben(), []);
});
