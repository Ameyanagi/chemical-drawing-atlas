# Chemical drawing editor survey, 31 December 2026

Checked 31 December 2026 against the [atlas snapshot](https://github.com/Ameyanagi/chemical-drawing-atlas/tree/7de7a0d2337a5e6e49201b838fed41ad0ac23799), which contained 155 profiles and 53 watchlist entries.

**Start with [CSZ](https://lrones.github.io/csz/) and [Radicraft](https://lboujon.github.io/Radicraft/).** Both drew caffeine and paclitaxel from SMILES. Both generated cholesterol coordinates that recovered the full reference identity when read independently. ChemDraw recognized the CDXML structures exported by both CSZ and SnapDraw and warned about a stereobond in both paclitaxel drawings. For a simple 2D editor, [MolEdit](https://sbtimlee-git.github.io/moledit/) returned matching SMILES and MOL files for both molecules. For query editing, [BIME](https://asad.github.io/bime-dist/workbench.html) and [ChemEditor](https://quangtran2605.github.io/ChemEditor/molecule_drawing.html) offer particularly informative tests.

The [43-row inventory](editor-survey-2026-12-31.csv) distinguishes 41 previously unlisted candidates from two watchlist follow-ups, ChemEditor and SLICE Designer. All 43 have individual [atlas profiles](https://atlas.reshiki.com/). The [comparison](https://atlas.reshiki.com/compare/) includes 29 drawing applications and five embeddable editors from the survey. Nine related products have profiles explaining their specialized roles. Several use the same underlying editor. The rows record the source, available version information, access route, evidence and next test. A blank version means that no applicable number was confirmed.

**We ran 33 of the 43 tools.** Thirty produced both 2D drawings, two produced only a 3D view and one had a preset-only check. The gallery now holds 31 caffeine drawings, 30 paclitaxel drawings and 16 cholesterol views from this survey. The other ten profiles state the access requirement that prevented a run.

The initial round covered 17 tools. The first 14 paired tests yielded 60 molecular readbacks. Their full InChIKeys and canonical isomeric SMILES agreed with the fixtures. One V3000 file still described a mixture. A follow-up with cholesterol found the same issue. We ran two more editors locally in the [additional checks](#additional-checks-before-publication).

The [second round](EDITOR-TESTS-2026-12-31.md) covered the remaining 26 products. We ran 16, including two more on Windows. We found four paclitaxel exports from three editors that lost stereochemistry, a native project that lost atom and bond types on reopening, and two cholesterol models whose coordinates describe a different stereoisomer. The report identifies the files and the access checks.

## What the browser tests showed

Each of these 12 hosted editors returned a matching full InChIKey for both caffeine and paclitaxel on at least one readback. **ChemStudio’s V3000 export changed the stereochemistry.** See the example below. A match applies only to the specified output, and is independent of visual layout and file compatibility with other applications.

| Editor and build | Material checked | What stood out |
| --- | --- | --- |
| [CSZ](https://lrones.github.io/csz/) [1.0.0-rc.2](https://github.com/Lrones/csz/releases/tag/v1.0.0-rc.2) | Properties SMILES and two CDXML downloads | The paclitaxel CDXML yielded a single molecule with 62 non-hydrogen atoms, 68 bonds and 11 assigned centers. The 3D panel also exported MOL and XYZ. This build is a release candidate. |
| [Radicraft](https://lboujon.github.io/Radicraft/) [1.4.1](https://github.com/LBoujon/Radicraft/releases/tag/v1.4.1) | Canonical SMILES panel, cholesterol XYZ | Its local 3D view showed a 74-atom conformer. The [deployed commit](https://github.com/LBoujon/Radicraft/actions/runs/52842560611/job/163631186794) matched 1.4.1 even though GitHub designated 1.4.0 as latest. |
| [MolEdit](https://sbtimlee-git.github.io/moledit/) [a550bf8bded8](https://github.com/sbtimlee-git/moledit/tree/a550bf8bded8f5a6bde389c390962771fcf83863) | Canonical SMILES and MOL downloads | The Korean-language editor drew both from SMILES. The deployed revision identifies the build more usefully than the package placeholder `0.0.0`. The same account publishes [MolPly](https://github.com/sbtimlee-git/molply), already in the atlas. Their precise relationship is unconfirmed. |
| [SnapDraw](https://zogentry.github.io/snapdraw/) [1.16.0](https://github.com/zogentry/snapdraw/releases/tag/v1.16.0) | MOL, CDXML and SVG downloads from a blank canvas | The Rust/WebAssembly editor preserved paclitaxel’s molecular identity despite crowded labels and overlapping lines in the default layout. |
| [BIME](https://asad.github.io/bime-dist/workbench.html) [3.0.5](https://github.com/asad/bime-dist/releases/tag/v3.0.5) | SMILES and MOL output panels | The inspector reported one bond crossing for paclitaxel. The SMARTS API had separate round-trip problems. |
| [Plesiosaur](https://alleghenybio.github.io/plesiosaur/) [1.0.0](https://github.com/alleghenybio/plesiosaur/blob/cd1405d692344371ed77ea008cb38211e43305c4/package.json) | SMILES field after the editor normalized each input | An RDKit.js component for changing a molecule directly on a web page. The deployed package and README say 1.0.0. The only Git tag was 1.0.0-rc.1. |
| [Alchymist](https://alchymist.dev/editor) · hosted | Inspector SMILES | The [export dialog](https://alchymist.dev/guide/import-export.html) warned that physical unit metadata would be lost in CDXML. No CDXML output was verified for this editor. |
| [MyMol Web](https://chemillusion.com/products/mymol) · hosted | Editable MOL downloads from the [ChemIllusion generator](https://chemillusion.com/generator) | We cleared the sample, used Type and downloaded MOL without signing in. Ketcher supplied the canvas. Paclitaxel had an explicit absolute stereo group. |
| [Zephyrlea](https://mol-editor.zephyrlea.top/) [0.1.0](https://github.com/paliku520/zephyrlea-molecule-editor/tree/v0.1.0) | RDKit analysis panel SMILES, paclitaxel SVG and cholesterol view | This Kekule.js web build is pinned to 0.1.0. The [main branch](https://github.com/paliku520/zephyrlea-molecule-editor/blob/9bed98a06cf7a6d56d0b02901e7cee758ce1fae1/README.md#L113-L117) targets desktop. The panel returned the correct cholesterol key and showed a 74-atom model. We did not independently check its 3D coordinates. |
| [ChemStudio](https://chemstudio-workbench.vercel.app/) 0.3 | Analysis SMILES and the embedded Ketcher canvas MOL | This [workbench](https://github.com/suvradeepdatta7-lab/Chemstudio) is separate from Zoho ChemStudio. The canvas described a mixture for paclitaxel. |
| [ChemEditor](https://quangtran2605.github.io/ChemEditor/molecule_drawing.html) [1.0](https://github.com/QuangTran2605/ChemEditor) · previously watchlisted | Output text and embedded Ketcher canvas MOL | The linked editor worked at `/ChemEditor/`. The README’s `/ChemEditor-v1.0/` link returned 404. The [landing card](https://quangtran2605.github.io/ChemEditor/) mentioned OpenChemLib, but the running editor loaded Ketcher. |
| [MolPaintJS](https://ipb-halle.github.io/MolPaintJS/) [0.4.0](https://github.com/ipb-halle/MolPaintJS/releases/tag/v0.4.0) | MOL V2000 input and both V2000 and V3000 API outputs | All four files matched. Here the input supplied the coordinates, so this checks file exchange only. The running Info dialog and API identify 0.4.0. The deployment postdates that tag. |

**An extra preset check failed visually.** [Skeletal Studio](https://traophunggs.github.io/skeletal/) displayed the right caffeine formula, but the five-membered ring looked triangular in the SVG. Its [preset code](https://github.com/traophungGS/skeletal/blob/fd0a3e9a20de9ad55faa544ccfdc7cd8f17be224/index.html#L2024-L2069) places N7 on `p[5]` and N9 on `p[4]`. Those two bonds have zero length. This preset was excluded from the 12 paired browser tests.

## What the Windows tests added

Both products drew caffeine clearly and crowded labels and bonds on paclitaxel. Their 16 SMILES, MOL and SDF readbacks matched the reference keys and canonical isomeric SMILES. Windows 11 testing used fresh canvases and local SMILES conversion. Each package’s About screen agreed with the referenced version.

| Editor | What was run | Evidence and limits |
| --- | --- | --- |
| [HexaDraw 1.12.9](https://github.com/thgdsrbrANJOS/hexa-draw/releases/tag/v1.12.9) | Two local WPF source builds on Windows 11, driven with Windows UI Automation and keyboard and mouse input. We changed startup, registration, network access, file handling and capture settings to isolate the tests. | Paclitaxel showed colliding labels. The cholesterol model rotated in depth. Both the 3D MOL and SDF had 74 atoms and 77 bonds. Reassigning stereo from coordinates recovered all eight centers. These results apply to the test builds. Installer and Office behavior remain untested. |
| [ZyfoChem 1.1.1](https://github.com/Dudo-z/ZyfoChem/tree/81d79f30cc9748f40a12f4d37263af97470d0d4a) | Unmodified web assets in a local Windows Chromium session. About identified Ketcher 3.21.0 and Indigo 1.49.0. No release tag was found. The Windows launcher was not tested. | The editor showed one ABS marker. Its paclitaxel SVG contained 11 small `abs` labels. The V3000 file specified absolute stereo. We found a 3D validation option but no rotatable model in the menus examined. |

For HexaDraw, the initial build supplied the caffeine window and conversion menu. The second supplied the remaining evidence. These are captures of WPF window visuals, and some window text appears doubled. We used the project’s drawing and chemistry code in both builds. These checks do not establish identical behavior in a stock installation.

HexaDraw’s native SVG output omitted single bonds from both test molecules. The caffeine file contained eight stroked segments for the four double bonds and no single bonds. The [gallery](https://atlas.reshiki.com/tools/hexadraw/) uses the 600 dpi PNGs, which retained the single bonds. Crowding in the original paclitaxel layout remains visible.

## Opening exported CDXML in ChemDraw

In ChemDraw 26.1.0.6801 for macOS, we opened each of the four CDXML exports, selected the drawing and ran **Structure → Check Structure**. All four selections enabled chemical structure commands. ChemDraw reported no errors for either caffeine drawing. For both paclitaxel drawings it first warned that a stereobond connected two stereocenters. We stopped at that warning and closed the files without changes.

The CSZ paclitaxel CDXML contains two such hashed bonds (file IDs 87 and 141), and the SnapDraw CDXML contains one (ID 77). Those counts come from inspecting the bond endpoints in the files. The first warning alone cannot establish the total. These are depiction warnings. All four files yielded the expected reference keys in RDKit.

## Additional checks before publication

- We ran the [TSDraw standalone HTML file](https://github.com/zhaowenl-ux/tsdraw/blob/29bae8cc2af0745a3ee62ecd8c1b9ef85a67cfb8/release/tsdraw.html) locally. It reported 0.34. The source tree also mentions 0.35. Its native PNGs show the initial layout, including bond crossings in paclitaxel. Both SMILES and V2000 MOL outputs matched both references. We pasted the paclitaxel MOL into a fresh drawing and verified the exported SMILES again.
- The [packaged Chemica demo](https://github.com/emirbay/Chemica/blob/f6760c54e570d5e7855797a4bf59bc7a0c985c9a/demo/index.html) and its API reported 0.11.2 when run locally. SMILES, CDXML, V2000 and V3000 matched both reference molecules. We reopened paclitaxel CDXML and V3000 separately and recovered the same full key from each. The 2D editor’s V3000 output marked all 11 paclitaxel and eight cholesterol centers as absolute. The separate 3D MOL and SDF files used V2000. The editor flagged two pairs of crossing bonds and two atoms on unconnected bonds in the default paclitaxel layout.
- We reopened paclitaxel CDXML from [CSZ](https://atlas.reshiki.com/tools/csz/) and [Radicraft](https://atlas.reshiki.com/tools/radicraft/) in the originating editors. Each returned the reference structure in a new MOL file. We also reopened a caffeine SVG and extended a chain in CSZ. Radicraft recovered 62 editable atoms and 68 bonds from its paclitaxel SVG.
- We opened cholesterol in [MyMol Web](https://atlas.reshiki.com/tools/mymol-web/), [ChemStudio](https://atlas.reshiki.com/tools/chemstudio-workbench/) and [ChemEditor](https://atlas.reshiki.com/tools/chemeditor-quangtran/) and rotated each model. For these three tools and Zephyrlea we checked the linked 2D MOL or SMILES. For the other four cholesterol views we checked the 3D coordinates independently.
- ChemStudio’s cholesterol SMILES matched the reference. The 2D V3000 file assigned all eight centers to an AND group. Its paclitaxel file had the same problem at 11 centers.
- The [Android listing for Chem Draw touch](https://play.google.com/store/apps/details?id=com.jumpjones.exwmolchem&hl=en&gl=US) identified 5.0.0. Molecular Constructor showed [1.5.4 for Android](https://play.google.com/store/apps/details?id=com.alextepl.molconstr&hl=en&gl=US), [1.5.1 for iOS](https://apps.apple.com/us/app/molecular-constructor/id1299401504) and [2.0.0 for desktop](https://molconstr.com/download/). The inventory uses the Android edition of Chem Draw touch and the [tested desktop edition of Molecular Constructor](EDITOR-TESTS-2026-12-31.md#p193).

## Why a matching InChIKey can miss a problem

The [paclitaxel reference](fixtures/complex.smi) specifies a single stereoisomer. The following V3000 outputs all gave `RCINICONZNJXQF-MZXODVADSA-N` and 11 assigned centers. The V3000 collection records held different instructions.

| Source | Collection | Meaning |
| --- | --- | --- |
| MyMol Web, downloaded MOL | `MDLV30/STEABS` on 11 atoms | One specified stereoisomer |
| ZyfoChem, downloaded MOL | `MDLV30/STEABS` on 11 atoms | One specified stereoisomer |
| ChemStudio 0.3, Ketcher `getMolfile()` | `MDLV30/STERAC1` on 11 atoms | An AND group, representing a mixture |
| HexaDraw and MolPaintJS, V3000 output | No stereo collection and chiral flag 0 | No explicit absolute group to verify |

The ChemStudio canvas also displayed “AND Enantiomer”. [RDKit documents how enhanced stereo groups represent mixtures](https://www.rdkit.org/docs/RDKit_Book.html#support-for-enhanced-stereochemistry). The standard key alone did not expose this difference. Compare the stereo groups separately and repeat with a direct file download before assigning credit for absolute stereo. A missing group differs from an explicit mixture. The verifier records missing V3000 groups separately.

Four earlier cholesterol tests used the [supplied 3D SDF](fixtures/threed-3d.sdf) with a V2000 chiral flag of zero. Ketcher, ChemEdit, Chemeditor (Chemrise) and Molbrett exported V3000 with an AND group on all eight centers. The coordinates still matched. The atlas flags the difference from the single-isomer reference and records the input flag, since the input did not explicitly assert absolute stereo. The SMILES input in the ChemStudio test specified the individual centers directly.

## Cholesterol in three dimensions

CSZ and Radicraft exported 74-atom XYZ files. RDKit inferred bonds for a neutral molecule and recovered all eight assigned stereocenters and `HVYWMOMLDIMFJA-DPAQBDIFSA-N` in each case. CSZ’s MOL also matched. Its short header triggered a dimensionality warning in RDKit, which used the nonzero Z coordinates. Both HexaDraw files matched. In Chemica we checked the exported MOL and all 19 conformers in the SDF. Each had 74 atoms and 77 bonds and recovered all eight centers.

We [checked 34 saved models across the atlas](coordinate-checks.json), one per editor, including the four above. Twenty-eight matched. The coordinates from Kekule.js, BondForge, BondSmith, Kekule Sketch and CheMol gave different stereochemistry. XDrawChem’s exported model had different connectivity. In [BondSmith 1.3.3](https://atlas.reshiki.com/tools/bondsmith/) the linked MOL matched, while the XYZ coordinates reversed two centers. A checked 2D record alone cannot confirm a 3D model.

The [coordinate check](../scripts/evidence/check-coordinates.py) clears the saved stereo tags, assigns stereo from the coordinates and compares the full InChIKey. It uses the first model in an SDF. For the heavy-atom XYZ files from Chematic Draw and CheMol we used companion MOL bond orders after checking atom order and every edge. These checks assess molecular identity only. They do not measure geometric accuracy or conformer energy.

## SMARTS

[ReShiki issue 1868](https://github.com/Ameyanagi/ReShiki/issues/1868) proposes editing a ring carbonyl predicate and exporting the result. Compare **which molecules and atoms match** before and after editing. SMARTS atom numbers such as `[#7]` include aromatic nitrogen, whereas `N` means aliphatic nitrogen. The [Daylight specification](https://www.daylight.com/dayhtml/doc/theory/theory.smarts.html) defines these primitives.

We exercised the [BIME JavaScript API](https://asad.github.io/bime-dist/docs.html) on nine patterns against seven targets. We parsed, wrote, reparsed and counted mappings in BIME. We separately evaluated the original and written text with RDKit. Two of the nine patterns changed their matching counts in BIME itself. A third changed when RDKit compared the input and output. The targets were cyclohexanone, acetone, cyclohexanol, caffeine, pyridine, methylamine and cyclohexene.

| Input SMARTS | Written by BIME | Observation |
| --- | --- | --- |
| `[#6;R](=[#8])` | `[#6;R]=O` | Retained cyclohexanone and two caffeine matches, excluding acetone. |
| `[#6;!R](=[#8])` | `[#6;!R]=O` | Acetone alone matched before and after. |
| `[#7]` | `N` | Caffeine went from four matches to zero. Pyridine went from one to zero. Methylamine kept one. |
| `[#6]=[#8]` | `C=O` | Both caffeine carbonyl matches disappeared. The two simple ketones still matched. |
| `[N,O]` | `[#7,#8]` | RDKit went from two to six matches on caffeine and zero to one on pyridine. BIME already gave six and one on the input and kept those counts. |

The other four patterns covered a double bond between ring carbons, a recursive carbonyl, aromatic nitrogen and an oxygen bearing a hydrogen. The seven target counts agreed for those patterns. Equal counts on these probes cannot establish equivalence for arbitrary SMARTS.

In [Chemica 0.11.2](https://atlas.reshiki.com/tools/chemica/) we compared five queries on the same targets with RDKit. The ring carbonyl `[#6;R](=[#8])` became `[#6;x4]=[#8]`. That lost the one cyclohexanone match and both caffeine matches. The non-ring version `[#6;!R](=[#8])` became `[#6;!x]=[#8]` and still matched only acetone. Counts also held for `[#7]`, `[#6]=[#8]` and `[N,O]`.

In [ChemEditor](https://quangtran2605.github.io/ChemEditor/molecule_drawing.html), pasting the non-ring query and choosing **SMARTS** produced `[#6;!x]=[#8]`. RDKit kept only acetone on this panel. The default **SMILES** representation, `C=O`, also matched cyclohexanone. The ring query `[#6;R](=[#8])` [came back as `[#6;x4]=[#8]`](https://atlas.reshiki.com/shots/chemeditor-quangtran/smarts/), losing the cyclohexanone match and both caffeine matches. The chosen export format matters. This test covers conversion. Editing a predicate and saving and reopening a project still need separate checks.

The [Ketcher Desktop 3.21.0 file test](EDITOR-TESTS-2026-12-31.md#p183) reproduced the same loss of three ring carbonyl matches and retained the non-ring control.

For interface research, [Hamburg’s SMARTSeditor](https://www.zbh.uni-hamburg.de/en/forschung/amd/software/smartseditor.html) shows logical constraints and atom environments with positive and negative examples. The [OECD QSAR Toolbox](https://qsartoolbox.org/features/input/) embeds a dedicated editor in its subfragment search. [DataWarrior](https://openmolecules.org/help/chemistry.html) stores atom and bond query features. The [desktop ICM editor](https://www.molsoft.com/chemical-editor.html) and its [SMARTS search](https://www.molsoft.com/chemical-search.html) are distinct from the [Molsoft HTML5 editor](https://www.molsoft.com/moledit.html) in the atlas. Search or storage alone does not establish editable SMARTS interchange.

## From publisher claims to tests

The initial short list below records what the publishers advertised. The [follow-up report](EDITOR-TESTS-2026-12-31.md) covers the first three rows, the web edition of WA Chem and access checks for the mobile apps.

| Workflow | Candidates and reason to test |
| --- | --- |
| Exchange a complete drawing with ChemDraw | [Formula 0.0.209](https://github.com/Komnin1/formula/releases/tag/v0.0.209) documents CDX, CDXML, MOL and reaction files. Check page layout, reaction objects and stereo on a return trip. |
| Journal figures and 3D generation | [ChemKova 1.0.3](https://github.com/emXXina/ChemKova/releases/tag/v1.0.3) targets ACS-style figures and cropped PDFs. [Kekule Sketch 1.0.7](https://github.com/sachinharle/kekule-sketch/releases/tag/v1.0.7) describes an independent drawing implementation and RDKit-assisted 3D. |
| Native implementations | [CheMol 0.1.0](https://github.com/juanjosecas/chemol/releases/tag/v0.1.0) is a prerelease. [Ketcher in Rust 0.3.1](https://github.com/katalystnord/ketcher-rust/releases/tag/v0.3.1) is a port. [Ketcher Desktop](https://github.com/katalystnord/ketcher-desktop) wraps the browser editor in Electron. Its stable version was [3.21.0](https://github.com/katalystnord/ketcher-desktop/releases/tag/v3.21.0), with [3.23.0-rc.1](https://github.com/katalystnord/ketcher-desktop/releases/tag/v3.23.0-rc.1) available for testing. |
| Touch and handwriting | [Bondline 1.0.2](https://apps.apple.com/us/app/chemical-structure-bondline/id6842694685) puts structure and vector export behind membership. [MolVanilla 1.4](https://apps.apple.com/us/app/molvanilla-molecule-editor/id6806997847) advertises CDXML export. [WA Chem 0.1.80](https://apps.apple.com/us/app/wa-chem/id6809643025) adds on-device recognition. |
| Teaching and lab diagrams | [C.chem 2.1](https://apps.apple.com/us/app/c-chem-organic-chemistry/id6804392281) includes named projections and PDF output. [FlaskConnect 1.2.0](https://apps.apple.com/us/app/flaskconnect-chemistry-draw/id6792490928) combines apparatus and schemes. Its chemistry tools require Pro. |

The table above is based on publisher material. The inventory also covers Android apps and narrower integrations. Product names and versions need care. For example, [SLICE Designer’s 1.0.3 release](https://github.com/tarasovan/SLICE-public/releases/tag/v1.0.3) links to an installer named `SLICEDesigner-1.0.0.Setup.exe`. The [Windows test](EDITOR-TESTS-2026-12-31.md#p184) found 1.0.0 in the package and binary, and 1.3 in the window title. The [Heisenberg Draw repository](https://github.com/chaseeddie/Heisenberg-Draw) points to Octet Draw and was excluded pending evidence of an independent product.

### Two CDXML examples from the publishers

RDKit read 11 molecules from [Formula’s sample page](https://github.com/Komnin1/formula/blob/v0.0.209/examples/Examples.cdxml). One matched caffeine. Another had cholesterol’s connectivity with all eight centers unspecified. That observation applies only to the sample. In [MolQuill’s series](https://github.com/huangchengzhi123/molquill-chemdraw/blob/v0.4.0/gallery/series.cdxml), RDKit read three structures with the displayed molecular formulas and an S-configured center in each, consistent with the [input list](https://github.com/huangchengzhi123/molquill-chemdraw/blob/v0.4.0/examples/series.json). These examples are separate from the 60 readbacks generated during testing.

## Scope and reproduction

These details cover the initial round. The [second round has its own methods and file checks](EDITOR-TESTS-2026-12-31.md#method).

- We checked project and store listings, the release and tag lists of the 28 GitHub candidates, available deployment metadata and running UI labels. Nineteen GitHub searches returned 277 distinct repository names. We inspected metadata for 106 of those repositories and seven additional repositories for cross-checks. We also searched vendor sites, university documentation and mobile stores. The search prioritized active, accessible editors with reproducible workflows.
- The Windows inputs were pinned to [an earlier revision](https://github.com/Ameyanagi/chemical-drawing-atlas/tree/f34ff754d13eaf57d397271cf924efb017c8aa60/evidence/fixtures). The input files and reference index had identical checksums in both revisions. We used the [atlas fixtures](fixtures/index.json) for [caffeine](https://pubchem.ncbi.nlm.nih.gov/compound/2519), [paclitaxel](https://pubchem.ncbi.nlm.nih.gov/compound/36314) and [cholesterol](https://pubchem.ncbi.nlm.nih.gov/compound/5997). We used Chromium on macOS and the Windows workflows above. We preserved the initial layout. Zoom and fit were allowed. Only MolPaintJS received supplied 2D coordinates.
- RDKit 2026.09.3 read 26 SMILES strings, 18 V2000 and nine V3000 MOL files, one SDF, four CDXML files and two XYZ files. These 60 outputs include multiple representations of the same drawings. All full keys matched. One enhanced stereo difference requires review. Counting a typed input as an output would invalidate this test, so text results came from the rendered structure’s output or normalized field.
- File-based checks use RDKit as an independent reader. We opened four exported CDXML files in ChemDraw and closed them without saving. Reopening drawings in their originating editors was a separate check. The 60-output count covers the original tests, excluding those follow-ups and any publisher samples.
- Profiles distinguish hands-on tests, visible controls, documentation and source inspection. See the [test method](https://atlas.reshiki.com/how-we-test/), [version records](versions.json) and [feature checks](../scripts/evidence/feature-checks.json). A missing feature mark means the result was not established.
