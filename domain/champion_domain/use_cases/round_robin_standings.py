"""Round robin group table: order athletes by group points, then by tie-breaks.

A group bout may end in a draw (a finished bout without a winner). Group points per
bout: win 3, loss 0, draw with points on the board 1 each, scoreless draw 0 each.
Athletes level on group points are separated by, in order:

1. head-to-head: group points from bouts between the tied athletes only (a mini-table);
2. points scored over all group bouts;
3. points conceded (fewer is better);
4. ippon scored; 5. ippon conceded; 6. waza-ari scored; 7. waza-ari conceded.

Whenever a criterion splits a tie, every part that is still tied starts again from
criterion 1 among its own members. Technique criteria (4-7) apply only when every
finished bout of the tied athletes has a technique breakdown; older bouts store only
the total, so for them the criteria are skipped. A tie no criterion separates stays
unresolved and the athletes share the position.
"""

from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from enum import StrEnum

from champion_domain.use_cases.placements import BracketPlacements


class TieBreak(StrEnum):
    HEAD_TO_HEAD = "head_to_head"
    SCORED = "scored"
    CONCEDED = "conceded"
    IPPON_FOR = "ippon_for"
    IPPON_AGAINST = "ippon_against"
    WAZAARI_FOR = "wazaari_for"
    WAZAARI_AGAINST = "wazaari_against"


@dataclass(frozen=True)
class Techniques:
    yuko: int = 0
    wazaari: int = 0
    ippon: int = 0

    @property
    def points(self) -> int:
        return self.yuko + self.wazaari * 2 + self.ippon * 3


@dataclass(frozen=True)
class RoundRobinBout:
    athlete1_id: int | None
    athlete2_id: int | None
    finished: bool
    winner_id: int | None = None
    score1: int | None = None
    score2: int | None = None
    techniques1: Techniques | None = None
    techniques2: Techniques | None = None


@dataclass
class StandingStats:
    bouts: int = 0
    wins: int = 0
    draws: int = 0
    losses: int = 0
    points: int = 0
    scored: int = 0
    conceded: int = 0
    # None when at least one finished bout of the athlete has no technique breakdown.
    ippon_for: int | None = 0
    ippon_against: int | None = 0
    wazaari_for: int | None = 0
    wazaari_against: int | None = 0


@dataclass(frozen=True)
class StandingRow:
    athlete_id: int
    position: int
    stats: StandingStats
    # Criterion that separated this athlete from others with the same points; None if there was no tie.
    tie_break: TieBreak | None
    # True when the tie could not be separated: the athletes share the position.
    unresolved: bool


@dataclass(frozen=True)
class RoundRobinStandings:
    rows: list[StandingRow]
    all_finished: bool
    unresolved: list[list[int]] = field(default_factory=list)


@dataclass
class _Block:
    ids: list[int]
    resolved_by: TieBreak | None = None
    unresolved: bool = False


WIN_POINTS = 3
DRAW_POINTS = 1
SCORELESS_DRAW_POINTS = 0


def _is_counted(bout: RoundRobinBout) -> bool:
    """Finished bout between two athletes; no winner means a draw."""
    return (
        bout.finished
        and bout.athlete1_id is not None
        and bout.athlete2_id is not None
        and bout.winner_id in (bout.athlete1_id, bout.athlete2_id, None)
    )


def _bout_points(own_score: int | None, own: Techniques | None) -> int:
    if own_score is not None:
        return own_score
    return own.points if own is not None else 0


def group_points(bout: RoundRobinBout) -> tuple[int, int]:
    """Group points of athlete 1 and athlete 2 for a counted bout."""
    if bout.winner_id is not None:
        return (WIN_POINTS, 0) if bout.winner_id == bout.athlete1_id else (0, WIN_POINTS)
    scoreless = _bout_points(bout.score1, bout.techniques1) == 0 and _bout_points(bout.score2, bout.techniques2) == 0
    points = SCORELESS_DRAW_POINTS if scoreless else DRAW_POINTS
    return points, points


def _add_technique(current: int | None, value: int | None) -> int | None:
    if current is None or value is None:
        return None
    return current + value


def _apply(
    stats: StandingStats,
    *,
    won: bool,
    drawn: bool,
    points: int,
    own_score: int | None,
    opp_score: int | None,
    own: Techniques | None,
    opp: Techniques | None,
) -> None:
    stats.bouts += 1
    stats.points += points
    if won:
        stats.wins += 1
    elif drawn:
        stats.draws += 1
    else:
        stats.losses += 1
    stats.scored += _bout_points(own_score, own)
    stats.conceded += _bout_points(opp_score, opp)
    known = own is not None and opp is not None
    stats.ippon_for = _add_technique(stats.ippon_for, own.ippon if known and own else None)
    stats.ippon_against = _add_technique(stats.ippon_against, opp.ippon if known and opp else None)
    stats.wazaari_for = _add_technique(stats.wazaari_for, own.wazaari if known and own else None)
    stats.wazaari_against = _add_technique(stats.wazaari_against, opp.wazaari if known and opp else None)


def compute_round_robin_stats(athlete_ids: Iterable[int], bouts: list[RoundRobinBout]) -> dict[int, StandingStats]:
    stats = {athlete_id: StandingStats() for athlete_id in athlete_ids}
    for bout in bouts:
        if not _is_counted(bout):
            continue
        assert bout.athlete1_id is not None and bout.athlete2_id is not None
        points1, points2 = group_points(bout)
        for athlete_id, points, own_score, opp_score, own, opp in (
            (bout.athlete1_id, points1, bout.score1, bout.score2, bout.techniques1, bout.techniques2),
            (bout.athlete2_id, points2, bout.score2, bout.score1, bout.techniques2, bout.techniques1),
        ):
            row = stats.setdefault(athlete_id, StandingStats())
            _apply(
                row,
                won=bout.winner_id == athlete_id,
                drawn=bout.winner_id is None,
                points=points,
                own_score=own_score,
                opp_score=opp_score,
                own=own,
                opp=opp,
            )
    return stats


KeyFn = Callable[[int], int | None]  # bigger is better; None means the criterion does not apply


def _split_by(ids: list[int], key: KeyFn) -> list[list[int]] | None:
    values = [key(athlete_id) for athlete_id in ids]
    if any(value is None for value in values):
        return None
    levels = sorted({value for value in values if value is not None}, reverse=True)
    if len(levels) < 2:
        return None
    return [[athlete_id for athlete_id, value in zip(ids, values, strict=True) if value == level] for level in levels]


def _negate(value: int | None) -> int | None:
    return None if value is None else -value


def _break_tie(ids: list[int], stats: dict[int, StandingStats], bouts: list[RoundRobinBout]) -> list[_Block]:
    if len(ids) == 1:
        return [_Block(ids)]

    def head_to_head() -> KeyFn:
        members = set(ids)
        points = dict.fromkeys(ids, 0)
        for bout in bouts:
            if _is_counted(bout) and bout.athlete1_id in members and bout.athlete2_id in members:
                assert bout.athlete1_id is not None and bout.athlete2_id is not None
                points1, points2 = group_points(bout)
                points[bout.athlete1_id] += points1
                points[bout.athlete2_id] += points2
        return lambda athlete_id: points[athlete_id]

    criteria: list[tuple[TieBreak, Callable[[], KeyFn]]] = [
        (TieBreak.HEAD_TO_HEAD, head_to_head),
        (TieBreak.SCORED, lambda: lambda athlete_id: stats[athlete_id].scored),
        (TieBreak.CONCEDED, lambda: lambda athlete_id: -stats[athlete_id].conceded),
        (TieBreak.IPPON_FOR, lambda: lambda athlete_id: stats[athlete_id].ippon_for),
        (TieBreak.IPPON_AGAINST, lambda: lambda athlete_id: _negate(stats[athlete_id].ippon_against)),
        (TieBreak.WAZAARI_FOR, lambda: lambda athlete_id: stats[athlete_id].wazaari_for),
        (TieBreak.WAZAARI_AGAINST, lambda: lambda athlete_id: _negate(stats[athlete_id].wazaari_against)),
    ]

    for name, make_key in criteria:
        parts = _split_by(ids, make_key())
        if parts is None:
            continue
        blocks: list[_Block] = []
        for part in parts:
            sub = _break_tie(part, stats, bouts)
            for block in sub:
                if block.resolved_by is None and not block.unresolved:
                    block.resolved_by = name
            blocks.extend(sub)
        return blocks
    return [_Block(ids, unresolved=True)]


def rank_round_robin(athlete_ids: Iterable[int], bouts: list[RoundRobinBout]) -> RoundRobinStandings:
    """Order a group. ``athlete_ids`` sets the members; athletes seen only in bouts are added."""
    stats = compute_round_robin_stats(athlete_ids, bouts)
    for bout in bouts:
        for athlete_id in (bout.athlete1_id, bout.athlete2_id):
            if athlete_id is not None:
                stats.setdefault(athlete_id, StandingStats())

    by_points: dict[int, list[int]] = {}
    for athlete_id, row in stats.items():
        by_points.setdefault(row.points, []).append(athlete_id)

    blocks = [
        block for points in sorted(by_points, reverse=True) for block in _break_tie(by_points[points], stats, bouts)
    ]

    rows: list[StandingRow] = []
    position = 1
    for block in blocks:
        for athlete_id in block.ids:
            rows.append(
                StandingRow(
                    athlete_id=athlete_id,
                    position=position,
                    stats=stats[athlete_id],
                    tie_break=block.resolved_by,
                    unresolved=block.unresolved,
                )
            )
        position += len(block.ids)

    real_bouts = [b for b in bouts if b.athlete1_id is not None and b.athlete2_id is not None]
    return RoundRobinStandings(
        rows=rows,
        all_finished=bool(real_bouts) and all(_is_counted(b) for b in real_bouts),
        unresolved=[block.ids for block in blocks if block.unresolved],
    )


def round_robin_placements(standings: RoundRobinStandings, *, third_places: int = 2) -> BracketPlacements:
    """Places 1, 2 and up to ``third_places`` shared third places from a finished group.

    Nothing is placed until every bout is finished. An unresolved tie leaves its
    places empty, unless all the tied positions earn the same medal (for example a
    tie for positions 3 and 4 when both are third).
    """
    if not standings.all_finished:
        return BracketPlacements(None, None, None, None)

    medal_by_position = {1: 1, 2: 2}
    for offset in range(third_places):
        medal_by_position[3 + offset] = 3

    def medal(position: int) -> int | None:
        return medal_by_position.get(position)

    by_position: dict[int, list[StandingRow]] = {}
    for row in standings.rows:
        by_position.setdefault(row.position, []).append(row)

    awarded: dict[int, int | None] = {}  # position slot -> athlete
    for position, rows in by_position.items():
        slots = range(position, position + len(rows))
        medals = {medal(slot) for slot in slots}
        decided = len(rows) == 1 or len(medals) == 1
        for slot, row in zip(slots, rows, strict=True):
            awarded[slot] = row.athlete_id if decided and medal(slot) is not None else None

    third = [awarded.get(3 + offset) for offset in range(third_places)]
    return BracketPlacements(
        place_1_id=awarded.get(1),
        place_2_id=awarded.get(2),
        place_3_a_id=third[0] if third else None,
        place_3_b_id=third[1] if len(third) > 1 else None,
    )
