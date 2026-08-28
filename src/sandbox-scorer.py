#!/usr/bin/env python3
"""
sandbox-scorer.py — weighted supply-chain risk scorer for ShadowDeps.

The ShadowDeps root agent merges the four parallel sub-agent reports
(typosquat, CVE, abandoned, license) into a JSON file and runs this script
inside the TrueForge sandbox (Code Mode). The script computes a weighted
per-dependency risk score and an overall project score.

Weights (per the ShadowDeps spec):
    typosquat  40%
    CVE        30%
    abandoned  20%
    license    10%

Usage:
    python3 sandbox-scorer.py <findings.json> [--json]

Input JSON shape:
{
  "project": "demo-app",
  "dependencies": [
    {
      "name": "expresss",
      "version": "^1.0.0",
      "flags": {
        "typosquat": {"risk": 1.0, "detail": "distance 1 from express"},
        "cve":      {"risk": 0.0, "detail": "no known CVE"},
        "abandoned": {"risk": 0.0, "detail": "actively maintained"},
        "license":  {"risk": 0.0, "detail": "MIT"}
      }
    }
  ]
}

Each flag is a dict with a `risk` float in [0, 1] and a `detail` string.
Missing flags default to 0.0 risk.
"""

import argparse
import json
import sys

WEIGHTS = {
    "typosquat": 0.40,
    "cve": 0.30,
    "abandoned": 0.20,
    "license": 0.10,
}

RISK_LABELS = [
    (0.0, "LOW"),
    (0.34, "MEDIUM"),
    (0.67, "HIGH"),
    (0.9, "CRITICAL"),
]


def risk_label(score: float) -> str:
    for threshold, label in RISK_LABELS:
        if score < threshold:
            return label
    return RISK_LABELS[-1][1]


def score_dependency(dep: dict) -> dict:
    flags = dep.get("flags", {})
    weighted = 0.0
    breakdown = {}
    for dim, weight in WEIGHTS.items():
        entry = flags.get(dim, {})
        risk = float(entry.get("risk", 0.0)) if isinstance(entry, dict) else 0.0
        risk = max(0.0, min(1.0, risk))
        weighted += weight * risk
        breakdown[dim] = {
            "weight": weight,
            "risk": risk,
            "detail": entry.get("detail", "") if isinstance(entry, dict) else "",
        }
    return {
        "name": dep.get("name", "?"),
        "version": dep.get("version", "?"),
        "score": round(weighted, 3),
        "label": risk_label(weighted),
        "breakdown": breakdown,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("findings", help="Path to merged findings JSON")
    parser.add_argument("--json", action="store_true", help="Emit raw JSON output")
    args = parser.parse_args()

    try:
        with open(args.findings, "r", encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, json.JSONDecodeError) as exc:
        print(f"ERROR: could not read findings file: {exc}", file=sys.stderr)
        return 2

    deps = data.get("dependencies", [])
    scored = [score_dependency(d) for d in deps]

    if not scored:
        print("No dependencies to score.")
        return 0

    overall = round(sum(d["score"] for d in scored) / len(scored), 3)

    result = {
        "project": data.get("project", "unknown"),
        "overall_score": overall,
        "overall_label": risk_label(overall),
        "dependency_count": len(scored),
        "dependencies": scored,
    }

    if args.json:
        print(json.dumps(result, indent=2))
        return 0

    # Human-readable table.
    print(f"\nShadowDeps Risk Report — {result['project']}")
    print(f"Overall project risk: {result['overall_score']} ({result['overall_label']})")
    print(f"Dependencies audited: {result['dependency_count']}\n")
    header = f"{'DEPENDENCY':<24}{'SCORE':<8}{'LABEL':<10}{'TOP FLAG'}"
    print(header)
    print("-" * len(header))
    for d in sorted(scored, key=lambda x: x["score"], reverse=True):
        top = max(d["breakdown"].items(), key=lambda kv: kv[1]["risk"])
        top_detail = top[1]["detail"] or top[0]
        print(f"{d['name'][:23]:<24}{d['score']:<8}{d['label']:<10}{top_detail[:40]}")
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
