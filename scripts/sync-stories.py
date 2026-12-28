"""Synchronize the local crawler catalog to the Novel Fever VPS over SSH."""
import argparse
import json
import os
import socket
import subprocess
import sys
import tarfile
from contextlib import closing, contextmanager
from pathlib import Path

import pymysql


ROOT = Path(__file__).resolve().parents[1]
SOURCE_COVERS = Path(os.getenv("NOVEL_COVER_ROOT", "D:/macthu-assets/covers"))
TARGET_COVERS = "/home/ubuntu/novel/assets/covers"
SSH = [
    "ssh", "-T", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes",
    "-o", "IdentitiesOnly=yes", "-o", "ExitOnForwardFailure=yes",
    "-o", "ConnectTimeout=12", "-o", "ServerAliveInterval=30",
    "-i", os.getenv("NOVEL_SSH_KEY", str(Path.home() / "Downloads/ssh-key-2026-12-16.key")),
]
HOST = os.getenv("NOVEL_SSH_HOST", "ubuntu@129.221.250.108")


@contextmanager
def destination():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    # The remote command sends credentials only after SSH has bound the forward.
    command = "cat ~/novel/catalog-sync.json && exec cat >/dev/null"
    with subprocess.Popen(SSH + ["-L", f"127.0.0.1:{port}:127.0.0.1:3306", HOST, command],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE) as tunnel:
        try:
            line = tunnel.stdout.readline()
            if not line:
                raise RuntimeError("SSH failed or the VPS catalog sync account is missing.")
            settings = json.loads(line)
            with closing(pymysql.connect(host="127.0.0.1", port=port, charset="utf8mb4",
                                         database="macthu", **settings)) as db:
                yield db
        finally:
            tunnel.stdin.close()


def copy_covers(paths, dry_run):
    listing = subprocess.check_output(SSH + [HOST, f"cd {TARGET_COVERS} && find . -type f -print0"])
    existing = {os.fsdecode(p[2:]) for p in listing.split(b"\0") if p}
    missing = sorted(paths - existing)
    if missing and not dry_run:
        # rsync installs completed files atomically. A failed upload is retryable.
        command = (f"set -e; cd {TARGET_COVERS}; d=$(mktemp -d ../sync-covers.XXXXXX); "
                   "trap 'rm -rf -- \"$d\"' EXIT; tar -xzf - -C \"$d\"; "
                   "rsync -r --ignore-existing \"$d/\" ./")
        with subprocess.Popen(SSH + [HOST, command], stdin=subprocess.PIPE) as upload:
            try:
                with tarfile.open(fileobj=upload.stdin, mode="w|gz") as archive:
                    for name in missing:
                        archive.add(SOURCE_COVERS / name, arcname=name, recursive=False)
            finally:
                upload.stdin.close()
            if upload.wait():
                raise RuntimeError("Cover upload failed.")
    return len(missing)


def sync(source, target, dry_run):
    counts = {"new_books": 0, "updated_books": 0, "new_chapters": 0}
    covers = set()
    with source.cursor(pymysql.cursors.DictCursor) as src, target.cursor(pymysql.cursors.DictCursor) as dst:
        dst.execute("SELECT GET_LOCK('novel-fever-catalog-sync',0) AS acquired")
        if dst.fetchone()["acquired"] != 1:
            raise RuntimeError("Another catalog sync is running.")
        src.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
        src.execute("START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY")
        dst.execute("SELECT * FROM novels")
        existing = {row["id"]: row for row in dst.fetchall()}
        src.execute("SELECT * FROM novels ORDER BY id")
        for book in src.fetchall():
            if book["cover_path"]:
                path = Path(book["cover_path"]).resolve()
                if path.is_relative_to(SOURCE_COVERS.resolve()) and path.is_file():
                    rel = path.relative_to(SOURCE_COVERS.resolve()).as_posix()
                    covers.add(rel)
                    book["cover_path"] = TARGET_COVERS + "/" + rel
                else:
                    book["cover_path"] = ""
            old = existing.get(book["id"])
            if old is None:
                if not dry_run:
                    cols = list(book)
                    dst.execute(f"INSERT INTO novels ({','.join(cols)}) VALUES ({','.join(['%s']*len(cols))})",
                                tuple(book.values()))
                counts["new_books"] += 1
            elif book != old:
                if old["slug"] != book["slug"]:
                    raise RuntimeError(f"Conflicting novel identity at id {book['id']}.")
                changed = [k for k in book if k != "id" and old[k] != book[k]]
                if changed:
                    if not dry_run:
                        dst.execute("UPDATE novels SET " + ",".join(k+"=%s" for k in changed) + " WHERE id=%s",
                                    [book[k] for k in changed] + [book["id"]])
                    counts["updated_books"] += 1

        # Compare indexed identities, including gaps below MAX(id). Fetch chapter text
        # only for missing rows. Existing chapters and application tables are untouched.
        last = 0
        while True:
            src.execute("SELECT id,novel_id,pos FROM chapters WHERE id>%s ORDER BY id LIMIT 16000", (last,))
            keys = src.fetchall()
            if not keys:
                break
            dst.execute("SELECT id,novel_id,pos FROM chapters WHERE id BETWEEN %s AND %s",
                        (keys[0]["id"], keys[-1]["id"]))
            remote = {r["id"]: r for r in dst.fetchall()}
            missing = []
            for key in keys:
                old = remote.get(key["id"])
                if old is None:
                    missing.append(key["id"])
                elif key != old:
                    raise RuntimeError(f"Conflicting chapter identity at id {key['id']}.")
            counts["new_chapters"] += len(missing)
            if not dry_run:
                for offset in range(0, len(missing), 32):
                    src.execute("SELECT * FROM chapters WHERE id IN %s", (missing[offset:offset+32],))
                    rows = src.fetchall()
                    cols = list(rows[0])
                    dst.executemany(f"INSERT INTO chapters ({','.join(cols)}) VALUES ({','.join(['%s']*len(cols))})",
                                    [tuple(row[k] for k in cols) for row in rows])
            last = keys[-1]["id"]
        counts["new_covers"] = copy_covers(covers, dry_run)
        if dry_run:
            target.rollback()
        else:
            target.commit()
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="preview changes and roll back")
    args = parser.parse_args()
    env = dict(line.split("=", 1) for line in (ROOT/"server/.env").read_text(encoding="utf-8-sig").splitlines()
               if "=" in line and not line.lstrip().startswith("#"))
    print("Connecting to the local catalog and the VPS...", flush=True)
    with closing(pymysql.connect(host=env["DB_HOST"], port=int(env.get("DB_PORT", 3306)),
                                 user=env["DB_USER"], password=env["DB_PASSWORD"],
                                 database=env["DB_NAME"], charset="utf8mb4")) as source, destination() as target:
        counts = sync(source, target, args.dry_run)
    print("Preview:" if args.dry_run else "Sync complete:", counts)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, RuntimeError, pymysql.MySQLError, subprocess.SubprocessError) as error:
        sys.exit(f"Catalog sync failed: {error}")
