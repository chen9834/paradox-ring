// shots.js — deterministic screenshot staging (?shot=run|title|victory|defeat).
// Builds a real mid-match scene with the game's own engine, then freezes it at
// its most readable moment: causality arcs lit, gains floating, a paradox fading.

import { placeEvent, runLoop, resolveLoop } from './causality.js';

const $ = (id) => document.getElementById(id);

function stageMidRun(state, fx) {
  fx.startMatch(2); // 逆流： 9-slot ring
  state.lifeP = 14;
  state.lifeO = 9;
  state.loop = 2;
  state.sandMax = 5;
  state.sandP = 2;
  state.sandO = 1;
  const place = (slot, owner, type) => placeEvent(state.ring, slot, owner, type);
  place(0, 'P', 'stasis');
  place(1, 'P', 'paradox');
  place(2, 'O', 'grow');
  place(3, 'O', 'devour');
  place(4, 'P', 'copy');
  place(5, 'O', 'echo');
  place(6, 'P', 'accel');
  place(7, 'O', 'reforge');
  place(8, 'P', 'split');
  state.handP = ['anchor', 'grow', 'sever', 'preview'];
  state.handO = ['rewind', 'swap', 'echo'];
  const log = runLoop(state.ring);
  // freeze mid-sweep: show the first five firings as done, cursor on the sixth
  let shown = 0;
  for (const step of log) {
    if (step.kind === 'erase') {
      fx.floater(state.ring.size, step.ev.slot, '抹除', '#c9cede', true);
      continue;
    }
    if (step.kind !== 'fire') continue;
    shown++;
    if (shown <= 5) {
      fx.floater(state.ring.size, step.ev.slot, `+${step.gain}`, step.ev.owner === 'P' ? '#2fd4c4' : '#ff5d73', true);
    }
  }
  state.scores = { P: 11, O: 7 };
  state.phase = 'run';
  fx.setPhase('運行', '因果連鎖中');
  fx.refresh();
  const sixth = log.filter((l) => l.kind === 'fire')[5];
  if (sixth) {
    fx.moveCursor(state.ring.size, sixth.ev.slot);
    const el = document.querySelector(`[data-evid="${sixth.ev.id}"]`);
    if (el) el.classList.add('firing');
  }
  $('phaseBtn').textContent = '結算 ✓';
  $('phaseBtn').disabled = true;
  $('passBtn').disabled = true;
  return log;
}

export function stageShot(kind, state, fx) {
  if (kind === 'title') {
    stageMidRun(state, fx);
    $('titleScr').classList.add('show');
    return;
  }
  if (kind === 'run') {
    stageMidRun(state, fx);
    return;
  }
  if (kind === 'victory') {
    stageMidRun(state, fx);
    resolveLoop(state.ring);
    state.scores = { P: 16, O: 8 };
    state.lifeO = 0;
    state.lifeP = 11;
    fx.refresh();
    fx.endMatch(true);
    return;
  }
  if (kind === 'defeat') {
    stageMidRun(state, fx);
    resolveLoop(state.ring);
    state.scores = { P: 6, O: 15 };
    state.lifeP = 0;
    state.lifeO = 7;
    fx.refresh();
    fx.endMatch(false);
  }
}
