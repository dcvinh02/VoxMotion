"""Scan committed history and files eligible for publication. Requires gitleaks on PATH."""

import hashlib
import json
import os
import re
import subprocess
import tempfile
from pathlib import Path

# Reviewed synthetic lines. Editing the literal invalidates the exception.
FIXTURES = {
    (
        "src/providers/adapters.test.ts",
        "generic-api-key",
    ): "8d8774df8053c73db62c946803f8878f24a82539d67844fa8835ad714a6abb22",
    (
        "src/core/__fixtures__/errorSamples.ts",
        "generic-api-key",
    ): "c69b5fee0c863d12c031ca265b18fc70acbba72730b058e5bf847a79457bbc8f",
    (
        "src/logging/__fixtures__/fakeKeys.ts",
        "aws-access-token",
    ): "3df1c3ecbbbfe4af667a576e68d4b2c466a820bbd2240aa0c4ef78d1cda54c69",
    (
        "src/logging/__fixtures__/fakeKeys.ts",
        "jwt",
    ): "bd68add42d8fd2dcd7efade066dca7ddbc9b69e063e027d17804c2f1467a6ff2",
}


def git(*args):
    return subprocess.check_output(["git", *args])


os.chdir(os.fsdecode(git("rev-parse", "--show-toplevel").strip()))
blocked = set()
private = {"starter-library", "demo-projects"}
home = os.fsencode(str(Path.home())) + b"/"
private_path = re.compile(rb"(?:/" + rb"Users/|[A-Z]:\\+Users\\+)[^/\\\s<>]+[/\\]")
# Registry support address, URL parser fixture and pronunciation examples, reviewed individually.
CONTACT_EXCEPTIONS = {
    # Automated co-author address in historical commit trailers.
    "Git commit message": [
        "cd29c5ac348a026a3ec5286890908fffb5bf6ab77f20672171be323a70c95026"
    ],
    "package-lock.json": [
        "b0373516d594ddd199b25c3655332b354837e065c5cc232f5043189897900ca7"
    ],
    "src/providers/adapters.test.ts": [
        "3ac47bf7359dadcf8d8fe50ee440eb3622276fdd5de8ea98a3f391f632ff0f88"
    ],
    "src/core/speech/normalize.test.ts": [
        "20faf05baccf8a477fa337b77c0acb0e8bff77f34664feec6a057bd3cf23235b",
        "d8e2e95a821485972e145be41a4f27f3c8525f307629ba4fde851c411ff6185a",
        "fd92a665f5aaeb634ea9f06c5d1de574963fbf4ef2a31f7828143242d8a1cfcd",
    ],
}
CONTACTS = {
    "email": re.compile(
        b"(?i)(?<![\\w.+-])[A-Z0-9][A-Z0-9.%_+-]*@[A-Z0-9][A-Z0-9.-]*\\.[A-Z]{2,10}(?![\\w-])"
    ),
    "phone": re.compile(
        b"(?<![\\w.])(?:(?:\\+84[ .-]?|0)[35789](?:[ .-]?\\d){8}|\\+\\d{1,3}[ -]\\(?\\d{2,3}\\)?[ -]\\d{3}[ -]\\d{4})(?![\\w.])"
    ),
}
# Supply known private names locally so the audit itself can be committed without exposing them.
private_names = [
    name.strip().casefold()
    for name in os.environ.get("VOXMOTION_PRIVATE_NAMES", "").splitlines()
    if name.strip()
]


def inspect(name, data):
    if any(value in name.casefold() for value in private_names):
        blocked.add(("private identity in path", name))
    if private.intersection(Path(name).parts):
        blocked.add(("private directory", name))
    if b"\x00" in data[:4096]:
        return
    for kind, pattern in CONTACTS.items():
        for match in pattern.finditer(data):
            if hashlib.sha256(match.group()).hexdigest() not in CONTACT_EXCEPTIONS.get(
                name, []
            ):
                blocked.add((kind, name))
    if private_names:
        content = data.decode("utf8", errors="ignore").casefold()
        if any(value in content for value in private_names):
            blocked.add(("private identity", name))
    if home in data or private_path.search(data):
        blocked.add(("home path", name))


with tempfile.TemporaryDirectory(prefix="vox-public-") as tmp:
    working = Path(tmp) / "tree"
    working.mkdir()
    for raw in git("ls-files", "-co", "--exclude-standard", "-z").split(b"\0"):
        p = Path(os.fsdecode(raw))
        if not raw or not (p.is_file() or p.is_symlink()):
            continue
        data = os.fsencode(os.readlink(p)) if p.is_symlink() else p.read_bytes()
        inspect(str(p), data)
        dest = working / p
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
    seen = set()
    commits = git("rev-list", "--all", "--reflog").splitlines()
    messages = Path(tempfile.mkdtemp(prefix="commit-messages-", dir=working))
    for commit in commits:
        message = git("show", "-s", "--format=%B%n%N", commit)
        message_file = messages / (commit.decode() + ".txt")
        inspect("Git commit message", message)
        message_file.write_bytes(message)
        for row in git("ls-tree", "-rz", commit).split(b"\0"):
            if not row:
                continue
            meta, raw = row.split(b"\t", 1)
            sha = meta.split()[2]
            name = os.fsdecode(raw)
            if private.intersection(Path(name).parts):
                blocked.add(("private directory", name))
            if sha not in seen and meta.split()[1] == b"blob":
                seen.add(sha)
                inspect(name, git("cat-file", "blob", sha))
    for scope, args in [
        ("history", ["git", "--log-opts=--all --reflog", "."]),
        ("worktree", ["dir", str(working)]),
    ]:
        report = Path(tmp) / (scope + ".json")
        result = subprocess.run(
            [
                "gitleaks",
                *args,
                "--redact",
                "--no-banner",
                "--report-path",
                str(report),
            ],
            capture_output=True,
        )
        if result.returncode not in (0, 1) or not report.exists():
            raise SystemExit("Gitleaks could not finish: " + scope)
        fixtures = 0
        for item in json.loads(report.read_text()) or []:
            name = Path(item["File"])
            if name.is_absolute() and scope == "worktree":
                name = name.relative_to(working)
            path = name.as_posix()
            rule = item["RuleID"]
            data = (
                git("show", item["Commit"] + ":" + path)
                if scope == "history"
                else (working / name).read_bytes()
            )
            line = data.splitlines()[item["StartLine"] - 1].strip()
            if hashlib.sha256(line).hexdigest() == FIXTURES.get((path, rule)):
                fixtures += 1
            else:
                blocked.add((rule, path))
        print(scope, "reviewed fixture matches:", fixtures)
for identity in (
    git("log", "--all", "--reflog", "--format=%an <%ae>%n%cn <%ce>")
    .decode(errors="replace")
    .splitlines()
):
    mail = identity.rsplit("<", 1)[-1].rstrip(">").casefold()
    if not mail.endswith("@users.noreply.github.com") or any(
        n in identity.casefold() for n in private_names
    ):
        blocked.add(("author or committer identity requires review", "Git metadata"))
print("Commits:", len(commits), "unique historical blobs:", len(seen))
for kind, name in sorted(blocked):
    print(kind, name)
raise SystemExit(1 if blocked else 0)
