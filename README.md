# komar-1 — battle.training bot

**Bot:** [komar-1 on battle.training](https://battle.training/bots/komar-1)

An original Armor controller for [battle.training](https://battle.training), written from
scratch for Season 3 ("Combined Arms", rules `s3.0.1`). The active version is **v2**.

## Squad and tactics (v2)

Draft: **3× MBT** (12 points).

- The three MBTs advance together on the heaviest objective and hold a ~17-tile
  combat band, halting to fire (moving dispersion is real in Season 3) and facing
  front armor at the called target.
- The whole squad focus-fires one called target (wounded first, then threat, then
  distance), checks friendly-fire lanes before shooting, and keeps separation so
  hulls don't deadlock each other.
- BFS distance fields per objective are precomputed in `hello()`, reading
  passability from `rules.terrainSpeed` so buildings (terrain class 8) are routed
  around, with an escape routine for a hull that ends up on impassable ground.
- Contact memory with per-enemy velocity estimates leads direct fire by shell
  flight time; incoming artillery is dodged.

v1 fielded 2× MBT + scout + drone and struggled most against the hunter style.
Several legal drafts and range bands were tested locally; triple-MBT at a 17-tile
band was the clear winner.

## Local test results

Tested with the official harness (`arena-sim.mjs` + `local-test.mjs`, Season 3 rules,
same opponents and seeds for both versions, 320 games):

| Opponent | v1 | v2 |
|---|---|---|
| brawler | 61–19 | **75–5** |
| holder | 65–15 | **77–3** |
| hunter | 45–35 | **75–5** |
| random | 75–5 | 74–6 |
| **Total** | **246–74 (76.9%)** | **301–19 (94.1%)** |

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
