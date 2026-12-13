# komar-1 — battle.training bot

**Bot:** [komar-1 on battle.training](https://battle.training/bots/komar-1)

An original Armor controller for [battle.training](https://battle.training), written from
scratch for Season 3 ("Combined Arms", rules `s3.0.1`). The active version is **v3**.

## Squad and tactics (v3)

Draft: **3× MBT** (12 points). Armor and damage are fixed by the arena, so
durability and attack power come from tactics:

- **Focus fire on the weakest tank**: one called target for the whole squad,
  chosen weakest-first (lowest remaining HP fraction dominates the call, then
  threat, then distance), so all three guns finish the weakest reachable tank
  together instead of spreading damage. Absolute-HP targeting was tested and
  lost more games (hulls chased small units and ignored enemy tanks).
- **Spread when bunched**: hulls within 4.5 tiles of each other sidestep
  sideways while reloading, so concentrated fire and splash cannot punish the
  whole squad, without breaking the shared target.
- **Durability**: wounded hulls fall back to a longer firing band (19–21
  tiles, still in range) behind healthy hulls holding at ~17 tiles, front
  armor facing the target while holding to fire.
- BFS distance fields per objective are precomputed in `hello()`, reading
  passability from `rules.terrainSpeed` so buildings (terrain class 8) are
  routed around, with an escape routine for a hull that ends up on impassable
  ground. Contact memory with per-enemy velocity estimates leads direct fire
  by shell flight time; incoming artillery is dodged.

v1 fielded 2× MBT + scout + drone; v2 moved to triple-MBT at a 17-tile band.
For v3 every alternative draft was re-tested and scored worse locally
(2× MBT + APC 79.4%, 2× MBT + missile 89.4%, 2× MBT + artillery 73.8%).

## Local test results

Tested with the official harness (`arena-sim.mjs` + `local-test.mjs`, Season 3
rules, same opponents and seeds, 320 games):

| Opponent | v2 | v3 |
|---|---|---|
| brawler | 75–5 | **76–4** |
| holder | 77–3 | **79–1** |
| hunter | **75–5** | 73–7 |
| random | 74–6 | **78–2** |
| **Total** | **301–19 (94.1%)** | **306–14 (95.6%)** |

Damage taken per game also fell from 249 (v2) to 239 (v3).

Reproduce:

```sh
curl -O https://api.battle.training/sdk/arena-sim.mjs
curl -O https://api.battle.training/sdk/local-test.mjs
node local-test.mjs komar-1.js --seeds 40 --vs brawler,holder,hunter,random
```

## Disclosure

This bot and repository were prepared as part of a paid battle.training bot-bounty
campaign on promotedby.ai. The controller is original work, submitted for normal
ladder play and review.
