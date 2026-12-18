// render.js — draws the ring, the hands, the causality arcs and the floaters.
// Everything visual lives here; main.js owns the rules of the match.

import { CARDS, SUITS } from './cards.js';

const $ = (id) => document.getElementById(id);
export const CENTER = 320, RADIUS = 238;

export function slotPos(ringSize, slot) {
  const a = (slot / ringSize) * Math.PI * 2 - Math.PI / 2;
  return { x: CENTER + RADIUS * Math.cos(a), y: CENTER + RADIUS * Math.sin(a) };
}

export function cardEl(type, { mini = false } = {}) {
  const c = CARDS[type];
  const el = document.createElement('div');
  el.className = 'card';
  el.dataset.type = type;
  el.innerHTML =
    `<div class="chead"><span class="cname">${c.name}</span><span class="cost">${c.cost}</span></div>` +
    `<div class="cicon">${c.icon}</div>` +
    (mini ? '' : `<div class="hint">${c.hint}</div>`) +
    `<div class="cfoot"><span class="val">${c.kind === 'event' ? c.value : '✦'}</span>` +
    `<span class="suit" style="color:${SUITS[c.suit].color}">${SUITS[c.suit].glyph} ${SUITS[c.suit].name}</span></div>`;
  return el;
}

export function renderHand(hand, sand, selected, phase, onPick) {
  const box = $('hand');
  box.innerHTML = '';
  hand.forEach((type, i) => {
    const el = cardEl(type);
    const usable = phase === 'place'
      ? CARDS[type].kind === 'event' && CARDS[type].cost <= sand
      : phase === 'intervene' && CARDS[type].kind === 'intervene';
    if (!usable) el.classList.add('dim');
    if (i === selected) el.classList.add('sel');
    el.addEventListener('click', () => usable && onPick(i));
    box.appendChild(el);
  });
}

export function renderOppHand(hand, telegraphIndex = -1) {
  const box = $('oppHand');
  box.innerHTML = '';
  hand.forEach((type, i) => {
    const el = cardEl(type, { mini: true });
    if (i === telegraphIndex) el.classList.add('telegraph');
    box.appendChild(el);
  });
}

// Draw the ring slots and any events sitting on them.
export function renderRing(ring, { onSlot, targetable = new Set(), preview = null } = {}) {
  const box = $('slots');
  box.innerHTML = '';
  const wrap = $('ringWrap').getBoundingClientRect();
  const scale = wrap.width / 640;
  for (let s = 0; s < ring.size; s++) {
    const p = slotPos(ring.size, s);
    const el = document.createElement('div');
    el.className = 'slot';
    el.style.left = `${p.x * scale}px`;
    el.style.top = `${p.y * scale}px`;
    el.innerHTML = `<span class="slotnum">${s + 1}</span>`;
    const ev = ring.slots[s];
    if (ev) {
      const c = CARDS[ev.type];
      const card = document.createElement('div');
      card.className = `evcard ${ev.owner === 'P' ? 'you' : 'opp'}`;
      if (ev.paradoxed && !ev.erased) card.classList.add('paradoxed');
      if (ev.anchored) card.classList.add('anchored');
      if (ev.erased) card.classList.add('erased');
      if (ev.faded) card.classList.add('faded');
      card.dataset.evid = ev.id;
      card.innerHTML = `<span class="eval">${ev.value + ev.bonus}</span>` +
        `<span class="eicon">${c.icon}</span><span class="ename">${c.name}</span>`;
      el.appendChild(card);
    } else {
      el.classList.add('empty');
    }
    if (targetable.has(s)) el.classList.add('targetable');
    if (preview && preview.slot === s) {
      const b = document.createElement('div');
      b.className = 'previewBadge';
      b.textContent = preview.text;
      el.appendChild(b);
    }
    if (onSlot) el.addEventListener('click', () => onSlot(s));
    box.appendChild(el);
  }
}

// Causality arcs: a curved arrow from each event's cause to the event itself.
export function renderArcs(ring, { preview = null } = {}) {
  const g = $('arcs');
  g.innerHTML = '';
  const byId = new Map(ring.slots.filter(Boolean).map((e) => [e.id, e]));
  const arcPath = (from, to) => {
    const mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2;
    const cx = CENTER + (mx - CENTER) * 0.62, cy = CENTER + (my - CENTER) * 0.62;
    return `M ${from.x} ${from.y} Q ${cx} ${cy} ${to.x} ${to.y}`;
  };
  for (const ev of ring.slots.filter(Boolean)) {
    if (ev.causeId === null || !byId.has(ev.causeId)) continue;
    const cause = byId.get(ev.causeId);
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', arcPath(slotPos(ring.size, cause.slot), slotPos(ring.size, ev.slot)));
    path.setAttribute('class', `arc ${ev.owner === 'O' ? 'opp' : ''} ${cause.erased ? 'broken' : ''}`);
    path.setAttribute('marker-end', 'url(#arrow)');
    g.appendChild(path);
  }
  if (preview) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', arcPath(slotPos(ring.size, preview.from), slotPos(ring.size, preview.to)));
    path.setAttribute('class', 'arc preview');
    path.setAttribute('marker-end', 'url(#arrow)');
    g.appendChild(path);
  }
}

export function moveCursor(ringSize, slot) {
  const dot = $('cursorDot');
  const p = slotPos(ringSize, slot);
  dot.setAttribute('cx', p.x);
  dot.setAttribute('cy', p.y);
  dot.style.opacity = 1;
}

export function hideCursor() { $('cursorDot').style.opacity = 0; }

export function floater(ringSize, slot, text, color, frozen = false) {
  const wrap = $('ringWrap').getBoundingClientRect();
  const scale = wrap.width / 640;
  const p = slotPos(ringSize, slot);
  const el = document.createElement('div');
  el.className = 'floater' + (frozen ? ' frozen' : '');
  el.textContent = text;
  el.style.left = `${p.x * scale}px`;
  el.style.top = `${p.y * scale - 34}px`;
  el.style.color = color;
  $('floaters').appendChild(el);
  if (!frozen) setTimeout(() => el.remove(), 1050);
}

export function renderHud(state) {
  $('oppName').textContent = state.level.oppName;
  $('loopNum').textContent = state.loop + 1;
  $('oppLifeFill').style.width = `${Math.max(0, (state.lifeO / state.level.oppLife) * 100)}%`;
  $('oppLifeNum').textContent = Math.max(0, state.lifeO);
  $('playerLifeFill').style.width = `${Math.max(0, (state.lifeP / state.maxLifeP) * 100)}%`;
  $('playerLifeNum').textContent = Math.max(0, state.lifeP);
  $('scoreP').textContent = state.scores.P;
  $('scoreO').textContent = state.scores.O;
  const pips = $('sandPips');
  pips.innerHTML = '';
  for (let i = 0; i < state.sandMax; i++) {
    const d = document.createElement('div');
    d.className = 'pip' + (i < state.sandP ? ' on' : '');
    pips.appendChild(d);
  }
}

export function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), 1700);
}

export function setPhase(label, hint) {
  $('phaseLabel').textContent = label;
  $('centerHint').textContent = hint;
}
