"""Download the SpamAssassin public corpus folders that eval.py uses (about 3 MB).

The corpus is not stored in the repository. This fetches the two archives from the Apache
SpamAssassin site, checks them against the SHA-256 of the copies used for the report, and
extracts them into data/spam_2 and data/easy_ham_2.

    python download_data.py
"""
import hashlib
import sys
import tarfile
import urllib.request
from pathlib import Path

BASE = "https://spamassassin.apache.org/old/publiccorpus/"
ARCHIVES = {
    "20050311_spam_2.tar.bz2": "44280a0e28bf7645b2279e8e42659271ad82c6f40bf8d364dbda7f1df344a765",
    "20030228_easy_ham_2.tar.bz2": "b4bd3dc5ae5b40f38e99a0e41ad7d16b428b56e818e3a6ffa07330d62004dd38",
}
DATA = Path(__file__).resolve().parent / "data"


def fetch(name: str, sha256: str) -> Path:
    path = DATA / name
    if not path.exists():
        print(f"downloading {name} ...")
        urllib.request.urlretrieve(BASE + name, path)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != sha256:
        path.unlink()
        sys.exit(f"{name}: checksum mismatch ({digest}); deleted it, run again")
    return path


def extract(path: Path) -> None:
    with tarfile.open(path) as tar:
        for member in tar.getmembers():  # never write outside data/ (path traversal)
            if member.name.startswith(("/", "..")) or ".." in Path(member.name).parts or not (member.isfile() or member.isdir()):
                sys.exit(f"{path.name}: unsafe entry {member.name!r}")
        tar.extractall(DATA)


if __name__ == "__main__":
    DATA.mkdir(exist_ok=True)
    for name, sha256 in ARCHIVES.items():
        extract(fetch(name, sha256))
    for folder in ("spam_2", "easy_ham_2"):
        print(f"data/{folder}: {sum(1 for _ in (DATA / folder).iterdir())} files")
