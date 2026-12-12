# Worlds Online (web)

A browser port of the Sonic Worlds Next engine, with Firebase Authentication,
deployed on Vercel. The Godot project in the repository root stays as the
reference implementation while features are ported.

## Status

**Ported (barebones engine)**

| Godot source | Web port |
| --- | --- |
| `Scripts/Objects/PhysicsObject.gd` | `src/engine/physics.ts`: sensors, ground/wall/ceiling modes, sub-stepped movement, landing, ceiling attach |
| `Scripts/Player/Player.gd` (core) | `src/engine/player.ts`: constants, input encoding, `set_state`, `action_move`, `action_jump`, `land_floor`, bounds and death |
| `States/Normal.gd`, `Air.gd`, `Roll.gd`, `SpinDash.gd` | `src/engine/states/*`: same names and same math |
| TileMap collision polygons | `src/engine/terrain.ts`: a pixel solidity grid with cardinal sensor scans; surface angles are measured from the terrain itself |
| Camera code in `Player.gd` | `src/engine/camera.ts` |

Units follow the GDScript (speeds in px/s, i.e. per-frame values × 60, and
Godot's angle convention), so the remaining states can be ported line by line.
The simulation runs at a fixed 60 Hz, like the original.

**Not ported yet:** collision layers (needed for loops), Tails/Knuckles/Amy
abilities, shields, water, super forms, partner AI, objects (rings, monitors,
springs, enemies), gimmicks, audio, HUD, level loading from Godot scenes, and
sprites. The bundled Sonic sprite sheet and Emerald Hill Zone parallax art come from
the Godot project. Terrain and other gameplay objects remain procedural or
placeholder art until they are independently ported.

## Constructor mode

The **Constructor** tab (`#/build`) is a level editor. Levels are grids of
16×16 tiles. Each cell holds part of a piece (block, half block, one-way
platform, 45°/27°/14°/63° slopes, quarter pipes and rounded corners at 2, 4
and 8 tiles) flipped on X and/or Y. The grid is rasterized into the same
pixel terrain the physics uses, so built levels play exactly like the test
zone. **▶ Test** (or T) plays the level from the start point. Press it again
to go back to building.

Editing: left click places the selected piece, and dragging paints (larger
pieces tile edge to edge). Shift+drag fills a rectangle with a 1×1 piece.
Right click erases a whole piece. Middle drag or Space+drag pans, the wheel
zooms, and Ctrl+Z / Ctrl+Y undo and redo. The full key list is under the
canvas.

Levels autosave to this browser's `localStorage` (one level per account) and
can be exported and imported as JSON files. There is no cloud saving yet.

Level file (`worlds-online-level`, version 1):

```json
{
  "format": "worlds-online-level", "version": 1, "name": "My Level",
  "cols": 256, "rows": 48, "spawn": { "x": 64, "y": 684 },
  "pieces": ["block", "half", "platform", "slope45", "..."],
  "cells": [0, 11264, 256, 1024]
}
```

`cells` is run-length encoded, row by row, as `[value, count, …]` pairs. A
value is `0` for empty, otherwise `((piece + 1) << 8) | (part << 2) | flips`.
`piece` indexes the file's own `pieces` table, so the catalog can grow
without breaking old files. Piece ids must never be renamed. Imports are
validated, with a size cap of 65,536 cells.

## Local development

```bash
cd web
npm install
cp .env.example .env.local   # fill in your Firebase web app config
npm run dev
```

To work on the engine without a Firebase project, put `VITE_AUTH_DISABLED=true`
in `.env.local`. That skips the login screen locally. Production builds refuse
to start with it set.

```bash
npm test          # physics + level traversal tests (Vitest)
npm run build     # typecheck + production build into dist/
```

Controls: arrows/WASD to move, Z/X/C/Space to jump, down while running to
roll, hold down and tap jump then release down to spin dash, Enter/Esc to
pause, F3 for the debug overlay (hitbox and stats). Standard gamepads work.

## Firebase setup

1. Create a project at <https://console.firebase.google.com>.
2. **Build → Authentication → Get started.** Under *Sign-in method*, enable
   **Email/Password** and **Google**.
3. **Project settings → General → Your apps → Add app → Web.** Copy the config
   values into `.env.local`:
   - `VITE_FIREBASE_API_KEY` ← `apiKey`
   - `VITE_FIREBASE_AUTH_DOMAIN` ← `authDomain`
   - `VITE_FIREBASE_PROJECT_ID` ← `projectId`
   - `VITE_FIREBASE_APP_ID` ← `appId`
4. **Authentication → Settings → Authorized domains:** add your Vercel domains
   (`your-app.vercel.app` and any custom domain). `localhost` is there by default.

These values are public client configuration, not secrets. Once user data is
stored (saves, levels), protect it with Firestore/Storage security rules or
server-side ID-token checks. The login screen alone is not access control.

## Vercel setup

1. Import the GitHub repository in Vercel.
2. Set **Root Directory** to `web`. The framework (Vite), build command and
   output directory are read from `web/vercel.json`.
3. Under **Settings → Environment Variables**, add the four `VITE_FIREBASE_*`
   variables for Production and Preview. Do not add `VITE_AUTH_DISABLED`.
4. Deploy, then add the deployment domain to Firebase's authorized domains
   (step 4 above).

`vercel.json` sets `Cross-Origin-Opener-Policy: same-origin-allow-popups`,
which Google popup sign-in needs, plus basic security headers and long-term
caching for hashed assets.

## Layout

```
web/
  src/
    main.ts            app entry: auth gate → game
    auth/              AuthService interface, Firebase implementation, error messages
    ui/                sign-in, play and constructor screens, shared header, DOM helper
    engine/            DOM-free engine core (except game.ts, renderer.ts, input.ts)
      states/          player states, one file per GDScript state
      tiles.ts         constructor pieces and cell encoding
      tileMap.ts       tile levels: rasterizing, level file format
      editor.ts        constructor edit operations with undo/redo
      editorOverlay.ts grid, cursor ghost and start-point drawing
  test/                Vitest: sensors, movement, a bot run through the test level, constructor
```

## Player skins

The bundled player is Sonic, using `public/skins/player/Sonic.png` and
`public/skins/player/manifest.json`. Additional skins can be added under
`public/skins/player/`; the player falls back to the procedural placeholder if
no manifest loads successfully.

```json
{
  "image": "sheet.png",
  "animations": {
    "idle": { "frames": [{ "x": 0, "y": 0, "w": 32, "h": 40 }] },
    "walk": { "fps": 12, "speedScaled": true, "frames": [
      { "x": 0, "y": 40, "w": 32, "h": 40 },
      { "x": 32, "y": 40, "w": 32, "h": 40 }
    ] }
  }
}
```

- Poses: `idle walk run dash skid push crouch lookUp roll spinDash air`. Any pose
  left out uses the placeholder drawing.
- Frame `ox`/`oy`: the pixel in the frame that sits on the player's position
  (default: frame centre). The hitbox is 18×38 standing, 14×28 rolling (F3 shows it).
- Animation options: `fps` (default 10), `speedScaled` (faster with ground
  speed), `loop` (default true), `rotate` (follow the slope; default for walk/run/dash).
- Sprites should face right; they are mirrored when the player faces left.
