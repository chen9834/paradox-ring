// levels.js — the six wardens of the time ring, weakest to strongest.

export const LEVELS = [
  { name: '初環',     ring: 6,  oppLife: 12, skill: 0.15, oppName: '守環學徒', tutorial: true },
  { name: '雙環',     ring: 8,  oppLife: 16, skill: 0.35, oppName: '雙生守衛' },
  { name: '逆流',     ring: 9,  oppLife: 18, skill: 0.5,  oppName: '逆流祭司' },
  { name: '裂環',     ring: 10, oppLife: 20, skill: 0.65, oppName: '裂環騎士' },
  { name: '深淵環',   ring: 11, oppLife: 22, skill: 0.8,  oppName: '深淵守望者' },
  { name: '終焉悖論', ring: 12, oppLife: 24, skill: 0.95, oppName: '悖論之主' },
];

export const PLAYER_LIFE = 20;
export const MAX_LOOPS = 8;

// Sand (mana) refills each loop and grows slowly, so later loops hold bigger combos.
export function sandForLoop(loopIndex) {
  return Math.min(3 + loopIndex, 6);
}
