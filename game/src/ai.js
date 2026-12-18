// ai.js — the Paradox Warden. It reads the same causality engine the player does:
// every candidate placement is simulated, and skill decides how often it takes the best one.

import { CARDS } from './cards.js';
import { cloneRing, placeEvent, simulate, eventsOn } from './causality.js';

// Score a hypothetical ring from the opponent's seat.
function evaluate(ring) {
  const s = simulate(cloneRing(ring));
  return s.O - s.P;
}

// Choose one placement {handIndex, slot} or null to pass.
// skill 0..1: probability of taking the simulated best move instead of a random legal one.
export function choosePlacement(ring, hand, sand, skill, rng) {
  const options = [];
  hand.forEach((type, handIndex) => {
    if (CARDS[type].kind !== 'event' || CARDS[type].cost > sand) return;
    for (let slot = 0; slot < ring.size; slot++) {
      if (ring.slots[slot]) continue;
      const trial = cloneRing(ring);
      placeEvent(trial, slot, 'O', type);
      options.push({ handIndex, slot, score: evaluate(trial) + rng() * 0.01 });
    }
  });
  if (!options.length) return null;
  options.sort((a, b) => b.score - a.score);
  if (rng() < skill) return options[0];
  return options[Math.floor(rng() * options.length)];
}

// Choose an intervention after the run: anchor its richest paradoxed event,
// else sever the player's richest surviving event, else rewind its own erased event.
export function chooseIntervention(ring, hand) {
  const mine = eventsOn(ring).filter((e) => e.owner === 'O');
  const theirs = eventsOn(ring).filter((e) => e.owner === 'P');
  const has = (t) => hand.indexOf(t);
  const paradoxed = mine.filter((e) => e.paradoxed && !e.erased && e.gain > 0)
    .sort((a, b) => b.gain - a.gain)[0];
  if (paradoxed && has('anchor') >= 0) return { type: 'anchor', handIndex: has('anchor'), target: paradoxed };
  const rich = theirs.filter((e) => !e.erased && e.gain >= 4).sort((a, b) => b.gain - a.gain)[0];
  if (rich && has('sever') >= 0) return { type: 'sever', handIndex: has('sever'), target: rich };
  const erased = mine.filter((e) => e.erased).sort((a, b) => b.value - a.value)[0];
  if (erased && has('rewind') >= 0) return { type: 'rewind', handIndex: has('rewind'), target: erased };
  return null;
}
