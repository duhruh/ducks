"""Stamp DriverVer in ducks_vac.inf from ui/package.json."""

import argparse
import datetime
import json
import re


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--template", required=True)
    parser.add_argument("--package-json", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--date", default="")
    args = parser.parse_args()

    with open(args.package_json, "r", encoding="utf-8") as f:
        pkg = json.load(f)
    match = re.match(r"^(\d+)\.(\d+)\.(\d+)", str(pkg.get("version", "0.7.0")))
    if match:
        driver_ver = f"{match.group(1)}.{match.group(2)}.{match.group(3)}.0"
    else:
        driver_ver = "0.7.0.0"

    date_str = args.date.strip() or datetime.datetime.now(datetime.timezone.utc).strftime("%m/%d/%Y")

    with open(args.template, "r", encoding="utf-8") as f:
        content = f.read()

    updated, count = re.subn(
        r"DriverVer\s*=\s*[^\r\n]+",
        f"DriverVer   = {date_str},{driver_ver}",
        content,
        count=1,
    )
    if count != 1:
        raise RuntimeError("Could not find DriverVer directive in INF template.")

    with open(args.out, "w", encoding="ascii", newline="\r\n") as f:
        f.write(updated)


if __name__ == "__main__":
    main()
