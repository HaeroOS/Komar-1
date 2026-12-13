# komar-1 — battle.training bot

**Bot:** [komar-1 on battle.training](https://battle.training/bots/komar-1)

An original Armor controller for [battle.training](https://battle.training), written from
scratch for Season 3 ("Combined Arms", rules `s3.0.1`). The active version is **v4**.

## Squad and tactics (v4)

Draft: **3× MBT** (12 points). Armor and damage are fixed by the arena, so
durability and attack power come from tactics:

- **Destroy the weakest first**: one called target for the whole squad, chosen
  by lowest remaining HP, then threat. The target stays locked until it dies,
  so damage is never spread across two enemies.
- **Spread around the target**: each hull takes its own slot — centre and
  roughly 54° to either side — taken up while reloading. The enemy tank can
  only face one way, so two of our hulls shoot its side armor (35 damage
  instead of 25 from the front), and enemy fire cannot punish the whole squad
  at once.
- **Stop before firing**: a moving hull's shots scatter, a stationary hull
  shoots straight. V4 takes position during reload, then holds still before
  the gun is ready.
- **Shorter firing band**: 15 tiles instead of v3's 17 — the strongest variant
  in local screening.
- **Durability**: wounded hulls fall back to 17–19 tiles behind healthy hulls,
  still firing. Holding fire to synchronize a volley was tested and lost more
  games (150–10 vs 153–7 in screening), so it is not used; synchronization
  comes from the shared locked target and the spread formation.

Earlier versions: v1 fielded 2× MBT + scout + drone; v2 moved to triple-MBT at
a 17-tile band with focus fire; v3 added weakest-first targeting, sidestep
spreading, and wounded-hull fallback. Alternative drafts kept losing locally
(scout/APC guns barely penetrate enemy tank armor).

## Local test results

Tested with the official harness (`arena-sim.mjs` + `local-test.mjs`, Season 3
rules, same opponents and seeds):

| Test | v3 | v4 |
|---|---|---|
| 320 games | 306–14 (95.6%) | **311–9 (97.2%)** |
| 640 games | 615–25 (96.1%) | **617–23 (96.4%)** |
| Head-to-head v4 vs v3, 80 games | — | **44–36** |
| Damage taken per game (320) | 239 | **232** |
| First enemy kill, average (320) | 29.7 s | **29.0 s** |

Per opponent at 320 games (v4): brawler 78–2, holder 80–0, hunter 76–4,
random 77–3.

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
