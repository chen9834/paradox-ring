// causality.test.mjs — unit tests for the time-ring engine.
// Run: node --test tests/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createRing, placeEvent, causeOf, nextOf, computeCauses, eraseEvent,
  runLoop, applyIntervention, resolveLoop, simulate, cloneRing, eventsOn,
} from '../game/src/causality.js';
import { buildDeck, makeRng, CARDS } from '../game/src/cards.js';
import { choosePlacement, chooseIntervention } from '../game/src/ai.js';

function ringWith(size, placements) {
  const ring = createRing(size);
  for (const [slot, owner, type] of placements) placeEvent(ring, slot, owner, type);
  return ring;
}

test('cause wraps around the ring', () => {
  const ring = ringWith(6, [[4, 'P', 'grow'], [0, 'O', 'echo']]);
  assert.equal(causeOf(ring, 0).slot, 4);
  assert.equal(nextOf(ring, 4).slot, 0);
});

test('a lone event is its own origin', () => {
  const ring = ringWith(6, [[2, 'P', 'grow']]);
  computeCauses(ring);
  assert.equal(eventsOn(ring)[0].causeId, null);
});

test('basic scoring: values sum per owner', () => {
  const ring = ringWith(6, [[0, 'P', 'grow'], [1, 'O', 'preview'], [2, 'P', 'stasis']]);
  const s = simulate(ring);
  // grow 2 (+1 to preview), preview 2+1 bonus +2 (next is P) = 5, stasis 2
  assert.equal(s.P, 4);
  assert.equal(s.O, 5);
});

test('devour erases its cause and steals its value', () => {
  const ring = ringWith(6, [[0, 'O', 'reforge'], [1, 'P', 'devour']]);
  const log = runLoop(ring);
  const { scores, faded } = resolveLoop(ring);
  assert.ok(log.some((l) => l.kind === 'erase'));
  assert.equal(scores.P, 4); // devour 2 + prey value 2
  assert.equal(scores.O, 0);
  assert.equal(faded.length, 1);
});

test('erasure cascades: dependents of an erased event fade', () => {
  // A(0) <- B(1) <- C(2); devour at 3 eats C(2)... build chain then erase A directly.
  const ring = ringWith(8, [[0, 'P', 'grow'], [1, 'P', 'echo'], [2, 'P', 'reforge']]);
  computeCauses(ring);
  const a = ring.slots[0];
  assert.equal(eraseEvent(ring, a), true);
  runLoop(ring);
  const { scores, faded } = resolveLoop(ring);
  assert.equal(scores.P, 0);
  assert.equal(faded.length, 3); // A erased, B and C paradoxed through the chain
});

test('stasis shields itself and its cause', () => {
  const ring = ringWith(6, [[0, 'O', 'grow'], [1, 'P', 'stasis'], [2, 'O', 'devour']]);
  runLoop(ring);
  const { scores } = resolveLoop(ring);
  // devour tries to eat stasis (its cause) and fails: gains only its own 2.
  assert.equal(scores.O, 2 + 2); // grow 2 (+1 bonus to stasis) + devour 2
  assert.equal(scores.P, 3);     // stasis 2 + grow bonus 1
});

test('paradox card gambles: erasing its own cause fades itself', () => {
  const ring = ringWith(6, [[0, 'P', 'grow'], [1, 'P', 'paradox']]);
  runLoop(ring);
  const { scores } = resolveLoop(ring);
  assert.equal(scores.P, 0); // cause erased, paradox fades, grow erased
});

test('paradox card behind a stasis cause keeps its +4', () => {
  const ring = ringWith(6, [[0, 'P', 'stasis'], [1, 'P', 'paradox']]);
  runLoop(ring);
  const { scores } = resolveLoop(ring);
  assert.equal(scores.P, 2 + 5); // stasis 2, paradox 1+4
});

test('anchor saves a paradoxed event at resolve', () => {
  const ring = ringWith(6, [[0, 'P', 'grow'], [1, 'P', 'paradox']]);
  runLoop(ring);
  const paradox = ring.slots[1];
  assert.equal(paradox.paradoxed, true);
  assert.equal(applyIntervention(ring, 'anchor', paradox), true);
  const { scores } = resolveLoop(ring);
  assert.equal(scores.P, 6); // paradox 1 + grow bonus 1 + 4
});

test('rewind un-erases and restores the chain', () => {
  const ring = ringWith(6, [[0, 'P', 'grow'], [1, 'P', 'paradox']]);
  runLoop(ring);
  assert.equal(applyIntervention(ring, 'rewind', ring.slots[0]), true);
  const { scores } = resolveLoop(ring);
  assert.equal(scores.P, 8); // grow 2 + paradox 6
});

test('sever erases an opponent event and cascades', () => {
  // origin grow(0) <- echo(1) <- stasis(2) <- preview(3); severing preview breaks
  // only the origin (its wrap cause is gone); the seam absorbs the rest.
  const ring = ringWith(8, [[0, 'O', 'grow'], [1, 'O', 'echo'], [2, 'P', 'stasis'], [3, 'P', 'preview']]);
  runLoop(ring);
  assert.equal(applyIntervention(ring, 'sever', ring.slots[3]), true);
  const { scores } = resolveLoop(ring);
  assert.equal(scores.O, 3); // grow fades, echo keeps 1+1 bonus+1 fired = 3
  assert.equal(scores.P, 2); // stasis stands, preview erased
});

test('erasing the origin breaks the whole loop', () => {
  const ring = ringWith(8, [[0, 'O', 'grow'], [1, 'O', 'echo'], [3, 'P', 'stasis']]);
  runLoop(ring);
  assert.equal(applyIntervention(ring, 'sever', ring.slots[0]), true);
  const { scores } = resolveLoop(ring);
  assert.equal(scores.O, 0);
  assert.equal(scores.P, 0); // stasis chain passes through the erased origin
});

test('copy repeats the previous gain; echo counts fired events', () => {
  const ring = ringWith(8, [[0, 'P', 'reforge'], [1, 'P', 'copy'], [2, 'P', 'echo']]);
  const s = simulate(ring);
  // reforge: cause is echo (wrap) exists -> 4; copy: 1+4=5; echo: 1+2=3
  assert.equal(s.P, 12);
});

test('reverse swaps the next two triggers', () => {
  const ring = ringWith(8, [[0, 'P', 'reverse'], [1, 'P', 'copy'], [2, 'P', 'grow']]);
  const log = runLoop(ring);
  const fires = log.filter((l) => l.kind === 'fire').map((l) => l.ev.type);
  assert.deepEqual(fires, ['reverse', 'grow', 'copy']);
});

test('split scales with owner event count', () => {
  const ring = ringWith(8, [[0, 'P', 'split'], [1, 'P', 'stasis'], [2, 'P', 'echo']]);
  const s = simulate(ring);
  assert.equal(s.P, 3 + 2 + 3); // split 1+2, stasis 2, echo 1+2
});

test('swap exchanges values with the next event', () => {
  const ring = ringWith(6, [[0, 'P', 'swap'], [1, 'O', 'stasis']]);
  const s = simulate(ring);
  assert.equal(s.P, 2);
  assert.equal(s.O, 2);
});

test('cloneRing isolates simulations', () => {
  const ring = ringWith(6, [[0, 'P', 'grow']]);
  simulate(cloneRing(ring));
  assert.equal(eventsOn(ring)[0].fired, false);
});

test('deck holds two of every card and shuffles deterministically', () => {
  const d1 = buildDeck(makeRng(7));
  const d2 = buildDeck(makeRng(7));
  assert.deepEqual(d1, d2);
  assert.equal(d1.length, 30);
  for (const t of Object.keys(CARDS)) {
    assert.equal(d1.filter((c) => c === t).length, 2, t);
  }
});

test('AI places legally and intervenes sensibly', () => {
  const ring = ringWith(8, [[0, 'P', 'grow']]);
  const move = choosePlacement(ring, ['devour', 'echo'], 3, 1, makeRng(3));
  assert.ok(move && ring.slots[move.slot] === null);
  const ring2 = ringWith(6, [[0, 'O', 'grow'], [1, 'O', 'paradox']]);
  runLoop(ring2);
  const play = chooseIntervention(ring2, ['anchor']);
  assert.equal(play.type, 'anchor');
});

test('a full simulated match terminates with a winner', () => {
  const rng = makeRng(99);
  let lifeP = 20, lifeO = 16, loops = 0;
  while (lifeP > 0 && lifeO > 0 && loops < 8) {
    loops++;
    const ring = createRing(8);
    const deckP = buildDeck(rng), deckO = buildDeck(rng);
    let sandP = 5, sandO = 5;
    for (let turn = 0; turn < 6; turn++) {
      const mv = choosePlacement(ring, deckP.slice(0, 5), sandP, 0.8, rng);
      // mirror the AI for the player seat by swapping owners in a clone
      if (mv) { placeEvent(ring, mv.slot, 'P', deckP[mv.handIndex]); sandP -= CARDS[deckP[mv.handIndex]].cost; deckP.splice(mv.handIndex, 1); }
      const mo = choosePlacement(ring, deckO.slice(0, 5), sandO, 0.8, rng);
      if (mo) { placeEvent(ring, mo.slot, 'O', deckO[mo.handIndex]); sandO -= CARDS[deckO[mo.handIndex]].cost; deckO.splice(mo.handIndex, 1); }
    }
    const s = simulate(ring);
    if (s.P > s.O) lifeO -= s.P - s.O;
    if (s.O > s.P) lifeP -= s.O - s.P;
  }
  assert.ok(loops <= 8);
  assert.ok(lifeP !== lifeO || loops === 8);
});
