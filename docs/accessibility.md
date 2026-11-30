# Accessibility and playtest checks

The Chromium browser check starts the game from the keyboard, verifies the
first dash and kill, opens the settings dialog from pause, checks initial focus,
remaps the dash key, enables high contrast, and checks the 150% root text size.
It also verifies the first Echo hint and the mobile keyboard notice. The check
uses a controlled clock for gameplay transitions. A human first impression
requires its own playtest. [Browser check](../tooling/browser-check.mjs)

- The title states the action required to clear the arena. The initial
  movement and dash hint stays until the first cut or the timer warning.
  The live player has a `YOU` marker and a filled silhouette. Overlapping
  Echoes grow outward as outlines without moving their simulation positions.
  [HUD](../src/main.ts) · [Actor view](../src/render/entity-views.ts)
- Settings provide three motion levels, system preference, volume and mute,
  shake, bloom, contrast, text size and physical key remapping. Full motion
  retains the cinematic effects. Minimal keeps the stationary grid and
  short fades. [Settings](../src/ui/settings-panel.ts) ·
  [Motion policy](../src/app/reduced-motion-policy.ts)
- Narration with a screen reader, human visual feel, and the First-Impression
  Gate remain pending. The MVP uses keyboard input.
