# Foglight Airmail

![Competition](https://make.fun/badge/best-flight-game-20261219-1200.svg)
![Rank](https://make.fun/badge/best-flight-game-20261219-1200/alvinzen76-ui/foglight-airmail/rank.svg)
![Reward](https://make.fun/badge/best-flight-game-20261219-1200/alvinzen76-ui/foglight-airmail/reward.svg)

An original golden-hour propeller flight game built for the [Make the best flight game](https://make.fun/bounty/best-flight-game-20261219-1200) competition on make.fun.

Pilot the **Tern-7** coastal mailplane across the foggy islands of the Foglight Archipelago at sunset. Take off from Ternholm Airstrip, navigate past Osprey Point Lighthouse, Alderbrook River Village, Bramble Crest Pass, and Gull Haven's patchwork hills, thread glowing golden mail-rings in order while managing fuel and hull integrity, and bring your aircraft home for a smooth runway touchdown before dark.

## Features

- **Projected 3D Archipelago Engine**: Custom single-canvas 3D heightfield world rendered with directional golden-hour lighting, atmospheric distance fog, teal ocean with shimmering sun glitter, sandy coves, snow-free emerald ridges, patchwork fields, winding river with stone bridge, lit village cottages, pine forests, striped lighthouse with rotating light beam, volumetric clouds, and soaring seabirds.
- **Chase & Cockpit Views (`C`)**: Fly in sculpted 3D chase view with banking, pitch, control surfaces, retractable gear, drooping flaps, spinning prop disc, nav lights, and contrails — or switch into the illuminated cockpit with six live round instruments (Airspeed, Artificial Horizon, Altimeter, Heading DG with target bug, Vertical Speed, and Fuel/Throttle).
- **Three Mail Routes**:
  - **Morning Post (Easy)** — 6 rings across clear golden hour skies and a light 2-knot breeze.
  - **Fog Run (Medium)** — 9 rings through coastal fog banks with a 6-knot crosswind and a mid-route emerald fuel airdrop ring.
  - **Dusk Delivery (Hard)** — 12 rings under a low 5.5° sunset with an 11-knot crosswind and tight fuel management.
- **Complete Flight & Landing Loop**: Runway takeoff roll, coordinated turns, climb bleed and dive acceleration, stall recovery, ground effect, hull damage from ring-frame clips or terrain scrapes, runway refueling, PAPI approach lights, and touchdown grading (`SMOOTH` / `FIRM` / `HARD` / `BELLY`) with S/A/B/C mission grades.
- **100% Zero-Network Self-Contained**: Pure HTML5 Canvas, vanilla JavaScript, and procedural WebAudio synthesis (propeller engine hum, wind rush, ring chimes, touchdown thumps, stall warnings).

## How to Play

1. Serve `game/` from any static HTTP server (or open `game/index.html` in desktop Chrome).
2. Choose one of the three routes on the title screen and click **Launch Flight**.
3. On **Ternholm Runway**, hold **Shift** (or scroll mouse wheel up) to throttle up and pull back gently (**S** / **↓**) once past 55 KT to lift off.
4. Follow the golden compass caret, circular chart minimap, and pulsing golden beacon columns to thread every mail-ring in sequence. Center bullseyes award bonus points; clipping the outer brass frame damages hull integrity.
5. On longer routes, fly through the emerald-gold **Fuel Ring** (or make a pit stop on Ternholm Runway) to top up your tank.
6. After threading the final ring, line up with Ternholm Runway (green threshold lights & PAPI glide slope), lower **Landing Gear (`G`)**, extend **Flaps (`F`)**, reduce throttle, and touch down softly to earn an **S** grade.

## Controls

| Input | Action |
| --- | --- |
| `W` / `S` or `↑` / `↓` | Pitch nose down / up (`I` toggles pitch inversion) |
| `A` / `D` or `←` / `→` | Bank & coordinated turn / ground steering |
| `Shift` / `Ctrl` or `+` / `-` | Increase / decrease throttle |
| Mouse Drag | Virtual yoke steering (pitch & roll) |
| Mouse Wheel | Adjust throttle |
| `C` | Toggle Chase / Cockpit camera |
| `G` | Toggle Landing Gear (Up / Down) |
| `F` | Cycle Flaps (`0` / `1` / `2`) |
| `P` or `Esc` | Pause / Resume |
| `R` | Restart current route |
| `M` | Mute / Unmute WebAudio |

## License

MIT License — see [LICENSE](LICENSE).
