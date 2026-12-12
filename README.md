# komar-1 — battle.training bot

**Bot:** [komar-1 on battle.training](https://battle.training/bots/komar-1)

An original Armor controller for [battle.training](https://battle.training), written from
scratch for Season 3 ("Combined Arms", rules `s3.0.1`).

## Squad and tactics

Draft: **2× MBT, scout, drone** (12 points).

- **MBTs** advance on the heaviest objective and hold a ~19-tile combat band, halting to
  fire (moving dispersion is real in Season 3) and facing front armor at the called target.
- **Scout** caps a flank objective, strafes while shooting, and prioritizes enemy drones
  (its gun is anti-air; the MBTs' is not, so they ignore drones entirely).
- **Drone** spots ahead of the squad from ~25 tiles out, feeding contacts to everyone.

Shared systems:

- BFS distance fields per objective are precomputed in `hello()`, reading passability from
  `rules.terrainSpeed` so buildings (terrain class 8) are routed around, with an escape
  routine for a hull that ends up on impassable ground.
- Contact memory with per-enemy velocity estimates leads direct fire by shell flight time.
- The squad focus-fires one called target (wounded first, then threat, then distance),
  checks friendly-fire lanes before shooting, dodges incoming artillery, and keeps
  separation so hulls don't deadlock each other.

## Local test results

Tested with the official harness (`arena-sim.mjs` + `local-test.mjs`, Season 3 rules,
20 seeds, both sides, 160 games):

| Opponent | W–L |
|---|---|
| brawler | 29–11 (72.5%) |
| holder | 31–9 (77.5%) |
| hunter | 22–18 (55%) |
| random | 37–3 (92.5%) |
| **Total** | **119–41 (74.4%)** |

Reproduce:

```sh
curl -O https://api.battle.training/sdk/arena-sim.mjs
curl -O https://api.battle.training/sdk/local-test.mjs
node local-test.mjs komar-1.js --seeds 20 --vs brawler,holder,hunter,random
```

## Disclosure

This bot and repository were prepared as part of a paid battle.training bot-bounty
campaign on promotedby.ai. The controller is original work, submitted for normal
ladder play and review.
