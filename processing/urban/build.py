"""Run from repository root: .venv/Scripts/python processing/urban/build.py --stage satellite"""
import argparse
from datetime import datetime, timezone

from config import OUTPUT
from common import merge_index


def main():
    parser = argparse.ArgumentParser(description="Prepare sourced urban/industry/satellite display artifacts")
    parser.add_argument("--stage", choices=["satellite", "ghsl", "denue", "all", "index"], default="all")
    parser.add_argument("--epochs", default="1975,2020", help="Historical GHSL years, comma separated")
    parser.add_argument("--since", default="2026-08-01")
    parser.add_argument("--areas", default="", help="Optional comma-separated satellite AOIs to resume")
    parser.add_argument("--until", default=datetime.now(timezone.utc).date().isoformat())
    args = parser.parse_args()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    if args.stage in {"satellite", "all"}:
        from satellite import build_satellite
        build_satellite(args.since, args.until, set(args.areas.split(",")) if args.areas else None)
    if args.stage in {"ghsl", "all"}:
        from ghsl import build_ghsl
        build_ghsl(tuple(int(value) for value in args.epochs.split(",")))
    if args.stage in {"denue", "all"}:
        from denue import build_denue
        build_denue()
    result = merge_index()
    print(f"Urban index: {len(result['layers'])} layers, {len(result['observations'])} observations, status={result['status']}", flush=True)


if __name__ == "__main__":
    main()
