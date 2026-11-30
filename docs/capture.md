# Capture the portfolio GIF

The capture uses the local Vite server, Chromium and FFmpeg. Install
Chromium with `npm.cmd exec -- playwright install chromium` and make
`ffmpeg` available on PATH. From the repository root run:

```powershell
node tooling/capture-showcase.mjs
```

The script opens a capture-only page at `?capture=1` and renders the
[six-round showcase](../tests/golden/fixtures/five-echo-showcase.json) using
the game's renderer and replay session. All five Echo slots receive credit
for a kill on tick 75. The GIF shows the round-six cut and its slow motion,
then edits in the real round-five timeout and rewind. That edit preserves the
game rule that clearing a wave ends the attempt. The script checks both
transitions before encoding seven seconds at 24 fps with no gameplay HUD.
[Capture script](../tooling/capture-showcase.mjs)

For ordinary gameplay captures open the preview with `?capture=1`. Combine
it with `wave=1` through `wave=12` to pick a starting wave. Capture uses the
campaign seed and hides the HUD, timer, hints and debug panel.
[Launch options](../src/app/launch-options.ts)
