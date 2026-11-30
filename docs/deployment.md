# Release and deployment

The public [Pages URL](https://nasserh1212.github.io/echoloop/) returned HTTP
200 on 2026-11-30. The observed `origin/main` was `d29decb`. The final
workspace build is available from local preview. A Pages deployment and
developer confirmation of this build remain pending.

The release verification branch passed the Node checks, production build
and the Chromium and Firefox browser replay job. The First-Impression
Gate remains open before a merge to `main`.
[Verification run](https://github.com/NasserH1212/echoloop/actions/runs/46435133535)

1. In the repository's GitHub **Settings → Pages**, choose **GitHub Actions**
   under **Build and deployment → Source**.
2. Check that all fixture hashes are recorded. The explicitly delegated
   release recording filled 18 hashes, preserved four and registered 12
   campaign pars.
3. Run the Node and browser verifications. The browser suite is required in
   both Chromium and Firefox. CI rejects unrecorded fixtures.
4. Release through `main`. GitHub Actions builds with the `/echoloop/` base
   and uploads the checked artifact before Pages deploys it.
5. Confirm the deployed commit in Actions and open its live URL as the
   developer. Record the confirmation in the progress log.

The production artifact includes the project license, third-party notices,
and the self-hosted font licenses. [Build configuration](../vite.config.ts)

[CI workflow](../.github/workflows/ci.yml) ·
[Deployment workflow](../.github/workflows/deploy.yml) ·
[Progress](PROGRESS.md)
