# Performance

The reference run used a Windows 10.0.26300 desktop with an Intel Core Ultra 7
355, eight logical processors, and 15.61 GiB of RAM. It ran Playwright Chromium
159.0.8154.6 in headless mode with ANGLE SwiftShader at 960 × 620 and DPR 1.
The 16.7 ms p95 target is the frame budget for 60 Hz.

## Measurements

The harness starts campaign wave 1 from a fresh browser context and drives a
sequence of keyboard movements and dashes. It measures real animation-frame
intervals over eight seconds. It samples CPU step and render submission times
from the debug panel every 250 ms. Draw counts come from the WebGL draw methods.
Heap samples come from Chromium's JavaScript heap counter.

| Measurement                         |            M10 baseline | M11 with adaptive quality |
| ----------------------------------- | ----------------------: | ------------------------: |
| Frame intervals sampled             |                     457 |                       466 |
| Frame time p50 / p95                |          16.7 / 16.8 ms |            16.7 / 16.8 ms |
| Sampled sim step p50 / p95          |            0.0 / 0.1 ms |              0.0 / 0.1 ms |
| Sampled render submission p50 / p95 |            0.3 / 1.5 ms |              0.2 / 0.5 ms |
| Draw calls per frame p50 / p95      |                   3 / 3 |                     1 / 3 |
| Peak sampled entities / shards      |                  4 / 20 |                    4 / 20 |
| JS heap start / end / peak          | 7.91 / 9.11 / 10.23 MiB |   9.07 / 9.29 / 10.48 MiB |

The M11 sample transitioned from normal to low quality. CPU render submission
and median draw calls fell in this run. Frame p95 stayed 0.1 ms above the
target. The sampling resolution and run length limit that comparison. GPU
execution timing, long-term heap behavior, and physical 60, 120 and 144 Hz
display smoothness remain separate checks.

## Adaptive policy

The app samples the same rolling 120-frame buffer used by F1. It checks p95
every 250 ms while playing. After 2 seconds above 16.7 ms, it suspends bloom
and reduces the shard cap from 600 to 200, and shard emission to 40% of the
selected motion level. Six seconds at or below 15 ms restores both. The
user's bloom setting still applies. The policy affects presentation only.
[Controller](../src/app/loop/adaptive-quality.ts) ·
[Feedback pool](../src/fx/combat-effects.ts)

## Reproduce

```powershell
npm.cmd exec -- playwright install chromium
npm.cmd run build
npm.cmd run preview -- --host 127.0.0.1
```

In another terminal run `node tooling/performance.mjs`. An alternate preview
URL may be passed as the first argument. [Harness](../tooling/performance.mjs)
