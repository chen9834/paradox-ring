# PARADOX 時間悖論

A time-ring causality card game. You and the Paradox Warden place event cards
on a circular timeline; when time runs, every event fires in ring order and
causality bites back.

## The core idea

Every event's **cause** is the nearest occupied slot behind it on the ring —
wrapping around, so the last event causes the first. Some events **erase**
others. An event whose cause chain contains an erased event is **paradoxed**
and fades at resolve, losing its gain. The loop's origin (lowest slot) is the
seam: paradox propagation stops there, so an erasure only breaks the segment
downstream of it — unless the origin itself is erased, which breaks the
whole loop. Devour splices itself into its prey's place in the chain; the
Paradox card gambles +4 by erasing its own cause.

## How a loop plays

1. **Place** — alternate placing event cards on empty ring slots, paying sand.
   A live preview simulates every placement and shows the score swing.
2. **Run** — a time cursor sweeps the ring; events fire in order, causality
   arcs light up, erasures cascade.
3. **Intervene** — each side may play one ring card: Anchor （錨定） saves a
   paradoxed event, Sever （剪除） erases an opponent event, Rewind （回溯）
   restores an erased one.
4. **Resolve** — paradoxed events fade; the higher score deals the difference
   as damage to the loser's hourglass. Empty the warden's hourglass to win.

## Cards

Twelve event types across four suits （葉 leaf, 菱 gem, 渦 swirl, 焰 flame):
生長 Grow, 分裂 Split, 回響 Echo, 複製 Copy, 預演 Preview, 交換 Swap,
逆轉 Reverse, 重構 Reforge, 悖論 Paradox, 加速 Accel, 吞噬 Devour,
停滯 Stasis — plus three intervention cards （錨定/剪除/回溯）.

Six wardens guard rings of 6 to 12 slots; the warden AI simulates every
placement with the same causality engine and telegraphs its pick.

## Layout

- `game/src/cards.js` — card definitions, suits, deck building
- `game/src/causality.js` — the pure time-ring engine (causes, erasure, paradox, resolve)
- `game/src/levels.js` — the six wardens
- `game/src/ai.js` — the warden's simulated placement and intervention choices
- `game/src/render.js` — ring, hands, causality arcs, floaters
- `game/src/main.js` — match flow: place → run → intervene → resolve
- `game/src/shots.js` — deterministic screenshot staging
- `tests/causality.test.mjs` — engine unit tests (`node --test tests/causality.test.mjs`)

Play: serve `game/` with any static server and open `index.html`.
