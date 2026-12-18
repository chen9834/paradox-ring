// main.js — match flow: place → run → intervene → resolve, level by level.

import { CARDS, buildDeck, makeRng } from './cards.js';
import {
  createRing, placeEvent, runLoop, applyIntervention, resolveLoop,
  simulate, cloneRing, eventsOn, causeOf,
} from './causality.js';
import { LEVELS, PLAYER_LIFE, MAX_LOOPS, sandForLoop } from './levels.js';
import { choosePlacement, chooseIntervention } from './ai.js';
import {
  renderHand, renderOppHand, renderRing, renderArcs, renderHud,
  moveCursor, hideCursor, floater, toast, setPhase,
} from './render.js';
import { stageShot } from './shots.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// --- tiny synth: place / fire / erase / win blips, no audio files ---
let actx = null;
function beep(freq, dur = 0.09, type = 'sine', gain = 0.05) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + dur);
    o.connect(g).connect(actx.destination);
    o.start(); o.stop(actx.currentTime + dur);
  } catch { /* sound is decoration */ }
}
const sfx = {
  place: () => beep(520, 0.07, 'triangle'),
  fire: () => beep(760, 0.08, 'sine'),
  erase: () => beep(180, 0.16, 'sawtooth', 0.04),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.14, 'triangle'), i * 110)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => beep(f, 0.16, 'triangle'), i * 130)),
};

const params = new URLSearchParams(location.search);
const state = {
  rng: makeRng(Number(params.get('seed')) || 42),
  level: LEVELS[0], levelIndex: 0,
  loop: 0, lifeP: PLAYER_LIFE, lifeO: 12, maxLifeP: PLAYER_LIFE,
  ring: createRing(6), deckP: [], deckO: [], handP: [], handO: [],
  sandP: 3, sandO: 3, sandMax: 3, phase: 'place', selected: -1,
  scores: { P: 0, O: 0 }, busy: false, intervened: false, targetMode: null,
};

function drawTo(hand, deck, n) {
  while (hand.length < n && deck.length) hand.push(deck.pop());
}

function refresh(preview = null) {
  renderHud(state);
  renderRing(state.ring, { onSlot: onSlot, targetable: targetSlots(), preview });
  renderArcs(state.ring, { preview: previewArc(preview) });
  renderHand(state.handP, state.sandP, state.selected, state.phase, onPickCard);
  renderOppHand(state.handO);
}

function targetSlots() {
  if (state.phase !== 'intervene' || state.selected < 0) return new Set();
  const type = state.handP[state.selected];
  const set = new Set();
  for (const ev of eventsOn(state.ring)) {
    if (type === 'anchor' && ev.owner === 'P' && ev.paradoxed && !ev.erased) set.add(ev.slot);
    if (type === 'sever' && ev.owner === 'O' && !ev.erased) set.add(ev.slot);
    if (type === 'rewind' && ev.erased) set.add(ev.slot);
  }
  return set;
}

function previewArc(preview) {
  if (!preview || state.selected < 0) return null;
  const cause = causeOf(state.ring, preview.slot);
  return cause ? { from: cause.slot, to: preview.slot } : null;
}

// Live preview: simulate the placement on a clone and show the score swing.
function placementPreview(slot) {
  if (state.phase !== 'place' || state.selected < 0 || state.ring.slots[slot]) return null;
  const type = state.handP[state.selected];
  const before = simulate(cloneRing(state.ring));
  const trial = cloneRing(state.ring);
  placeEvent(trial, slot, 'P', type);
  const after = simulate(trial);
  const swing = (after.P - after.O) - (before.P - before.O);
  return { slot, text: swing >= 0 ? `+${swing}` : `${swing}` };
}

function onPickCard(i) {
  if (state.busy) return;
  state.selected = state.selected === i ? -1 : i;
  beep(440, 0.05, 'triangle', 0.03);
  refresh();
}

async function onSlot(slot) {
  if (state.busy) return;
  if (state.phase === 'place' && state.selected >= 0) {
    const type = state.handP[state.selected];
    if (state.ring.slots[slot] || CARDS[type].cost > state.sandP) return;
    state.sandP -= CARDS[type].cost;
    placeEvent(state.ring, slot, 'P', type);
    state.handP.splice(state.selected, 1);
    state.selected = -1;
    sfx.place();
    refresh();
    await aiPlaceOnce();
    refresh();
    updatePlaceHint();
  } else if (state.phase === 'intervene' && state.selected >= 0) {
    const type = state.handP[state.selected];
    const target = state.ring.slots[slot];
    if (!target || !targetSlots().has(slot)) return;
    if (applyIntervention(state.ring, type, target)) {
      state.handP.splice(state.selected, 1);
      state.selected = -1;
      state.intervened = true;
      sfx.fire();
      toast(`${CARDS[type].name}！`);
      refresh();
    }
  }
}

async function aiPlaceOnce(fast = false) {
  const move = choosePlacement(state.ring, state.handO, state.sandO, state.level.skill, state.rng);
  if (!move) return false;
  renderOppHand(state.handO, move.handIndex);
  await wait(fast ? 160 : 420);
  const type = state.handO[move.handIndex];
  state.sandO -= CARDS[type].cost;
  placeEvent(state.ring, move.slot, 'O', type);
  state.handO.splice(move.handIndex, 1);
  sfx.place();
  return true;
}

function updatePlaceHint() {
  const canPlace = state.handP.some((t) => CARDS[t].kind === 'event' && CARDS[t].cost <= state.sandP);
  const empty = state.ring.slots.some((s) => !s);
  if (state.level.tutorial && state.loop === 0) {
    setPhase('放置', canPlace && empty ? '① 選一張牌 ② 點環上的空位' : '③ 按「運行」看因果連鎖');
  } else {
    setPhase('放置', canPlace && empty ? '選牌 → 放上時間環' : '按「運行」');
  }
}

async function startRun() {
  if (state.busy || state.phase !== 'place') return;
  state.busy = true;
  state.selected = -1;
  // the warden finishes its placements, quickly
  while (await aiPlaceOnce(true)) refresh();
  state.phase = 'run';
  setPhase('運行', '時間流動中…');
  $('phaseBtn').disabled = true;
  $('passBtn').disabled = true;
  refresh();
  const log = runLoop(state.ring);
  for (const step of log) {
    moveCursor(state.ring.size, step.ev.slot);
    if (step.kind === 'fire') {
      sfx.fire();
      floater(state.ring.size, step.ev.slot, `+${step.gain}`, step.ev.owner === 'P' ? '#2fd4c4' : '#ff5d73');
      const el = document.querySelector(`[data-evid="${step.ev.id}"]`);
      if (el) el.classList.add('firing');
    } else if (step.kind === 'erase') {
      sfx.erase();
      floater(state.ring.size, step.ev.slot, '抹除', '#c9cede');
    } else if (step.kind === 'swap-order') {
      floater(state.ring.size, step.ev.slot, '逆轉', '#9b5de5');
    }
    state.scores = previewScores();
    refresh();
    await wait(560);
  }
  hideCursor();
  state.phase = 'intervene';
  state.intervened = false;
  setPhase('干預', '可用一張環卡，或直接結算');
  $('phaseBtn').textContent = '結算 ✓';
  $('phaseBtn').disabled = false;
  state.busy = false;
  refresh();
}

// Scores as they would resolve right now (for the live HUD during run/intervene).
function previewScores() {
  const trial = cloneRing(state.ring);
  // replay gains from the live ring: cloneRing loses run state, so sum live gains
  // with paradox fading applied by hand.
  const scores = { P: 0, O: 0 };
  for (const ev of eventsOn(state.ring)) {
    if (!ev.erased && !(ev.paradoxed && !ev.anchored)) scores[ev.owner] += ev.gain;
  }
  void trial;
  return scores;
}

async function startResolve() {
  if (state.busy || state.phase !== 'intervene') return;
  state.busy = true;
  state.selected = -1;
  // the warden intervenes after the player
  const play = chooseIntervention(state.ring, state.handO);
  if (play) {
    renderOppHand(state.handO, play.handIndex);
    await wait(450);
    applyIntervention(state.ring, play.type, play.target);
    state.handO.splice(play.handIndex, 1);
    toast(`守衛：${CARDS[play.type].name}`);
    sfx.erase();
    refresh();
    await wait(500);
  }
  state.phase = 'resolve';
  setPhase('結算', '悖論消散中…');
  const { scores, faded } = resolveLoop(state.ring);
  for (const ev of faded) floater(state.ring.size, ev.slot, '消散', '#8a8fa8');
  state.scores = scores;
  refresh();
  await wait(850);
  const diff = scores.P - scores.O;
  if (diff > 0) {
    state.lifeO -= diff;
    $('oppFighter').classList.add('shake');
    toast(`守衛 −${diff} ⏳`);
  } else if (diff < 0) {
    state.lifeP += diff;
    $('playerFighter').classList.add('shake');
    toast(`你 −${-diff} ⏳`);
  } else {
    toast('平手');
  }
  refresh();
  await wait(900);
  $('oppFighter').classList.remove('shake');
  $('playerFighter').classList.remove('shake');
  state.busy = false;
  if (state.lifeO <= 0) return endMatch(true);
  if (state.lifeP <= 0) return endMatch(false);
  if (state.loop + 1 >= MAX_LOOPS) return endMatch(state.lifeP >= state.lifeO);
  nextLoop();
}

function nextLoop() {
  state.loop++;
  state.ring = createRing(state.level.ring);
  state.sandMax = sandForLoop(state.loop);
  state.sandP = state.sandMax;
  state.sandO = state.sandMax;
  state.scores = { P: 0, O: 0 };
  state.phase = 'place';
  drawTo(state.handP, state.deckP, 5);
  drawTo(state.handO, state.deckO, 5);
  $('phaseBtn').textContent = '運行 ▶';
  $('phaseBtn').disabled = false;
  $('passBtn').disabled = false;
  updatePlaceHint();
  refresh();
}

function startMatch(levelIndex) {
  state.levelIndex = levelIndex;
  state.level = LEVELS[levelIndex];
  state.loop = 0;
  state.lifeP = PLAYER_LIFE;
  state.lifeO = state.level.oppLife;
  state.deckP = buildDeck(state.rng);
  state.deckO = buildDeck(state.rng);
  state.handP = []; state.handO = [];
  drawTo(state.handP, state.deckP, 5);
  drawTo(state.handO, state.deckO, 5);
  state.ring = createRing(state.level.ring);
  state.sandMax = sandForLoop(0);
  state.sandP = state.sandMax;
  state.sandO = state.sandMax;
  state.scores = { P: 0, O: 0 };
  state.phase = 'place';
  state.selected = -1;
  state.busy = false;
  $('phaseBtn').textContent = '運行 ▶';
  $('phaseBtn').disabled = false;
  $('passBtn').disabled = false;
  $('titleScr').classList.remove('show');
  $('winScr').classList.remove('show');
  $('loseScr').classList.remove('show');
  updatePlaceHint();
  refresh();
}

function endMatch(won) {
  state.phase = 'over';
  if (won) {
    sfx.win();
    $('winSub').textContent = `${state.level.oppName} 消散了 · 剩餘 ⏳ ${Math.max(0, state.lifeP)}`;
    $('nextLvBtn').style.display = state.levelIndex + 1 < LEVELS.length ? '' : 'none';
    $('winScr').classList.add('show');
  } else {
    sfx.lose();
    $('loseSub').textContent = `${state.level.oppName} 守住了時間環`;
    $('loseScr').classList.add('show');
  }
}

// --- wiring ---
$('playBtn').addEventListener('click', () => startMatch(0));
$('phaseBtn').addEventListener('click', () => {
  if (state.phase === 'place') startRun();
  else if (state.phase === 'intervene') startResolve();
});
$('passBtn').addEventListener('click', async () => {
  if (state.phase !== 'place' || state.busy) return;
  state.busy = true;
  while (await aiPlaceOnce(true)) refresh();
  state.busy = false;
  refresh();
});
$('nextLvBtn').addEventListener('click', () => startMatch(Math.min(state.levelIndex + 1, LEVELS.length - 1)));
$('retryBtn').addEventListener('click', () => startMatch(state.levelIndex));
$('winHomeBtn').addEventListener('click', () => { $('winScr').classList.remove('show'); $('titleScr').classList.add('show'); });
$('loseHomeBtn').addEventListener('click', () => { $('loseScr').classList.remove('show'); $('titleScr').classList.add('show'); });

// slot hover preview (delegated, cheap)
$('slots').addEventListener('mouseover', (e) => {
  const slotEl = e.target.closest('.slot');
  if (!slotEl || state.phase !== 'place' || state.selected < 0) return;
  const idx = [...$('slots').children].indexOf(slotEl);
  const p = placementPreview(idx);
  if (p) refresh(p);
});
$('slots').addEventListener('mouseleave', () => refresh());

// level select grid
const grid = $('levelGrid');
LEVELS.forEach((lv, i) => {
  const b = document.createElement('button');
  b.className = 'lvbtn';
  b.innerHTML = `${i + 1} · ${lv.name}<small>${lv.oppName} · 環 ${lv.ring}</small>`;
  b.addEventListener('click', () => startMatch(i));
  grid.appendChild(b);
});

// boot: stage a screenshot scene when asked, else show the title over a demo table.
if (params.get('shot')) {
  stageShot(params.get('shot'), state, { refresh, setPhase, moveCursor, floater, startMatch, endMatch });
} else {
  startMatch(0);
  $('titleScr').classList.add('show');
}

// hooks for the verify script
window.__PARADOX__ = { state, startMatch, startRun, startResolve, onSlot, onPickCard, engine: { placeEvent } };
