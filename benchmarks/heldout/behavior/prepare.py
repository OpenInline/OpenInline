"""Stage the pinned public Go sources and warm their test dependencies."""

import argparse
import csv
import hashlib
import json
import os
import shutil
import subprocess
import tarfile
import tempfile
import urllib.request
from pathlib import Path


def fetch_archive(row, destination):
    url = (
        "https://codeload.github.com/" + row["repository"] + "/tar.gz/" + row["commit"]
    )
    with (
        tempfile.TemporaryFile() as archive,
        urllib.request.urlopen(url, timeout=60) as response,
    ):
        size = 0
        while chunk := response.read(1 << 20):
            size += len(chunk)
            if size > 120_000_000:
                raise ValueError("Archive exceeds benchmark limit")
            archive.write(chunk)
        archive.seek(0)
        with tarfile.open(fileobj=archive, mode="r:gz") as tar:
            expanded = 0
            for item in tar:
                if not item.isfile():
                    continue
                parts = Path(item.name).parts
                if len(parts) < 2 or ".." in parts or Path(item.name).is_absolute():
                    raise ValueError("Invalid archive member")
                expanded += item.size
                if expanded > 850_000_000:
                    raise ValueError("Unpacked archive exceeds benchmark limit")
                path = destination.joinpath(*parts[1:])
                path.parent.mkdir(parents=True, exist_ok=True)
                with path.open("wb") as output, tar.extractfile(item) as source:
                    shutil.copyfileobj(source, output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument(
        "--warm", action="store_true", help="download pinned package test dependencies"
    )
    args = parser.parse_args()
    base = args.directory.resolve()
    base.mkdir(parents=True, exist_ok=True)
    rows = list(
        csv.DictReader(Path(__file__).with_name("pins.tsv").open(), delimiter="\t")
    )
    env = dict(os.environ, GOTOOLCHAIN="local", GOWORK="off", CGO_ENABLED="0")
    index = []
    packages = set()
    for row in rows:
        identity = (
            row["module"] + "@" + row["version"]
            if row["version"]
            else row["repository"] + "@" + row["commit"]
        )
        target = base / hashlib.sha256(identity.encode()).hexdigest()
        if not target.exists():
            with tempfile.TemporaryDirectory(dir=base) as tmp:
                staging = Path(tmp) / "source"
                if row["version"]:
                    result = subprocess.run(
                        ["go", "mod", "download", "-json", identity],
                        capture_output=True,
                        text=True,
                        env=env,
                        check=True,
                    )
                    module = json.loads(result.stdout)
                    if module["Sum"] != row["sum"]:
                        raise ValueError("Unexpected module checksum for " + identity)
                    shutil.copytree(module["Dir"], staging)
                else:
                    staging.mkdir()
                    fetch_archive(row, staging)
                staging.rename(target)
        root = target if row["version"] else target / row["module_dir"]
        path = root / row["file"]
        if hashlib.sha256(path.read_bytes()).hexdigest() != row["source_sha256"]:
            raise ValueError("Unexpected source at case " + row["id"])
        index.append(
            {
                "id": int(row["id"]),
                "root": str(root),
                "file": row["file"],
                "source": row["source_sha256"],
            }
        )
        packages.add(path.parent)
    (base / "index.json").write_text(json.dumps(index))
    if args.warm:
        for directory in sorted(packages):
            subprocess.run(
                ["go", "list", "-mod=readonly", "-deps", "-test", "."],
                cwd=directory,
                env=env,
                check=False,
                stdout=subprocess.DEVNULL,
            )
    print(base / "index.json")


if __name__ == "__main__":
    main()
