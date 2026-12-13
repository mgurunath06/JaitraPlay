"""Device-local enrollment; anchors and optional local face albums."""

from __future__ import annotations

import json
import logging
import os
import tempfile
from collections.abc import Callable
from pathlib import Path
from typing import Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    TypeAdapter,
    computed_field,
    field_validator,
    model_validator,
)

from jaitra_core.backups import Backups
from jaitra_core.paths import private


class IdentityProfile(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    version: Literal[1] = 1
    model: Literal["face-api-1.7.15-recognition"] = "face-api-1.7.15-recognition"
    name: Literal["Jaitra"] = "Jaitra"
    descriptors: list[list[float]] = Field(min_length=6, max_length=12)

    @field_validator("descriptors")
    @classmethod
    def validate_descriptors(cls, values: list[list[float]]) -> list[list[float]]:
        if any(len(v) != 128 or not 0.1 < sum(x * x for x in v) < 10 for v in values):
            raise ValueError("invalid face descriptors")
        return values


class IdentityStore:
    def __init__(self, state_dir: Path, backups: Backups | None = None) -> None:
        self.backups = backups or Backups(state_dir)
        self.path = state_dir / "identity" / "jaitra.json"
        self.lock = self.backups.lock

    def read(self) -> IdentityProfile | None:
        with self.lock:
            try:
                return IdentityProfile.model_validate_json(self.path.read_text(encoding="utf8"))
            except FileNotFoundError:
                return None
            except (OSError, ValueError) as exc:
                logging.warning("Skipping unreadable identity %s", self.path.name)
                raise RuntimeError("IDENTITY_PROFILE_UNREADABLE") from exc

    def save(self, profile: IdentityProfile) -> None:
        with self.lock:
            self.read()
            self.backups.snapshot()
            self._write(profile)

    def _write(self, profile: IdentityProfile | PersonProfile | ArcProfile) -> None:
        with self.lock:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            fd, name = tempfile.mkstemp(dir=self.path.parent)
            temporary = Path(name)
            try:
                with os.fdopen(fd, "w", encoding="utf8") as output:
                    private(temporary)
                    output.write(
                        profile.model_dump_json(exclude_none=True, exclude={"main_player"})
                    )
                    output.flush()
                    os.fsync(output.fileno())
                if type(profile).model_validate_json(temporary.read_bytes()) != profile:
                    raise ValueError("Profile verification failed")
                temporary.replace(self.path)
            finally:
                temporary.unlink(missing_ok=True)

    def delete(self) -> None:
        with self.lock:
            if self.read():
                self.backups.snapshot()
                self.path.unlink()


RELATIONS: dict[str, list[str]] = json.loads(
    Path(__file__).with_name("relations.json").read_text(encoding="utf8")
)
# Relations that may carry "father's side" / "mother's side".
SIDED = {"grandmother", "grandfather", "aunt", "uncle"}
Side = Literal["father", "mother"]
# Older keys, labels and regional names -> (English key, side). Kept only so saved profiles migrate.
LEGACY: dict[str, tuple[str, Side | None]] = {
    "dad": ("father", None),
    "papa": ("father", None),
    "nanna": ("father", None),
    "mum": ("mother", None),
    "mom": ("mother", None),
    "amma": ("mother", None),
    "elder_sister": ("sister", None),
    "younger_sister": ("sister", None),
    "elder_brother": ("brother", None),
    "younger_brother": ("brother", None),
    "grandparent": ("grandmother", None),
    "father_mother": ("grandmother", "father"),
    "father_father": ("grandfather", "father"),
    "mother_mother": ("grandmother", "mother"),
    "mother_father": ("grandfather", "mother"),
    "paternal grandmother": ("grandmother", "father"),
    "paternal grandfather": ("grandfather", "father"),
    "maternal grandmother": ("grandmother", "mother"),
    "maternal grandfather": ("grandfather", "mother"),
    "aaji": ("grandmother", "father"),
    "dadi": ("grandmother", "father"),
    "nanamma": ("grandmother", "father"),
    "nainamma": ("grandmother", "father"),
    "ajoba": ("grandfather", "father"),
    "dada": ("grandfather", "father"),
    "nani": ("grandmother", "mother"),
    "ammamma": ("grandmother", "mother"),
    "nana": ("grandfather", "mother"),
    "father_elder_brother": ("uncle", "father"),
    "father_younger_brother": ("uncle", "father"),
    "father_elder_brother_wife": ("aunt", "father"),
    "father_younger_brother_wife": ("aunt", "father"),
    "father_sister": ("aunt", "father"),
    "father_sister_husband": ("uncle", "father"),
    "mother_elder_sister": ("aunt", "mother"),
    "mother_younger_sister": ("aunt", "mother"),
    "mother_elder_sister_husband": ("uncle", "mother"),
    "mother_younger_sister_husband": ("uncle", "mother"),
    "mother_brother": ("uncle", "mother"),
    "mother_brother_wife": ("aunt", "mother"),
    "pedananna": ("uncle", "father"),
    "babai": ("uncle", "father"),
    "peddamma": ("aunt", None),
    "pinni": ("aunt", None),
    "mavayya": ("uncle", None),
    "atta": ("aunt", None),
    "thatha": ("grandfather", None),
}
# Regional defaults that were auto-filled as nicknames earlier; cleared on migration.
REGIONAL_NAMES = {
    "aaji", "ajoba", "dadi", "dada", "nani", "nana", "amma", "nanna", "akka", "chelli", "anna",
    "tammudu", "nanamma", "nainamma", "thatha", "ammamma", "pedananna", "peddamma", "babai",
    "pinni", "mavayya", "atta",
}  # fmt: skip
SIDE_WORDS: dict[str, Side] = {
    "father's": "father", "fathers": "father", "paternal": "father", "dad's": "father",
    "mother's": "mother", "mothers": "mother", "maternal": "mother", "mum's": "mother",
}  # fmt: skip


RELATION_LABELS = {row[0].casefold(): key for key, row in RELATIONS.items()}
RELATION_LABELS["helper"] = "helper"
RELATION_LABELS["nanny"] = "helper"


def parse_relation(text: str) -> tuple[str, Side | None] | None:
    """Map a key, English label or legacy/regional name to (key, side); None if unknown."""
    key = " ".join(text.strip().casefold().split())
    if key in RELATIONS:
        return key, None
    if key in RELATION_LABELS:
        return RELATION_LABELS[key], None
    if key in LEGACY:
        return LEGACY[key]
    words = key.replace("(", " ").replace(")", " ").replace("-", " ").split()
    side = next((SIDE_WORDS[w] for w in words if w in SIDE_WORDS), None)
    base = next((k for k in ("grandmother", "grandfather", "aunt", "uncle") if k in words), None)
    if base:
        return base, side
    if "brother" in words and side:
        return "uncle", side
    if "sister" in words and side:
        return "aunt", side
    return None


class PersonMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    id: str = Field(pattern=r"^[a-zA-Z0-9-]{1,64}$")
    name: str = Field(min_length=1, max_length=64, pattern=r".*\S.*")
    relationship: str = Field(min_length=1, max_length=64, pattern=r".*\S.*")
    nickname: str | None = Field(default=None, max_length=64)
    side: Side | None = None

    @model_validator(mode="after")
    def relation_defaults(self) -> PersonMetadata:
        nick = (self.nickname or "").strip()
        parsed = parse_relation(self.relationship)
        hint = parse_relation(nick) if nick else None
        if parsed and hint and (parsed[0] == "other" or (parsed[0] == hint[0] and not parsed[1])):
            parsed = hint
        if parsed is None:
            # A custom relation typed by the owner stays as typed.
            self.side = None
        else:
            key, side = parsed
            self.relationship = key
            self.side = (side or self.side) if key in SIDED else None
        self.nickname = None if not nick or nick.casefold() in REGIONAL_NAMES else nick
        return self


class View(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    id: str
    vector: list[float] = Field(min_length=512, max_length=512)
    photo: str | None = None
    key: tuple[int, int, str, int, str]
    quality: float
    created: float
    session: str
    trusted: bool = False
    confirmed: float | None = None


class Album(BaseModel):
    enabled: bool
    pause: str = ""
    views: list[View] = Field(default_factory=list, max_length=400)
    limit: float | None = None


CURRENT_MODEL = "buffalo_l-w600k-r50"


class ProtectedProfile(ValueError):
    """An existing profile cannot safely be modified."""


class ArcProfile(PersonMetadata):
    imported: list[View] | None = Field(default=None, max_length=20)
    photo_seed: bool | None = None
    angles: list[int] | None = Field(default=None, max_length=16)
    crops: list[str] | None = Field(default=None, max_length=16)

    @computed_field  # type: ignore[prop-decorator]
    @property
    def main_player(self) -> bool:
        return self.id == "jaitra"

    album: Album | None = None
    version: Literal[2] = 2
    model: str = CURRENT_MODEL

    @field_validator("model")
    @classmethod
    def known_model(cls, value: str) -> str:
        # Keep released model IDs here when switching the active engine.
        if value not in {CURRENT_MODEL, "buffalo_l-w600k-r50"}:
            raise ValueError("Unknown face model")
        return value

    threshold: float | None = Field(default=None, ge=-1, le=1)
    # Older profiles may only have a single trusted photo to migrate.
    # New enrollment requests still require five independent captures.
    embeddings: list[list[float]] = Field(min_length=1, max_length=16)

    @model_validator(mode="after")
    def require_source_for_partial_migration(self) -> ArcProfile:
        if len(self.embeddings) < 5 and len(self.crops or []) != len(self.embeddings):
            raise ValueError("Missing source crops for partial migration")
        return self

    @field_validator("embeddings")
    @classmethod
    def normalized(cls, values: list[list[float]]) -> list[list[float]]:
        if any(len(v) != 512 or abs(sum(x * x for x in v) - 1) > 0.001 for v in values):
            raise ValueError("Invalid ArcFace vectors")
        return values


class PersonProfile(PersonMetadata):
    crops: list[str] | None = Field(default=None, max_length=16)
    version: Literal[1] = 1
    model: Literal["face-api-1.7.15-recognition"] = "face-api-1.7.15-recognition"
    descriptors: list[list[float]] = Field(min_length=1, max_length=48)

    @field_validator("descriptors")
    @classmethod
    def validate_descriptors(cls, values: list[list[float]]) -> list[list[float]]:
        return IdentityProfile.validate_descriptors(values)


def migration_crops(p: PersonProfile | ArcProfile) -> list[str]:
    if p.crops:
        return p.crops
    if isinstance(p, ArcProfile) and p.album:
        return [v.photo for v in p.album.views if v.trusted and v.photo][:10]
    return []


_PROFILE: TypeAdapter[PersonProfile | ArcProfile] = TypeAdapter(PersonProfile | ArcProfile)


class PeopleStore:
    """Shared device-local profiles for live and separate enrollment clients."""

    def __init__(self, state_dir: Path, backups: Backups | None = None) -> None:
        self.backups = backups or Backups(state_dir)
        self.directory = state_dir / "identity" / "people"
        self.lock = self.backups.lock
        self.cache: dict[Path, tuple[int, int, PersonProfile | ArcProfile]] = {}

    def _read(self, path: Path) -> PersonProfile | ArcProfile:
        stat = path.stat()
        cached = self.cache.get(path)
        if cached and cached[:2] == (stat.st_mtime_ns, stat.st_size):
            return cached[2]
        profile = _PROFILE.validate_json(path.read_text(encoding="utf8"))
        if profile.id != path.stem:
            raise ValueError("Profile ID mismatch")
        self.cache[path] = (stat.st_mtime_ns, stat.st_size, profile)
        return profile

    def read(self) -> list[PersonProfile | ArcProfile]:
        with self.lock:
            result = []
            for path in sorted(self.directory.glob("*.json")):
                try:
                    result.append(self._read(path))
                except (OSError, ValueError):
                    logging.warning("Skipping unreadable profile %s", path.name)
            return result

    def _protect(self, path: Path) -> PersonProfile | ArcProfile:
        self.cache.pop(path, None)
        try:
            return self._read(path)
        except (OSError, ValueError) as exc:
            logging.warning("Protecting unreadable profile %s", path.name)
            raise ProtectedProfile(path.name) from exc

    def save(self, profile: PersonProfile | ArcProfile, *, backup: bool = True) -> None:
        with self.lock:
            store = IdentityStore(self.directory, self.backups)
            store.path = self.directory / f"{profile.id}.json"
            if store.path.exists():
                old = self._protect(store.path)
                if isinstance(old, ArcProfile) and isinstance(profile, PersonProfile):
                    raise ProtectedProfile("Cannot downgrade profile")
            if backup:
                self.backups.snapshot()
            store._write(profile)
            self.cache.pop(store.path, None)

    def delete(self, person_id: str, *, backup: bool = True) -> None:
        import re

        if not re.fullmatch(r"[a-zA-Z0-9-]{1,64}", person_id):
            raise ValueError("Invalid person ID")
        with self.lock:
            path = self.directory / f"{person_id}.json"
            if path.exists():
                self._protect(path)
                if backup:
                    self.backups.snapshot()
                path.unlink()
                self.cache.pop(path, None)

    def migrate_relations(self) -> None:
        with self.lock:
            pending = []
            for profile in self.read():
                path = self.directory / f"{profile.id}.json"
                raw = json.loads(path.read_bytes())
                if any(
                    raw.get(k) != getattr(profile, k) for k in ("relationship", "side", "nickname")
                ):
                    pending.append(profile)
            if pending:
                self.backups.snapshot()
                for profile in pending:
                    self.save(profile, backup=False)

    def needs_migration(self) -> bool:
        return any(p.model != CURRENT_MODEL and migration_crops(p) for p in self.read())

    def migrate(self, embed: Callable[[list[str]], tuple[list[list[float]], str]]) -> None:
        with self.lock:
            for p in self.read():
                if p.model == CURRENT_MODEL:
                    continue
                album = (
                    p.album.model_copy(deep=True) if isinstance(p, ArcProfile) and p.album else None
                )
                trusted: list[View] = (
                    [v for v in album.views if v.trusted and v.photo] if album else []
                )
                crops = migration_crops(p)
                if not crops:
                    continue
                try:
                    self.backups.snapshot()
                    vectors, _ = embed(crops)
                    if album:
                        album.limit = None
                        album.views = trusted
                        for view in trusted:
                            if view.photo:
                                view.vector = embed([view.photo])[0][0]
                    updated = ArcProfile(
                        model=CURRENT_MODEL,
                        id=p.id,
                        name=p.name,
                        relationship=p.relationship,
                        nickname=p.nickname,
                        crops=crops,
                        embeddings=vectors,
                        album=album,
                    )
                    self.save(updated, backup=False)
                except Exception:
                    logging.warning("Could not migrate %s, retaining original", p.id)
