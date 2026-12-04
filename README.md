# Grammar Streets

An open-world driving game set in Brisbane: Brisbane Grammar School and Spring Hill, Victoria Park / Barrambin, Roma Street and the CBD down to the river. It runs in the browser and is built with [three.js](https://threejs.org/).

The city comes from real data. The terrain is real elevation, with the climb from Roma Street up to Gregory Terrace and the hills of Victoria Park. Roads, footpaths, buildings, parks, rail lines and trees come from OpenStreetMap. It all uses the same materials and renderer as the original Times Square game, which is still included as a second level.

| Level | Address |
|---|---|
| Grammar Streets (Brisbane) | `/` (the default) or `/?level=brisbane` |
| Times Square | `/?level=city` |

### Rebuilding the Brisbane map

The processed map is checked in under `public/data/brisbane/`, so you only need these steps to refresh it from newer OpenStreetMap data:

```bash
node tools/brisbane/fetch-dem.mjs                          # elevation tiles (cached in tools/brisbane/cache)
NODE_USE_ENV_PROXY=1 node tools/brisbane/fetch-osm.mjs     # OpenStreetMap extract (needs: pip install osmium)
node tools/brisbane/build-map.mjs                          # writes public/data/brisbane/
```

The map frame is local metres around Roma Street / Spring Hill (−27.4635, 153.0210): +X is east, −Z is north and Y is height above sea level. It covers −27.4780, 153.0120 to −27.4480, 153.0330 (see `tools/brisbane/geo.mjs`).

---

*The original Times Square game:*

![Driving down 42nd Street](screenshots/driving.jpg)
![Times Square at night](screenshots/times-square-night.jpg)
![42nd Street at sunset](screenshots/42nd-street-sunset.jpg)

## Run it

You need [Node.js](https://nodejs.org/) 22.12 or later and [pnpm](https://pnpm.io/).

```bash
git clone https://github.com/pattssun/GTA-Times-Square.git
cd GTA-Times-Square
pnpm install
pnpm dev
```

Open the address that `pnpm dev` prints, usually http://localhost:5173, and click **Enter Times Square**. The first load takes a few seconds.

## Controls

| Key | On foot | In a car |
|---|---|---|
| W A S D | Walk | Accelerate, brake and reverse, steer |
| Shift | Sprint (hold) | |
| Space | Jump | Handbrake |
| F | Get in a car | Get out |
| Mouse | Look, left click to fire, right click to aim | Look around |
| R | Reload | |
| Q (hold) | Weapon wheel | |
| 1–8 | Fists, knife, pistol, rocket launcher, shotgun, rifle, sniper, grenades | |
| V | First or third person | |
| T / Y | Next time of day / rain on or off | |
| Esc | Pause menu, with the map, settings and full controls list | |

## Play with your phone

You can use your phone as the controller: tilt it to steer.

1. Connect your phone to the same Wi-Fi network as your computer.
2. In the game, press **K** to show a QR code.
3. Scan the code with your phone's camera.
4. Your phone warns that the connection is not private, because the game makes its own certificate. Accept the warning to continue.

## Credits and licence

The code is released under the [MIT licence](LICENSE). The MIT licence does not cover the assets. Each asset keeps its own licence, listed in [CREDITS.md](CREDITS.md). The title artwork and Port Authority textures are not licensed for reuse.

Some code comments mention build tools and asset sources that are not part of this repository.

This is a fan project. It is not affiliated with or endorsed by Rockstar Games or Take-Two Interactive. Grand Theft Auto is their trademark.
