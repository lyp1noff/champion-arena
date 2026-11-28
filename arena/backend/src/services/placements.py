"""Bracket places from the bracket's bouts: single elimination by the final, round robin by the group table."""

from collections.abc import Sequence
from typing import Any

from champion_domain import (
    BracketPlacements,
    MatchStatus,
    PlacementMatchInput,
    RoundRobinBout,
    RoundRobinStandings,
    StandingRow,
    Techniques,
    compute_bracket_placements,
    rank_round_robin,
    round_robin_placements,
)
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.models import Bracket, BracketMatch, BracketParticipant, BracketType, Match, MatchStage


def match_techniques(match: Match, side: int) -> Techniques | None:
    values = [getattr(match, f"{name}_athlete{side}") for name in ("yuko", "wazaari", "ippon")]
    if any(value is None for value in values):
        return None
    yuko, wazaari, ippon = values
    return Techniques(yuko=yuko, wazaari=wazaari, ippon=ippon)


def round_robin_bout(match: Match) -> RoundRobinBout:
    return RoundRobinBout(
        athlete1_id=match.athlete1_id,
        athlete2_id=match.athlete2_id,
        finished=match.status == MatchStatus.FINISHED.value,
        winner_id=match.winner_id,
        score1=match.score_athlete1,
        score2=match.score_athlete2,
        techniques1=match_techniques(match, 1),
        techniques2=match_techniques(match, 2),
    )


def round_robin_standings(participant_ids: Sequence[int], matches: Sequence[Match]) -> RoundRobinStandings:
    return rank_round_robin(participant_ids, [round_robin_bout(match) for match in matches])


def standing_row_json(row: StandingRow) -> dict[str, Any]:
    stats = row.stats
    return {
        "athlete_id": row.athlete_id,
        "position": row.position,
        "bouts": stats.bouts,
        "wins": stats.wins,
        "draws": stats.draws,
        "losses": stats.losses,
        "points": stats.points,
        "scored": stats.scored,
        "conceded": stats.conceded,
        "ippon_for": stats.ippon_for,
        "ippon_against": stats.ippon_against,
        "wazaari_for": stats.wazaari_for,
        "wazaari_against": stats.wazaari_against,
        "tie_break": row.tie_break.value if row.tie_break else None,
        "unresolved": row.unresolved,
    }


async def _participant_ids(db: AsyncSession, bracket_id: int) -> list[int]:
    rows = await db.scalars(
        select(BracketParticipant.athlete_id)
        .where(BracketParticipant.bracket_id == bracket_id, BracketParticipant.athlete_id.is_not(None))
        .order_by(BracketParticipant.seed)
    )
    return [athlete_id for athlete_id in rows.all() if athlete_id is not None]


async def recompute_bracket_placements(db: AsyncSession, bracket: Bracket) -> None:
    rows = (
        await db.execute(
            select(BracketMatch, Match)
            .join(Match, Match.id == BracketMatch.match_id)
            .where(BracketMatch.bracket_id == bracket.id)
        )
    ).all()

    placements: BracketPlacements
    if bracket.type == BracketType.ROUND_ROBIN.value:
        standings = round_robin_standings(await _participant_ids(db, bracket.id), [match for _, match in rows])
        placements = round_robin_placements(standings)
        bracket.standings = [standing_row_json(row) for row in standings.rows]
    else:
        placements = compute_bracket_placements(
            [
                PlacementMatchInput(
                    round_number=bm.round_number,
                    stage=match.stage,
                    status=MatchStatus(match.status),
                    winner_id=match.winner_id,
                    athlete1_id=match.athlete1_id,
                    athlete2_id=match.athlete2_id,
                    repechage_side=match.repechage_side,
                    repechage_step=match.repechage_step,
                )
                for bm, match in rows
            ],
            repechage_stage_value=MatchStage.REPECHAGE.value,
            finished_status_value=MatchStatus.FINISHED,
        )
        bracket.standings = None

    bracket.place_1_id = placements.place_1_id
    bracket.place_2_id = placements.place_2_id
    bracket.place_3_a_id = placements.place_3_a_id
    bracket.place_3_b_id = placements.place_3_b_id
