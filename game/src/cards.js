// cards.js — the twelve event cards and three intervention cards of PARADOX.
// Every card carries a suit (colour + shape), a time-value and a sand cost.

export const SUITS = {
  leaf:  { name: '葉', color: '#3fae6a', glyph: '❧' },
  gem:   { name: '菱', color: '#3d8bdc', glyph: '◆' },
  swirl: { name: '渦', color: '#9b5de5', glyph: '◎' },
  flame: { name: '焰', color: '#f0653a', glyph: '▲' },
  ring:  { name: '環', color: '#e8b93e', glyph: '◉' },
};

// kind: 'event' cards are placed on the ring; 'intervene' cards are held for the intervene phase.
export const CARDS = {
  grow:    { name: '生長', suit: 'leaf',  value: 2, cost: 1, kind: 'event',     icon: '🌱', hint: '下一事件 +1' },
  split:   { name: '分裂', suit: 'leaf',  value: 1, cost: 2, kind: 'event',     icon: '⑂',  hint: '依你的事件數加分' },
  echo:    { name: '回響', suit: 'leaf',  value: 1, cost: 1, kind: 'event',     icon: '≋',  hint: '已觸發越多越強' },
  copy:    { name: '複製', suit: 'gem',   value: 1, cost: 2, kind: 'event',     icon: '⧉',  hint: '複製上一事件的收益' },
  preview: { name: '預演', suit: 'gem',   value: 2, cost: 1, kind: 'event',     icon: '◐',  hint: '下一個是對手 +2' },
  swap:    { name: '交換', suit: 'gem',   value: 2, cost: 2, kind: 'event',     icon: '⇄',  hint: '與下一事件換時值' },
  reverse: { name: '逆轉', suit: 'swirl', value: 2, cost: 1, kind: 'event',     icon: '↺',  hint: '對調下兩個觸發' },
  reforge: { name: '重構', suit: 'swirl', value: 2, cost: 2, kind: 'event',     icon: '⚙',  hint: '因仍在則 +2' },
  paradox: { name: '悖論', suit: 'swirl', value: 1, cost: 3, kind: 'event',     icon: '🌀', hint: '+4，但抹除自己的因' },
  accel:   { name: '加速', suit: 'flame', value: 1, cost: 2, kind: 'event',     icon: '»',  hint: '下一事件再觸發半次' },
  devour:  { name: '吞噬', suit: 'flame', value: 2, cost: 3, kind: 'event',     icon: '◍',  hint: '吞掉前一事件並奪其值' },
  stasis:  { name: '停滯', suit: 'flame', value: 2, cost: 1, kind: 'event',     icon: '▣',  hint: '自己與因不可被抹除' },
  anchor:  { name: '錨定', suit: 'ring',  value: 0, cost: 1, kind: 'intervene', icon: '⚓', hint: '救回一個悖論事件' },
  sever:   { name: '剪除', suit: 'ring',  value: 0, cost: 2, kind: 'intervene', icon: '✂',  hint: '抹除一個對手事件' },
  rewind:  { name: '回溯', suit: 'ring',  value: 0, cost: 2, kind: 'intervene', icon: '⟲',  hint: '復原一個被抹除事件' },
};

export const EVENT_TYPES = Object.keys(CARDS).filter((k) => CARDS[k].kind === 'event');
export const INTERVENE_TYPES = Object.keys(CARDS).filter((k) => CARDS[k].kind === 'intervene');

// A fresh shuffled deck: two copies of every event, two of every intervention.
export function buildDeck(rng) {
  const deck = [];
  for (const t of EVENT_TYPES) deck.push(t, t);
  for (const t of INTERVENE_TYPES) deck.push(t, t);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

// Deterministic RNG so screenshots and tests are reproducible.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
