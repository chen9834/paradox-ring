// causality.js — the pure time-ring engine of PARADOX.
// No DOM here: the UI renders what this module computes, and the tests drive it directly.
//
// Rules in one breath: events sit on a ring of time slots. Each event's CAUSE is the
// nearest occupied slot behind it on the ring (wrapping around). When time runs, events
// fire in ring order. Some events ERASE others; an event whose cause chain contains an
// erased event is PARADOXED and fades at resolve unless anchored. Scores are the sum of
// surviving gains; the loop loser takes the difference as damage.

import { CARDS } from './cards.js';

let nextId = 1;

export function createRing(size) {
  return { size, slots: new Array(size).fill(null) };
}

export function placeEvent(ring, slot, owner, type) {
  if (ring.slots[slot]) return null;
  const ev = {
    id: nextId++, slot, owner, type,
    value: CARDS[type].value, cost: CARDS[type].cost,
    causeId: null, erased: false, fired: false, gain: 0,
    bonus: 0, anchored: false, paradoxed: false, faded: false,
  };
  ring.slots[slot] = ev;
  return ev;
}

export function eventsOn(ring) {
  return ring.slots.filter(Boolean);
}

// The cause of the event at `slot`: nearest occupied slot behind it, wrapping the ring.
export function causeOf(ring, slot) {
  for (let step = 1; step < ring.size; step++) {
    const s = (slot - step + ring.size) % ring.size;
    if (ring.slots[s]) return ring.slots[s];
  }
  return null;
}

// The next occupied slot ahead of `slot`, wrapping the ring.
export function nextOf(ring, slot) {
  for (let step = 1; step < ring.size; step++) {
    const s = (slot + step) % ring.size;
    if (ring.slots[s]) return ring.slots[s];
  }
  return null;
}

// Freeze every event's cause from the current placement. Called when the run begins.
// The event at the lowest occupied slot is the loop ORIGIN: the seam of the ring.
// Paradox propagation stops at the origin (the seam absorbs it), so an erasure only
// breaks the segment downstream of it — unless the origin itself is erased, which
// breaks the whole loop.
export function computeCauses(ring) {
  const evs = eventsOn(ring);
  ring.originId = evs.length ? evs.reduce((a, b) => (a.slot < b.slot ? a : b)).id : null;
  for (const ev of evs) {
    const c = causeOf(ring, ev.slot);
    ev.causeId = c && c.id !== ev.id ? c.id : null;
  }
}

// An event is shielded when it is a stasis event, or when a stasis event names it as cause.
export function isShielded(ring, ev) {
  if (ev.type === 'stasis') return true;
  return eventsOn(ring).some((e) => e.type === 'stasis' && e.causeId === ev.id);
}

// Walk the cause chain; paradoxed when an erased ancestor is found before the seam.
// The origin itself is paradoxed only when its wrap-around cause is erased, and that
// paradox does not propagate past the seam.
export function refreshParadoxes(ring) {
  const byId = new Map(eventsOn(ring).map((e) => [e.id, e]));
  for (const ev of eventsOn(ring)) {
    if (ev.id === ring.originId) {
      const c = ev.causeId !== null ? byId.get(ev.causeId) : null;
      ev.paradoxed = !!(c && c.erased);
      continue;
    }
    let cur = ev, bad = false, guard = 0;
    while (cur && cur.causeId !== null && guard++ < 64) {
      cur = byId.get(cur.causeId);
      if (!cur) break;
      if (cur.erased) { bad = true; break; }
      if (cur.id === ring.originId) break; // the seam absorbs propagation
    }
    ev.paradoxed = bad;
  }
}

// Erase an event unless shielded. Returns true when the erasure landed.
export function eraseEvent(ring, ev) {
  if (!ev || ev.erased || isShielded(ring, ev)) return false;
  ev.erased = true;
  refreshParadoxes(ring);
  return true;
}

// Run one loop: fire events in ring order, applying each type's effect.
// Returns a log of steps the UI animates: {kind:'fire'|'erase'|'swap-order', ev, gain, note}.
export function runLoop(ring) {
  computeCauses(ring);
  refreshParadoxes(ring);
  const log = [];
  let order = eventsOn(ring).slice().sort((a, b) => a.slot - b.slot);
  let lastGain = 0, firedCount = 0;
  const fired = new Set();

  const fireOne = (ev) => {
    ev.fired = true;
    fired.add(ev.id);
    let gain = ev.value + ev.bonus;
    let note = '';
    const nxt = nextOf(ring, ev.slot);
    switch (ev.type) {
      case 'grow':
        if (nxt) { nxt.bonus += 1; note = '下一事件 +1'; }
        break;
      case 'split':
        gain += eventsOn(ring).filter((e) => e.owner === ev.owner).length - 1;
        break;
      case 'echo':
        gain += Math.min(3, firedCount);
        break;
      case 'copy':
        gain += lastGain;
        break;
      case 'preview':
        if (nxt && nxt.owner !== ev.owner) gain += 2;
        break;
      case 'swap':
        if (nxt && !nxt.fired) {
          [ev.value, nxt.value] = [nxt.value, ev.value];
          gain = ev.value + ev.bonus;
          note = '時值交換';
        }
        break;
      case 'accel':
        if (nxt) { nxt.bonus += Math.ceil((nxt.value + nxt.bonus) / 2); note = '下一事件加速'; }
        break;
      case 'reforge': {
        const cause = ev.causeId !== null
          ? eventsOn(ring).find((e) => e.id === ev.causeId) : null;
        if (cause && !cause.erased) gain += 2;
        break;
      }
      case 'devour': {
        const prey = causeOf(ring, ev.slot);
        if (prey && eraseEvent(ring, prey)) {
          gain += prey.value;
          // Devour splices itself into the prey's place in the chain: it inherits
          // the prey's cause (and the origin seat, when the prey held it), so the
          // meal does not paradox the eater.
          ev.causeId = prey.causeId === ev.id ? null : prey.causeId;
          if (ring.originId === prey.id) ring.originId = ev.id;
          refreshParadoxes(ring);
          log.push({ kind: 'erase', ev: prey, by: ev, note: '被吞噬' });
        }
        break;
      }
      case 'paradox': {
        gain += 4;
        const cause = ev.causeId !== null
          ? eventsOn(ring).find((e) => e.id === ev.causeId) : null;
        if (cause && eraseEvent(ring, cause)) {
          log.push({ kind: 'erase', ev: cause, by: ev, note: '因被抹除' });
        }
        break;
      }
      default:
        break;
    }
    ev.gain = gain;
    lastGain = gain;
    firedCount++;
    log.push({ kind: 'fire', ev, gain, note });
  };

  let i = 0;
  while (i < order.length) {
    const ev = order[i];
    if (ev.erased && !ev.fired) { i++; continue; }
    if (ev.type === 'reverse' && i + 2 < order.length + 0 && order[i + 1] && order[i + 2]) {
      [order[i + 1], order[i + 2]] = [order[i + 2], order[i + 1]];
      log.push({ kind: 'swap-order', ev, note: '觸發順序逆轉' });
    }
    fireOne(ev);
    i++;
  }
  refreshParadoxes(ring);
  return log;
}

// Interventions, played after the run and before resolve. Each returns true when legal.
export function applyIntervention(ring, type, target) {
  if (!target) return false;
  if (type === 'anchor') {
    if (!target.paradoxed || target.erased) return false;
    target.anchored = true;
    return true;
  }
  if (type === 'sever') {
    return eraseEvent(ring, target);
  }
  if (type === 'rewind') {
    if (!target.erased) return false;
    target.erased = false;
    refreshParadoxes(ring);
    return true;
  }
  return false;
}

// Resolve: paradoxed, unanchored events fade and lose their gain.
// Returns { scores: {P, O}, faded: [events] }.
export function resolveLoop(ring) {
  refreshParadoxes(ring);
  const faded = [];
  for (const ev of eventsOn(ring)) {
    if (ev.erased || (ev.paradoxed && !ev.anchored)) {
      ev.faded = true;
      ev.gain = 0;
      faded.push(ev);
    }
  }
  const scores = { P: 0, O: 0 };
  for (const ev of eventsOn(ring)) scores[ev.owner] += ev.gain;
  return { scores, faded };
}

// Full simulation used by the AI and by tests: run + resolve, return scores.
export function simulate(ring) {
  runLoop(ring);
  return resolveLoop(ring).scores;
}

// Deep-copy a ring so simulations never touch the live game.
export function cloneRing(ring) {
  const copy = createRing(ring.size);
  for (const ev of eventsOn(ring)) {
    const c = placeEvent(copy, ev.slot, ev.owner, ev.type);
    c.value = ev.value;
  }
  return copy;
}
