"""Local leave-one-out estimates. Duplicate crops cannot verify each other."""

from typing import TypedDict

import numpy as np

from jaitra_core.config.models import FaceConfig
from jaitra_core.identity import ArcProfile


class Estimate(TypedDict):
    genuine: int
    impostor: int
    falseReject: float | None
    falseAccept: float | None
    accuracy: float | None
    threshold: float
    suggested: float
    heldOutAccepts: list[bool]


def samples(profile: ArcProfile) -> list[list[float]]:
    return profile.embeddings + [
        view.vector
        for view in (profile.imported or []) + (profile.album.views if profile.album else [])
        if view.trusted
    ]


def estimate(
    profile: ArcProfile, profiles: list[ArcProfile], cfg: FaceConfig, threshold: float
) -> Estimate:
    own = np.asarray(samples(profile))
    comparisons = own @ own.T
    comparisons[comparisons >= 0.9999] = -1
    genuine = comparisons.max(axis=1)
    genuine = genuine[genuine > -1]
    other = [v for p in profiles if p.id != profile.id for v in samples(p)]
    impostor = (np.asarray(other) @ own.T).max(axis=1) if other else np.array([])
    suggested = threshold
    if genuine.size >= 5 and impostor.size:
        suggested = min(
            1.0,
            max(
                cfg.accept,
                min(cfg.accept + 0.08, float(np.quantile(genuine, 0.1)) - cfg.margin),
                float(impostor.max()) + cfg.margin,
            ),
        )
    hits = int((genuine >= threshold).sum() + (impostor < threshold).sum())
    return {
        "genuine": int(genuine.size),
        "impostor": int(impostor.size),
        "falseReject": float((genuine < threshold).mean()) if genuine.size else None,
        "falseAccept": float((impostor >= threshold).mean()) if impostor.size else None,
        "accuracy": hits / int(impostor.size + genuine.size)
        if genuine.size and impostor.size
        else None,
        "threshold": threshold,
        "suggested": suggested,
        "heldOutAccepts": (genuine >= threshold).tolist(),
    }
