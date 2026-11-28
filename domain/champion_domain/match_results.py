from typing import Protocol, overload


class SupportsMatchResult(Protocol):
    @property
    def winner_id(self) -> int | None: ...

    @property
    def athlete1_id(self) -> int | None: ...

    @property
    def athlete2_id(self) -> int | None: ...


@overload
def match_loser_id(match_or_winner: SupportsMatchResult) -> int | None: ...


@overload
def match_loser_id(match_or_winner: int | None, athlete1_id: int | None, athlete2_id: int | None) -> int | None: ...


def match_loser_id(
    match_or_winner: SupportsMatchResult | int | None,
    athlete1_id: int | None = None,
    athlete2_id: int | None = None,
) -> int | None:
    if athlete1_id is None and athlete2_id is None and not isinstance(match_or_winner, int | type(None)):
        winner_id = match_or_winner.winner_id
        athlete1_id = match_or_winner.athlete1_id
        athlete2_id = match_or_winner.athlete2_id
    else:
        winner_id = match_or_winner if isinstance(match_or_winner, int | type(None)) else match_or_winner.winner_id

    if winner_id is None:
        return None
    if athlete1_id == winner_id:
        return athlete2_id
    if athlete2_id == winner_id:
        return athlete1_id
    return None


def final_loser_id(
    match_or_winner: SupportsMatchResult | int | None,
    athlete1_id: int | None = None,
    athlete2_id: int | None = None,
) -> int | None:
    if athlete1_id is None and athlete2_id is None:
        if isinstance(match_or_winner, int | type(None)):
            return None
        return match_loser_id(match_or_winner)
    winner_id = match_or_winner if isinstance(match_or_winner, int | type(None)) else match_or_winner.winner_id
    return match_loser_id(winner_id, athlete1_id, athlete2_id)


# Yuko (1 point), waza-ari (2) and ippon (3) counts per athlete, stored next to the scores.
TECHNIQUE_FIELDS = (
    "yuko_athlete1",
    "wazaari_athlete1",
    "ippon_athlete1",
    "yuko_athlete2",
    "wazaari_athlete2",
    "ippon_athlete2",
)


def technique_counts_error(values: dict[str, int | None], score1: int | None, score2: int | None) -> str | None:
    """Why the technique counts are unusable, or None. All six or none; each side must add up to its score."""
    counts = [values.get(name) for name in TECHNIQUE_FIELDS]
    if all(count is None for count in counts):
        return None
    if any(count is None for count in counts):
        return "technique counts must be given for both athletes or not at all"
    for side, score in ((1, score1), (2, score2)):
        yuko, wazaari, ippon = (values[f"{name}_athlete{side}"] for name in ("yuko", "wazaari", "ippon"))
        assert yuko is not None and wazaari is not None and ippon is not None
        if min(yuko, wazaari, ippon) < 0:
            return "technique counts cannot be negative"
        if score is not None and score != yuko + 2 * wazaari + 3 * ippon:
            return f"score_athlete{side} does not match its technique counts"
    return None
