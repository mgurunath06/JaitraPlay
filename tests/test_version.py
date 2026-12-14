from pathlib import Path

from jaitra_core.version import git_version

COMMIT = "0123456789abcdef0123456789abcdef01234567"
OTHER_COMMIT = "fedcba9876543210fedcba9876543210fedcba98"
REF = "refs/heads/windows-migration"


def test_git_version_reads_detached_head(tmp_path: Path) -> None:
    git = tmp_path / ".git"
    git.mkdir()
    (git / "HEAD").write_text(f"{COMMIT}\n", encoding="ascii")

    assert git_version(tmp_path) == COMMIT


def test_git_version_prefers_the_loose_ref(tmp_path: Path) -> None:
    git = tmp_path / ".git"
    loose_ref = git / REF
    loose_ref.parent.mkdir(parents=True)
    (git / "HEAD").write_text(f"ref: {REF}\n", encoding="ascii")
    loose_ref.write_text(f"{COMMIT}\n", encoding="ascii")
    (git / "packed-refs").write_text(f"{OTHER_COMMIT} {REF}\n", encoding="ascii")

    assert git_version(tmp_path) == COMMIT


def test_git_version_reads_packed_refs(tmp_path: Path) -> None:
    git = tmp_path / ".git"
    git.mkdir()
    (git / "HEAD").write_text(f"ref: {REF}\n", encoding="ascii")
    (git / "packed-refs").write_text(
        "# pack-refs with: peeled fully-peeled sorted\n"
        f"{OTHER_COMMIT} {REF}-old\n"
        f"{COMMIT} {REF}\n",
        encoding="ascii",
    )

    assert git_version(tmp_path) == COMMIT


def test_git_version_reads_the_dist_file_without_git_metadata(tmp_path: Path) -> None:
    dist = tmp_path / "dist-electron"
    dist.mkdir()
    (dist / "core-version.txt").write_text(f"{COMMIT}\n", encoding="ascii")

    assert git_version(tmp_path) == COMMIT
