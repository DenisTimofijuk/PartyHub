#!/usr/bin/env python3
"""Offline Codenames inventory importer and review sheet. Requires Pillow only here."""

import argparse
import hashlib
import html
import io
import json
import os
from pathlib import Path
from urllib.parse import quote

from PIL import Image, ImageOps

SIZE = (512, 512)
SUFFIXES = {".jpg", ".jpeg", ".png", ".webp"}
NEAR_DISTANCE = 5


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_inventory(directory):
    path = directory / "inventory.json"
    if not path.exists():
        return {"version": 1, "pictures": []}
    data = json.loads(path.read_text(encoding="utf-8"))
    if data["version"] != 1 or not isinstance(data["pictures"], list):
        raise ValueError(f"Unrecognized inventory format: {path}")
    return data


def write_inventory(directory, inventory):
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / "inventory.json"
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(inventory, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def normalize(data):
    with Image.open(io.BytesIO(data), formats=["JPEG", "PNG", "WEBP"]) as opened:
        if getattr(opened, "n_frames", 1) != 1:
            raise ValueError("use a static picture")
        image = ImageOps.exif_transpose(opened).convert("RGBA")
    tile = Image.new("RGB", SIZE, "white")
    image = ImageOps.contain(image, SIZE, Image.Resampling.LANCZOS)
    tile.paste(image, ((SIZE[0] - image.width) // 2, (SIZE[1] - image.height) // 2), image)

    grey = ImageOps.grayscale(tile).resize((9, 8), Image.Resampling.LANCZOS)
    fingerprint = 0
    for y in range(8):
        for x in range(8):
            fingerprint = (fingerprint << 1) | (grey.getpixel((x, y)) > grey.getpixel((x + 1, y)))

    for quality in (84, 76, 68, 60):
        buffer = io.BytesIO()
        tile.save(buffer, "WEBP", quality=quality)
        result = buffer.getvalue()
        if len(result) <= 80 * 1024:
            break
    if len(result) > 128 * 1024:
        raise ValueError("image exceeds 128 KiB after normalization")
    return result, fingerprint


def import_pictures(args):
    directory = args.inventory
    inventory = read_inventory(directory)
    rows = inventory["pictures"]
    source_keys = {}
    raw_hashes = {}
    for row in rows:
        for source in row["sources"]:
            source_keys[source["collection"], source["key"]] = source
            raw_hashes[source["sha256"]] = row
    hashes = {row["sha256"]: row for row in rows}
    added = duplicate = flagged = rejected = 0
    if not args.input.is_dir():
        raise ValueError(f"Input is not a directory: {args.input}")
    if args.input.resolve() == directory.resolve() or directory.resolve().is_relative_to(args.input.resolve()):
        raise ValueError("Keep the inventory outside the input directory")

    for path in sorted(args.input.rglob("*")):
        if not path.is_file() or path.suffix.lower() not in SUFFIXES:
            continue
        name = path.relative_to(args.input).as_posix()
        try:
            data = path.read_bytes()
            raw_hash = digest(data)
            existing_source = source_keys.get((args.source, name))
            if existing_source:
                if existing_source["sha256"] == raw_hash:
                    duplicate += 1
                else:
                    print(f"Review changed source ID: {name} (existing picture kept)")
                    flagged += 1
                continue
            source = {"collection": args.source, "key": name, "reference": args.reference,
                      "rights": args.rights, "sha256": raw_hash}
            match = raw_hashes.get(raw_hash)
            if match is None:
                webp, fingerprint = normalize(data)
                sha256 = digest(webp)
                match = hashes.get(sha256)
            if match is not None:
                match["sources"].append(source)  # Remember aliases; only one accepted image exists.
                duplicate += 1
            else:
                near = [row["id"] for row in rows
                        if (int(row["fingerprint"], 16) ^ fingerprint).bit_count() <= NEAR_DISTANCE]
                if near and name not in args.allow_near:
                    print(f"Review possible duplicate: {name} vs {', '.join(near)}")
                    flagged += 1
                    continue
                if len(rows) >= 1000:
                    raise ValueError("inventory limit is 1,000 pictures")
                image_id = f"p-{sha256[:24]}"
                directory.mkdir(parents=True, exist_ok=True)
                (directory / f"{image_id}.webp").write_bytes(webp)
                match = {"id": image_id, "sha256": sha256, "fingerprint": f"{fingerprint:016x}", "sources": [source]}
                rows.append(match)
                hashes[sha256] = match
                added += 1
            source_keys[args.source, name] = source
            raw_hashes[raw_hash] = match
        except (OSError, ValueError, Image.DecompressionBombError) as error:
            print(f"Skipped {name}: {error}")
            rejected += 1
    write_inventory(directory, inventory)
    print(f"{len(rows)} accepted total; {added} added, {duplicate} duplicates, {flagged} for review, {rejected} invalid.")


def contact_sheet(args):
    rows = read_inventory(args.inventory)["pictures"]
    items = []
    for row in rows:
        path = quote(os.path.relpath(args.inventory / (row["id"] + ".webp"), args.output.parent))
        source = row["sources"][0]["key"]
        label = html.escape(f'{source} · {row["id"]}')
        concept = html.escape(row.get("concept", ""))
        items.append(f'<figure><img src="{path}" alt="" loading="lazy"><figcaption>{label}<br>{concept}</figcaption></figure>')
    args.output.write_text(f"""<!doctype html><meta charset="utf-8"><title>Picture inventory review</title>
<style>body{{font:14px system-ui;margin:1.2rem;background:#efefef}}
main{{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:.5rem}}
figure{{margin:0;background:white;padding:.35rem}}img{{display:block;width:100%;aspect-ratio:1;object-fit:contain}}
figcaption{{overflow-wrap:anywhere;font-size:.75rem}}</style><h1>{len(rows)} accepted pictures</h1>
<main>{''.join(items)}</main>""", encoding="utf-8")
    print(f"Review sheet: {args.output}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inventory", type=Path, default=Path("local-pictures"))
    commands = parser.add_subparsers(dest="command", required=True)
    importer = commands.add_parser("import", help="import locally supplied static images")
    importer.add_argument("input", type=Path)
    importer.add_argument("--source", required=True, help="stable name for this source collection")
    importer.add_argument("--reference", required=True, help="source URL or provenance reference")
    importer.add_argument("--rights", required=True, help="license or scope of permission for this collection")
    importer.add_argument("--allow-near", action="append", default=[],
                          help="a reviewed relative source path confirmed distinct; repeat for additional paths")
    sheet = commands.add_parser("sheet", help="write a local HTML contact sheet")
    sheet.add_argument("--output", type=Path, default=Path("local-pictures-review.html"))
    args = parser.parse_args()
    try:
        (import_pictures if args.command == "import" else contact_sheet)(args)
    except (OSError, KeyError, TypeError, ValueError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
