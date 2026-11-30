# Release and deployment

The developer approved a public beta on the [Pages URL](https://nasserh1212.github.io/echoloop/)
on 2026-11-30 after accepting the automated checks. The verification branch
passed the Node checks, production build and Chromium and Firefox replay job.
The First-Impression Gate, Feel Gates 1 and 3, physical display smoothness,
the spatial overlay and human accessibility checks remain pending for
acceptance. [Verification run](https://github.com/NasserH1212/echoloop/actions/runs/46435648666) ·
[Pages deployment history](https://github.com/NasserH1212/echoloop/actions/workflows/deploy.yml)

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
