# Testing the remaining 26 drawing tools

On 31 December 2026 (UTC) we followed up on every entry in the [survey](EDITOR-SURVEY-2026-12-31.md) that had only published evidence. **We ran 16 tools and checked access to ten more.** The [inventory](editor-survey-2026-12-31.csv) gives the release sources, test routes and outstanding questions.

- Fourteen tools produced a pair of 2D drawings. In the 28 results, 23 saved records matched the reference identity. Three editors lost paclitaxel stereochemistry on export. For the two SLICE Designer projects we examined the native data and reopened the files separately.
- Eight tools displayed cholesterol in 3D, including two that supplied no 2D drawings. Six saved models recovered the reference identity from coordinates. Two had different stereochemistry. ChemDraw-RS also attempted the task but produced no usable model.
- The [gallery](https://atlas.reshiki.com/drawings/) includes 31 successful images and five images of failed attempts from this follow-up. The five are Kekule Sketch’s paclitaxel, both ChemDraw-RS drawings and two cholesterol models. A gallery result describes the drawing or model. A separate label describes the exported chemistry. See moiety for an example where they differ.

The [feature comparison](https://atlas.reshiki.com/compare/?tools=formula,chemkova,kekule-sketch,chemol,ketcher-in-rust,chemdraw-rs,valence-studio,molecule-workbench,ketcher-desktop,wa-chem) includes ten of these 16 tools. We recorded 66 hands-on feature results across the ten, with 53 positive results, 12 partial results and one negative result. The six specialized tools have their own profiles and gallery images.

## Method

We used the [same fixtures](https://github.com/Ameyanagi/chemical-drawing-atlas/tree/7027af623f041f96cfacf62aeda1525d23e7f29e/evidence/fixtures) on macOS 27.0.1 (Apple silicon) and Windows 11 Pro 26H2 (x64). We operated the desktop windows and browser editors with mouse and keyboard controls. MolQuill ran from its command line. We kept the default layout, including defects. We used zoom, fit, native exports and crops of the original views. ChemKova and SLICE Designer received 2D MOL files with supplied coordinates. All other 2D pairs began with SMILES.

We compared 63 outputs from the 2D checks with RDKit 2026.09.3. This count includes 25 MOL files, 20 SMILES strings, 12 CDXML files and six SDF files. It includes the MOL saved after reopening Ketcher Desktop’s paclitaxel CDXML and eight follow-up outputs from WA Chem. We counted each representation separately. In 59 cases both the [reference InChIKey](fixtures/index.json) and canonical isomeric SMILES matched. The other four retained the connectivity but lost all 11 assigned centers. These were Kekule Sketch’s MOL and SMILES, ChemDraw-RS’s MOL and moiety’s SMILES. We found no explicit mixture or relative stereo group in these records.

For [saved 3D models](coordinate-checks.json) we [reassigned stereo from the coordinates](../scripts/evidence/check-coordinates.py) independently of the labels on the original input. Cholesterol should recover `HVYWMOMLDIMFJA-DPAQBDIFSA-N` with eight assigned centers. Ketcher in Rust, Ketcher Desktop and Molecular Constructor used supplied 3D coordinates. The other five models started from SMILES. For Ketcher in Rust and Molecular Constructor we verified the displayed 3D model and saved coordinates, but could not confirm rotation by dragging. We count the images as successful views and flag the unverified interaction separately. Ketcher in Rust receives partial credit for the 3D feature.

## p169

**[Formula 0.0.209](https://github.com/Komnin1/formula/releases/tag/v0.0.209)** · [Drawings and features](https://atlas.reshiki.com/tools/formula/)

Both SVG exports came from the macOS editor. The upper ester group in paclitaxel is crowded. The V2000 MOL, SMILES and CDXML exports matched both molecules. The caffeine inspector showed its systematic and common names, C₈H₁₀N₄O₂, 194.0804 Da and isotope peaks with relative intensities. The caffeine PDF contained vector paths and text. The PNG lacked resolution metadata. Opening the cholesterol SDF produced a flat drawing.

## p170

**[ChemKova 1.0.3](https://github.com/emXXina/ChemKova/releases/tag/v1.0.3)** · [Drawings and features](https://atlas.reshiki.com/tools/chemkova/)

The macOS bundle identified build 5. The editor offered SMILES output but did not open the supplied SMILES files. We opened both V2000 MOL files and saved SVGs and new MOL files. Both records matched. The pictures show how the editor displays supplied coordinates, including the tightly spaced groups in the middle of paclitaxel.

## p171

**[Kekule Sketch 1.0.7](https://github.com/sachinharle/kekule-sketch/releases/tag/v1.0.7)** · [Drawings and features](https://atlas.reshiki.com/tools/kekule-sketch/)

The macOS editor wrote both PNGs. It reported C₈H₁₀N₄O₂ and 194.194 g/mol for caffeine. Paclitaxel retained its connectivity but lost all 11 assigned centers in MOL and SMILES. Generate 3D produced a rotatable MMFF94-minimized cholesterol model. The application reported a successful geometry check. The saved coordinates gave `HVYWMOMLDIMFJA-LFGIZHSOSA-N`, a different stereoisomer.

## p172

**[CheMol 0.1.0 prerelease](https://github.com/juanjosecas/chemol/releases/tag/v0.1.0)** · [Drawings and features](https://atlas.reshiki.com/tools/chemol/)

We built the tagged source on Windows. Both 2D structures matched in MOL, SDF and SMILES. The SVG, 300 dpi PNG and vector PDF exports retained the default layout, including the crowded paclitaxel methyl labels. Properties displayed formulas, molecular weights of 194.1940 and 853.9180 g/mol, and isotope peaks with relative intensities. The editor generated names for both structures within its limited naming rules. On separate canvases we drew single, double and triple bonds, solid and hashed wedges, wavy bonds, benzene, cyclohexane, and forward and equilibrium arrows.

The 3D optimizer uses geometric relaxation. The molecule rotated in depth and its SMILES still matched. We used the companion MOL for connectivity and examined the XYZ files before and after rotation. Both orientations inverted the centers at atom rows 2 and 12. The saved model gave `HVYWMOMLDIMFJA-FACRZSERSA-N`. Both MOL and SDF had nonzero Z coordinates despite 2D headers.

## p173

**[Ketcher in Rust 0.3.1](https://github.com/katalystnord/ketcher-rust/releases/tag/v0.3.1)** · [Drawings and features](https://atlas.reshiki.com/tools/ketcher-in-rust/)

We ran the Intel macOS build under Rosetta with a local launcher and the bundled Indigo library. We saved both SVGs and confirmed both MOL records, including all 11 centers in paclitaxel. The calculated values showed C₄₇H₅₁NO₁₄ and 853.331 Da. Cholesterol from SMILES appeared flat. Applying the 3D view to the supplied SDF retained nonzero Z values and all eight centers in a MOL labeled 2D. The release’s [rotation code](https://github.com/katalystnord/ketcher-rust/blob/v0.3.1/app/src/view3d.rs#L83-L92) passed its half-turn and full-turn test. We could not confirm a visible rotation by dragging in this window.

## p174

**[ChemDraw-RS 0.0.1](https://github.com/map-A/chemdraw-rs/releases/tag/v0.0.1)** · [Drawings and features](https://atlas.reshiki.com/tools/chemdraw-rs/)

This independent project is separate from Revvity ChemDraw. Both fallback layouts had severe overlaps, and parts extended outside the editor page. The gallery preserves the SVG exports. Caffeine matched in MOL even though its layout failed. Paclitaxel lost all 11 centers in MOL. The 3D panel returned invalid (`NaN`) coordinates for cholesterol from both SMILES and SDF. The tagged [conformer implementation](https://github.com/map-A/chemdraw-rs/blob/v0.0.1/crates/chemdraw-algorithms/src/conformer_3d.rs#L151-L183) uses geometric restraints. Neither input produced a model we could use, so the 3D feature failed this test. The two 2D input and exchange checks receive partial credit.

## p176

**[Valence Studio 39a7a46b69](https://github.com/Tongji-SESE-GuLab/Valence-Studio/tree/39a7a46b694e439401914d784cdf3b82177f56ee)** · [Drawings and features](https://atlas.reshiki.com/tools/valence-studio/)

We ran the web client and local chemistry service from source with RDKit 2026.09.3. Both drawings exported as SVG. MOL, SMILES and CDXML matched for each. The caffeine panel showed its formula and exact mass. The local calculation returned isotope peaks and intensities, and OPSIN verified the generated systematic name. The 3D calculation converged with MMFF94s at 104.9149 kcal/mol. We rotated cholesterol, captured the viewer’s own PNG and confirmed all eight centers in the MOL, SDF and XYZ exports.

## p177

**[Molecule Workbench 0.1.0](https://github.com/zeratul0608/marvin-new/tree/97ce8720b8f05a3f64f30d410c49603c27eff8f8)** · [Drawings and features](https://atlas.reshiki.com/tools/molecule-workbench/)

The local source build used RDKit WebAssembly. We used the chemical calculations extension to replace a blank drawing with each SMILES input. We saved both SVGs. Each molecule matched in four formats, V2000 MOL, V3000 MOL, SMILES and CDXML.

## p180

**[MolQuill 0.4.0](https://github.com/huangchengzhi123/molquill-chemdraw/releases/tag/v0.4.0)** · [Drawings](https://atlas.reshiki.com/tools/molquill/)

The portable command line ran on macOS with Python 3.12.15 and RDKit 2026.09.3. Its default studio style generated SVG, PNG and CDXML directly from SMILES. The paclitaxel SVG crowds several oxygen labels. Both CDXML files matched before and after MolQuill read and redrew them. This workflow has no editor window. We did not test the Windows CDX bridge.

## p181

**[MolForma 1.1.0](https://github.com/hnakada123/MolForma/releases/tag/v1.1.0)** · [Model](https://atlas.reshiki.com/tools/molforma/)

File → From SMILES built caffeine and cholesterol in the macOS 3D workspace. Paclitaxel returned “Cannot generate 3D coordinates”. The corresponding MOL opened in the 3D workspace. We found no separate 2D output for these drawings. We rotated cholesterol and recovered all eight centers from the 74-atom XYZ export.

## p183

**[Ketcher Desktop 3.21.0](https://github.com/katalystnord/ketcher-desktop/releases/tag/v3.21.0)** · [Drawings and features](https://atlas.reshiki.com/tools/ketcher-desktop/)

About showed Ketcher 3.21.0 and Indigo 1.49.0.0 in the stable macOS Electron build. The [3.23.0 release candidate](https://github.com/katalystnord/ketcher-desktop/releases/tag/v3.23.0-rc.1) is separate. Save As produced SVGs, and the SMILES, MOL and CDXML exports matched both references. We opened paclitaxel CDXML in a fresh document and saved a new V2000 MOL. All 11 stereocenters survived. Calculated Values showed C₈H₁₀N₄O₂, 194.194 g/mol and an exact mass of 194.080 Da. The SMILES view of cholesterol was flat. We rotated the supplied SDF in Miew and chose Apply. The 74-atom MOL had a 2D header, nonzero Z coordinates and the correct eight centers.

We opened each query as a separate SMARTS file and inspected the [Daylight SMARTS output](https://atlas.reshiki.com/shots/ketcher-desktop/smarts/). RDKit counted the original and written queries against the same seven targets as the [earlier query checks](EDITOR-SURVEY-2026-12-31.md#smarts).

| Input | Written SMARTS | Cyclohexanone | Caffeine | Acetone |
| --- | --- | --- | --- | --- |
| `[#6;R](=[#8])` | `[#6;x4]=[#8]` | 1 → 0 | 2 → 0 | 0 → 0 |
| `[#6;!R](=[#8])` | `[#6;!x]=[#8]` | 0 → 0 | 0 → 0 | 1 → 1 |

Cyclohexanol, pyridine, methylamine and cyclohexene gave zero matches throughout. The ring query lost all three expected matches. The non-ring control retained its count on this panel. The test covers conversion only. Editing individual clauses and reopening a saved project are separate questions.

## p184

**[SLICE Designer, Windows release 1.0.3](https://github.com/tarasovan/SLICE-public/releases/tag/v1.0.3)** · [Drawings](https://atlas.reshiki.com/tools/slice-designer/)

The Windows package and binary both reported 1.0.0. The window title displayed 1.3. The editor rejected both SMILES drops and accepted the MOL files. The pictures are unscaled crops of the two original views. The first JSlice projects preserved the embedded atom tables, bond orders and wedges. Their companion SLICE files were empty. After reopening and saving the projects again, caffeine had become 14 carbon atoms and paclitaxel 62 carbon atoms, with only single bonds and no stereo bonds. We report the native-file inspection separately because we had no standard molecular output to compare.

## p185

**[moiety 0.6.0](https://github.com/fuyu-myk/moiety/releases/tag/v0.6.0)** · [Drawings](https://atlas.reshiki.com/tools/moiety/)

The JavaScript in the [hosted playground](https://fuyu-myk.github.io/moiety/) matched the release. The images come from the rendered SVGs. The output SMILES for caffeine matched the reference. The paclitaxel SVG showed six solid wedges and five hashed wedges, yet the output SMILES omitted all 11 stereocenters. The drawing and the text export warrant different results.

## p189

**[WA Chem web 0.1.81](https://github.com/huluxiaohuowa/wachem-web/releases/tag/v0.1.81)** · [Drawings and features](https://atlas.reshiki.com/tools/wa-chem/)

The [deployment package](https://github.com/huluxiaohuowa/wachem-web/releases/tag/v0.1.81) supplied version 0.1.81, also displayed in About. We ran its web client locally in temporary guest mode. The ARM web image was tagged `arm_20261012`. The release sets the displayed version through the runtime configuration. The client loaded RDKit WebAssembly. Its bundled notice identified [RDKit 2026.03.6](https://github.com/rdkit/rdkit/blob/Release_2026_03_6/license.txt) under BSD-3-Clause. The web bundle contains calls to the RDKit SMILES and MOL writers. The [native Apple release](https://apps.apple.com/us/app/wa-chem/id6809643025) was 0.1.80 and uses its own chemistry implementation.

**File exchange.** In Chromium the editor flagged caffeine in red. Both SVG exports preserve the original views. The original MOL, SMILES and CDXML exports matched both molecules. We then opened each CDXML file and saved MOL, opened each MOL file and saved SDF, and opened each SDF file and saved SMILES. All six outputs matched, including the 11 paclitaxel stereocenters. The caffeine PNG was 682 × 586 pixels. It had no resolution metadata, and every pixel was opaque. The [documented transparent copy](https://github.com/huluxiaohuowa/wachem-web/blob/v0.1.81/README.md#L33) uses a separate selection command.

**Two records in one SDF.** We put caffeine first and paclitaxel second. Import Document reported two records and opened only the first. [Import SDF as new asset](https://atlas.reshiki.com/shots/wa-chem/multi-sdf/) listed both molecules. We opened each by double-clicking its entry and read the SMILES back. Both matched. The document panel showed C₈H₁₀N₄O₂ and 194.19 for caffeine and [C₄₇H₅₁NO₁₄ and 853.92 for paclitaxel](https://atlas.reshiki.com/shots/wa-chem/formula-mass/).

**Drawing controls.** On separate canvases we placed cyclohexane, Kekulé benzene and a furan template. We changed a single bond to double, then triple and back to single. Each change updated the hydrogen count. We applied [solid and hashed wedges and a wavy bond](https://atlas.reshiki.com/shots/wa-chem/stereo-bonds/) to a six-membered ring. Pointing at a carbon and typing N changed C₆H₁₂ to C₅H₁₁N. We switched a test document between the ACS 1996 and WA styles. In a second guest session in Safari, dragging produced forward, equilibrium and resonance arrows and a zigzag chain of 15 carbons and 14 bonds.

**Scope.** The web client was available without payment or sign-in. A full server installation needs extra services for [naming](https://github.com/huluxiaohuowa/wachem-web/blob/v0.1.81/docs/iupac-conversion-plan.md#L20-L26) and [image recognition](https://github.com/huluxiaohuowa/wachem-web/blob/v0.1.81/README.md#L36-L40). The name dialog could not reach its API in our client-only setup and the recognition panel showed no model ready. Both capabilities remain documentation-based. We did not test the paid Apple app.

## p193

**[Molecular Constructor desktop 2.0.0](https://molconstr.com/download/)** · [Model](https://atlas.reshiki.com/tools/molecular-constructor/)

The macOS application did not open our SDF directly. Following its [native format](https://molconstr.com/faq/) and packaged examples, we copied the three SDF models into MC files, preserving every element and coordinate and translating the bond table to zero-based endpoints and the corresponding bond orders. All three opened in the 3D workspace. We used the program’s screenshot command for cholesterol.

Save As retained the atom order and all 77 bonds, rounding each coordinate to three decimals with a maximum change of 0.0005 per component. We copied the 74 saved atom rows to XYZ without optimization. All eight centers matched. This checks a supplied model. We could not confirm pointer rotation in this session. The Android 1.5.4 and iOS 1.5.1 editions were outside this run.

## p196

**[DataWarrior 6.7.4](https://openmolecules.org/datawarrior/download.html)** · [Drawings and model](https://atlas.reshiki.com/tools/datawarrior/)

The macOS installer provided 6.1.0. Its update service offered [6.7.4](https://openmolecules.org/datawarrior/update/datawarrior_v06.07.04.jar) as a separate 59,107,003-byte download with SHA-256 `7c0c6f948808a41d170d9a5fc7d1fe3bc8da712269084df49f3c1097ba708d28`. We pointed the launcher in an isolated application copy at that unmodified JAR. About confirmed 6.7.4, built 7 December 2026.

The table recognized SMILES, and both 2D V3000 SDF records matched. The gallery shows crops of the editor in its original dark colors. Generate Conformers produced a low-energy cholesterol conformer with MMFF94s+ minimization. We rotated it in the detail pane and exported the 3D column separately. The 74-atom, 77-bond record retained all eight centers.

## Access checks

We checked these routes on the same date. No editor ran through them. The profiles retain the publisher evidence and display the specific access requirement. No store images count as atlas drawings.

| Product and source | What stopped the test |
| --- | --- |
| [Bondline 1.0.2](https://apps.apple.com/us/app/chemical-structure-bondline/id6842694685) | The iPad app appeared in the signed-out Mac App Store. Structure and vector export also require membership. |
| [MolVanilla 1.4](https://apps.apple.com/us/app/molvanilla-molecule-editor/id6806997847) | The store offered the iPad app on Apple silicon. No signed-in installation was available. |
| [ChemCreate 1.0](https://apps.apple.com/us/app/chemcreate/id6822207195) | The store required a paid download. |
| [FlaskConnect 1.2.0](https://apps.apple.com/us/app/flaskconnect-chemistry-draw/id6792490928) | Structure drawing and opening chemistry files require Pro. We also checked the [Windows store](https://apps.microsoft.com/detail/9pj5zkf3mls3?hl=en-US&gl=US). |
| [C.chem 2.1](https://apps.apple.com/us/app/c-chem-organic-chemistry/id6804392281) | The Mac App Store was signed out. We had no Android test device. |
| [Chem Draw touch 5.0.0](https://play.google.com/store/apps/details?id=com.jumpjones.exwmolchem&hl=en&gl=US) | The paid Android app required a purchase and a compatible device. |
| [SMARTSeditor](https://www.zbh.uni-hamburg.de/en/forschung/amd/software/smartseditor.html) | The University of Hamburg requires registration for the NAOMI suite. |
| [OECD QSAR Toolbox 4.9.1](https://qsartoolbox.org/download/) | The Windows installer link redirected to an account sign-in page. |
| [Molsoft ICM Molecular Editor](https://www.molsoft.com/feature-comparison.html) | The free ICM Browser excludes this desktop editor. We had no licensed editing edition. [3.9-5a](https://www.molsoft.com/icm/release-notes.html) is the suite version. |
| [CCDC ConQuest 2026.3](https://www.ccdc.cam.ac.uk/media/release-installation-notes-1.pdf#page=5) | CCDC [requires a customer number and activation key](https://support.ccdc.cam.ac.uk/support/solutions/articles/103000306198-how-do-i-obtain-conquest-mogul-or-gold-) to request the installer. |
