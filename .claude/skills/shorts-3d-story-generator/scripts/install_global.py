#!/usr/bin/env python3
"""Install (or update) this skill globally at ~/.claude/skills/shorts-3d-story-generator.

    python install_global.py [--with-deps]

Copies everything except generated/heavy folders (node_modules, out, public/runs, __pycache__).
An existing global node_modules is kept, so updates are fast. Without --with-deps, the first
render from the global copy installs the Remotion dependencies automatically (npm ci, 1-2 min).
"""
from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent
DST = Path.home() / ".claude" / "skills" / SRC.name
SKIP_DIRS = {"node_modules", "out", "runs", "__pycache__", ".remotion"}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--with-deps", action="store_true", help="run npm ci in the global copy now")
    a = ap.parse_args()
    if SRC == DST:
        print("[install] already running from the global location")
        return 0
    DST.mkdir(parents=True, exist_ok=True)
    copied = 0
    for p in SRC.rglob("*"):
        rel = p.relative_to(SRC)
        if any(part in SKIP_DIRS for part in rel.parts):
            continue
        q = DST / rel
        if p.is_dir():
            q.mkdir(parents=True, exist_ok=True)
        else:
            q.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(p, q)
            copied += 1
    # drop files that no longer exist in the source (never touches node_modules)
    removed = 0
    for q in sorted(DST.rglob("*"), reverse=True):
        rel = q.relative_to(DST)
        if any(part in SKIP_DIRS for part in rel.parts):
            continue
        if not (SRC / rel).exists():
            shutil.rmtree(q) if q.is_dir() else q.unlink()
            removed += 1
    print(f"[install] {copied} files -> {DST} ({removed} stale removed)")
    if a.with_deps:
        npm = shutil.which("npm") or shutil.which("npm.cmd")
        if not npm:
            print("[install] npm not found; dependencies will install on first render", file=sys.stderr)
            return 0
        r = subprocess.run([npm, "ci", "--no-audit", "--no-fund"], cwd=DST / "remotion-app")
        if r.returncode != 0:
            print("[install] npm ci failed", file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
