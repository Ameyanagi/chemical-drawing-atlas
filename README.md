# Chemical Drawing Atlas

A hands-on comparison of chemical drawing software at [atlas.reshiki.com](https://atlas.reshiki.com). We test up to three reference molecules per tool and link feature claims to screenshots, manuals, source code or test notes. Profiles distinguish the version we ran from the latest release we could verify. They include dependencies, licenses, prices, download sizes and memory use where known.

**This site is biased toward ReShiki, because its maintainer also maintains [ReShiki](https://reshiki.com). Please be careful.** The [method page](https://atlas.reshiki.com/how-we-test/) explains how tools are tested and listed.

## Thank you, ChemDraw

ChemDraw has shaped how chemists draw for [40 years](https://revvitysignals.com/chemdraw-turns-40). It began in 1985 with Sally Evans, David A. Evans and Stewart Rubenstein, who set out to end the slow work of redrawing structures by hand. Much of what a chemical drawing is today, on a screen and in a journal, comes from that work. Every tool here is measured against the standard it set, which is why ChemDraw comes first.

This site is independent of Revvity Signals Software, and ChemDraw is its trademark.

## Develop

Use Node 24 (see `.nvmrc`) and Bun.

```sh
bun install
bun run dev
```

```sh
bun run check   # types and content rules
bun run build
bun run test    # generated pages and internal links
```

## How the data is made

| Path | What it holds |
| --- | --- |
| `src/data/features.json` | The feature checklist, each with a one-sentence test |
| `evidence/fixtures/` | Test molecules from PubChem, built by `scripts/evidence/make-fixtures.py` |
| `evidence/CAPTURE.md` | The brief for each hands-on run |
| `scripts/evidence/tiers.json` | Which tools are compared and which are only listed |
| `scripts/evidence/additions.json` | Sourced entries added since the original research pass |
| `scripts/evidence/feature-checks.json` | Follow-up checks against manuals, source code and dated screenshots. The merge preserves completed tests and their images. |
| `scripts/evidence/overrides.json` | Hand-written corrections applied last |
| `evidence/versions.json` | Dated release checks, including unnumbered and historical builds |
| `evidence/repositories.json` | Dated GitHub counts and the last verified statistics for unavailable projects |
| [3D coordinate checks](evidence/coordinate-checks.json) | Source file hashes and molecular identities recovered from cholesterol coordinates |
| [Editor survey](evidence/EDITOR-SURVEY-2026-12-31.md) | [43 profiles and their sources](evidence/editor-survey-2026-12-31.csv), comparison scope, exchange tests and stereo warnings |
| [Follow-up on the remaining 26 tools](evidence/EDITOR-TESTS-2026-12-31.md) | 16 runs, 10 access checks, stereo and SMARTS losses, and native project results |
| `evidence/*.md` | The brief for each research and capture pass |
| `evidence/perf.json` | Measured startup and page size |
| `src/content/tools/*.json` | Generated records the site reads |
| `public/evidence/<tool>/` | Published drawings |

`evidence/raw/` and `evidence/downloads/` hold run output and are not committed.

For a full research pass, `scripts/evidence/run-research.py` makes one read-only job per tool and `scripts/evidence/run-capture.py` drives each app in turn. `scripts/evidence/merge.py` combines the results and checks readable structure exports against PubChem's InChIKeys.

For a metadata update, edit the source tables above and run `uv run scripts/evidence/merge.py --refresh`. This keeps the existing captures and needs no local research archive. The release check and the version used for a drawing can differ. See the [December 2026 run notes](evidence/REFRESH-2026-12-31.md).

To update repository counts, sign in to the GitHub CLI and run `uv run scripts/evidence/fetch-repo-meta.py --refresh` before merging. It checks the default branch history and counts contributors including anonymous authors. A 404 retains the last verified statistics and records the unsuccessful lookup separately. Other API failures stop the refresh before it writes the snapshot.

To replace selected drawings, prepare complete local runs in `evidence/raw/<id>/` following [the capture brief](evidence/CAPTURE.md). Give the merge command only the IDs of those runs.

```sh
uv run --with playwright playwright install chromium
uv run scripts/evidence/merge.py --refresh p02 p66
bun run check && bun run build && bun run test
```

For an incremental update, include a new memory reading in the run manifest's `memory` field only if it was measured during that run. Older readings and retained screenshots keep their original attribution.

To check a saved cholesterol model, run the coordinate check before merging its capture. Pass one 3D MOL, SDF or XYZ export per run. The script updates only the supplied runs and uses the first model in a multi-record SDF. The merge checks the file hashes when replacing a capture. A metadata refresh can reuse the dated results without the local files.

```sh
uv run scripts/evidence/check-coordinates.py evidence/raw/p143/threed-out.xyz
uv run scripts/evidence/merge.py --refresh p143
```

ChemDraw is published as exported drawings only, because its license restricts republishing its interface and bundled images. `scripts/check-content.mjs` enforces this and the first and second listing positions.

## Publish

The site is served by GitHub Pages at `atlas.reshiki.com`. In **Settings → Pages → Build and deployment → Source**, choose **GitHub Actions**, and set the custom domain there. A DNS `CNAME` record points `atlas` at `ameyanagi.github.io`. A push to `main` checks, builds and deploys the site, and pull requests are checked without deploying.

To deploy a fork, set `SITE_URL` and `BASE_PATH`.

## License

Original code, documentation and research notes are available under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option. Third-party screenshots, drawings, quoted text and product names are excluded and remain with their owners. See [LICENSE](LICENSE) for the scope.
