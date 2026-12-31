# /// script
# requires-python = ">=3.12"
# dependencies = ["rdkit"]
# ///
"""Check cholesterol identity from saved 3D exports, independently of any linked 2D record.

    uv run scripts/evidence/check-coordinates.py evidence/raw/p143/threed-out.xyz
"""
import hashlib
import json
import sys
from datetime import date
from pathlib import Path

from rdkit import Chem, rdBase
from rdkit.Chem import rdDetermineBonds

evidence = Path(__file__).resolve().parents[2] / "evidence"
results = evidence / "coordinate-checks.json"
checks = json.loads(results.read_text()) if results.exists() else {}
if not sys.argv[1:]:
    sys.exit("Provide a 3D MOL, SDF or XYZ export from each run to check.")

for path in map(Path, sys.argv[1:]):
    run = json.loads((path.parent / "manifest.json").read_text())
    if path.stem != "threed-out" or path.parent.name != run["id"]:
        sys.exit(f"Expected a threed-out file in the matching run folder: {path}")
    sources = [path]
    if path.suffix == ".xyz":
        mol = Chem.MolFromXYZFile(str(path))
        if mol is None:
            sys.exit(f"Unreadable XYZ file: {path}")
        if any(atom.GetAtomicNum() == 1 for atom in mol.GetAtoms()):
            rdDetermineBonds.DetermineBonds(mol, charge=0)
        else:
            # Heavy atoms alone do not establish bond orders. Only use the companion
            # MOL graph when its atom order and every edge agree with the XYZ file.
            rdDetermineBonds.DetermineConnectivity(mol)
            sources.append(path.with_suffix(".mol"))
            graph = Chem.MolFromMolFile(str(sources[-1]))
            if (graph is None or mol.GetNumBonds() != graph.GetNumBonds()
                    or [a.GetSymbol() for a in mol.GetAtoms()] != [a.GetSymbol() for a in graph.GetAtoms()]
                    or any(not graph.GetBondBetweenAtoms(b.GetBeginAtomIdx(), b.GetEndAtomIdx()) for b in mol.GetBonds())):
                sys.exit(f"XYZ and MOL graphs disagree: {path}")
            graph.RemoveAllConformers()
            graph.AddConformer(mol.GetConformer())
            mol = graph
    elif path.suffix in (".mol", ".sdf"):
        # Use the first model for multirecord files.
        mol = Chem.MolFromMolFile(str(path), removeHs=False)
    else:
        sys.exit(f"Unsupported coordinate format: {path}")
    if mol is None or not mol.GetConformer().Is3D() or not any(z for _, _, z in mol.GetConformer().GetPositions()):
        sys.exit(f"No readable 3D coordinates in {path}")
    Chem.RemoveStereochemistry(mol)
    Chem.AssignStereochemistryFrom3D(mol, replaceExistingTags=True)
    checks[run["id"]] = {
        "testedOn": run["testedOn"], "testedVersion": run["testedVersion"],
        "checkedOn": date.today().isoformat(), "rdkit": rdBase.rdkitVersion,
        "sha256": {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sources},
        "atoms": mol.GetNumAtoms(), "inchiKey": Chem.MolToInchiKey(mol),
    }

results.write_text(json.dumps(dict(sorted(checks.items())), indent=2, ensure_ascii=False) + "\n")
