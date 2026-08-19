# Neon Subway Ghost

A **3D arena combat** game built in **Three.js**. You are **Conductor Orion**, a neon subway ghost, fighting through Terminal Abyss with your cooperative AI pet **Spark** (spirit cat).

Core hook: **order your pet** — Strike, Vortex, Shield, Recall — and swap its stance (Assist / Aggressive / Defend).

## How to run

```bash
cd /home/ubuntu/threejs_neonsubwayghost
chmod +x start.sh
./start.sh
```

Then open http://127.0.0.1:8765 in a browser. ES modules and textures will **not** load from `file://`.

Equivalent:

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

## Controls

| Input | Action |
|---|---|
| `W A S D` / arrows | Move |
| Mouse | Aim |
| `LMB` | **Lantern** beam (primary fire) |
| `RMB` | **Ticket Burst** (fan of tickets) |
| `Space` | **Ghost Dash** |
| `Shift` | **Thru-Rail** (phase, brief invuln) |
| `X` hold | **Ghost Train** (charged ultimate) |
| `Q` | Pet **Strike** (dash-hit locked target) |
| `E` | Pet **Vortex** (pull enemies) |
| `R` | Pet **Shield** (protect Orion) |
| `F` | Pet **Recall** (teleport to you) |
| `1` / `2` / `3` | Stance: Assist / Aggressive / Defend |
| Click stance / ability buttons | Same as keys |
| `Enter` | Start / ride again |

## How to play

Clear **10 waves** in Terminal Abyss. Glitch Specters swarm; **Void Rail Wraiths** appear as elite bosses (wave 5+). Hits build a **Spectral Combo**; when you and Spark tag the same target, **Pet Synergy** boosts crits.

- Integrity = your HP. Aether Mana fuels lantern, burst, phase, and the train.
- Spark has Spirit Vitality and four orderable abilities with cooldowns.
- Radar (top-right) shows you (cyan), Spark, specters (gold), and wraiths (magenta).

## HUD (matches the design mockup)

- Top left: Conductor Orion vitals + lantern / pet-link / shock-aura pills
- Left: Spectral Combo + pet synergy
- Top center: **NEON SUBWAY GHOST** · wave · score · objective
- Top right: engine/frame debug + radar
- Bottom left: AI Companion Spark panel (stance + Q/E/R/F)
- Bottom center: Void Rail Wraith integrity bar
- Bottom right: LMB / RMB / Space / Shift / X keybind strip
