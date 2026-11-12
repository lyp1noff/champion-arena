from __future__ import annotations

from collections import defaultdict
from datetime import UTC, datetime

from champion_domain import (
    ApplicationStatus,
    BracketStatus,
    TOURNAMENT_STATUS_TRANSITIONS,
    TournamentStatus,
    admin_can_transition,
)
from fastapi import HTTPException
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import asc, delete, desc, distinct, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from src.models import (
    Application,
    Athlete,
    AthleteCoachLink,
    Bracket,
    BracketMatch,
    BracketParticipant,
    Coach,
    Match,
    TimetableEntry,
    Tournament,
)
from src.schemas import (
    ApplicationCreate,
    BootstrapAthlete,
    BracketMatchesFull,
    BracketResponse,
    TimetableEntryCreate,
    TimetableEntryResponse,
    TimetableReplace,
    TournamentBootstrapSnapshot,
    TournamentCreate,
    TournamentResponse,
    TournamentUpdate,
)
from src.services.brackets import regenerate_tournament_brackets, reorder_seeds_and_get_next
from src.services.coach_portal import add_event, record_event
from src.services.export_file import ExportMode, export_filename, generate_pdf


async def list_tournaments(
    db: AsyncSession,
    page: int,
    limit: int,
    order_by: str,
    order: str,
    search: str | None,
) -> tuple[list[Tournament], int]:
    valid_order_fields = {"id", "name", "location", "start_date", "end_date"}
    order_by = order_by if order_by in valid_order_fields else "id"

    order_column = (
        desc(getattr(Tournament, order_by)) if order.lower() == "desc" else asc(getattr(Tournament, order_by))
    )
    offset = (page - 1) * limit

    filters = [Tournament.name.ilike(f"%{search}%")] if search else []

    total = await db.scalar(select(func.count(Tournament.id)).where(*filters))

    result = await db.execute(select(Tournament).where(*filters).order_by(order_column).offset(offset).limit(limit))
    tournaments = list(result.scalars().all())
    return tournaments, total or 0


async def get_tournament(db: AsyncSession, tournament_id: int) -> Tournament:
    tournament = await db.get(Tournament, tournament_id)
    if not tournament:
        raise HTTPException(status_code=404, detail="Tournament not found")
    return tournament


async def create_tournament(db: AsyncSession, tournament: TournamentCreate) -> Tournament:
    try:
        new_tournament = Tournament(**tournament.model_dump())
        db.add(new_tournament)
        await db.commit()
        await db.refresh(new_tournament)
        return new_tournament
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=400, detail="Tournament with these details already exists")
    except ValueError as exc:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception:
        await db.rollback()
        raise HTTPException(status_code=500, detail="An error occurred while creating the tournament")


async def update_tournament(db: AsyncSession, tournament_id: int, update_data: TournamentUpdate) -> Tournament:
    tournament = await db.get(Tournament, tournament_id)
    if not tournament:
        raise HTTPException(status_code=404, detail="Tournament not found")

    try:
        for key, value in update_data.model_dump(exclude_unset=True).items():
            setattr(tournament, key, value)

        await db.commit()
        await db.refresh(tournament)
        return tournament
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=400, detail="Tournament with these details already exists")
    except Exception:
        await db.rollback()
        raise HTTPException(status_code=500, detail="An error occurred while updating the tournament")


async def delete_tournament(db: AsyncSession, tournament_id: int) -> None:
    tournament = await db.get(Tournament, tournament_id)
    if not tournament:
        raise HTTPException(status_code=404, detail="Tournament not found")

    try:
        await db.delete(tournament)
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=400, detail="Cannot delete tournament due to existing dependencies")
    except Exception:
        await db.rollback()
        raise HTTPException(status_code=500, detail="An error occurred while deleting the tournament")


async def get_tournament_brackets(db: AsyncSession, tournament_id: int, sorted_brackets: bool) -> list[Bracket]:
    query = (
        select(Bracket)
        .filter(Bracket.tournament_id == tournament_id)
        .options(
            selectinload(Bracket.category),
            selectinload(Bracket.place_1_athlete).selectinload(Athlete.coach_links).joinedload(AthleteCoachLink.coach),
            selectinload(Bracket.place_2_athlete).selectinload(Athlete.coach_links).joinedload(AthleteCoachLink.coach),
            selectinload(Bracket.place_3_a_athlete)
            .selectinload(Athlete.coach_links)
            .joinedload(AthleteCoachLink.coach),
            selectinload(Bracket.place_3_b_athlete)
            .selectinload(Athlete.coach_links)
            .joinedload(AthleteCoachLink.coach),
            selectinload(Bracket.participants)
            .selectinload(BracketParticipant.athlete)
            .selectinload(Athlete.coach_links)
            .joinedload(AthleteCoachLink.coach),
        )
    )

    if sorted_brackets:
        query = query.order_by(Bracket.category_id.asc().nullslast(), Bracket.id.asc())
    else:
        query = query.order_by(Bracket.id.asc())

    result = await db.execute(query)
    return list(result.scalars().all())


async def get_participant_count_per_coach(db: AsyncSession, tournament_id: int) -> list[dict[str, int | str]]:
    subquery = (
        select(
            distinct(Athlete.id).label("athlete_id"),
            AthleteCoachLink.coach_id.label("coach_id"),
        )
        .join(BracketParticipant, BracketParticipant.athlete_id == Athlete.id)
        .join(AthleteCoachLink, AthleteCoachLink.athlete_id == Athlete.id)
        .join(Bracket, Bracket.id == BracketParticipant.bracket_id)
        .filter(Bracket.tournament_id == tournament_id)
        .subquery()
    )

    result = await db.execute(
        select(
            Coach.id,
            Coach.last_name,
            Coach.first_name,
            func.count(subquery.c.athlete_id).label("participant_count"),
        )
        .join(subquery, subquery.c.coach_id == Coach.id)
        .group_by(Coach.id, Coach.last_name, Coach.first_name)
        .order_by(func.count(subquery.c.athlete_id).desc())
    )

    coaches_data = result.all()
    return [
        {
            "coach_id": coach_id,
            "coach_last_name": last_name,
            "coach_first_name": first_name,
            "participant_count": participant_count,
        }
        for coach_id, last_name, first_name, participant_count in coaches_data
    ]


async def get_matches_for_tournament_full(db: AsyncSession, tournament_id: int) -> list[Bracket]:
    result = await db.execute(
        select(Bracket)
        .filter(Bracket.tournament_id == tournament_id)
        .options(
            selectinload(Bracket.category),
            selectinload(Bracket.place_1_athlete).selectinload(Athlete.coach_links).joinedload(AthleteCoachLink.coach),
            selectinload(Bracket.place_2_athlete).selectinload(Athlete.coach_links).joinedload(AthleteCoachLink.coach),
            selectinload(Bracket.place_3_a_athlete)
            .selectinload(Athlete.coach_links)
            .joinedload(AthleteCoachLink.coach),
            selectinload(Bracket.place_3_b_athlete)
            .selectinload(Athlete.coach_links)
            .joinedload(AthleteCoachLink.coach),
            selectinload(Bracket.timetable_entry),
            selectinload(Bracket.matches)
            .joinedload(BracketMatch.match)
            .joinedload(Match.athlete1)
            .selectinload(Athlete.coach_links)
            .joinedload(AthleteCoachLink.coach),
            selectinload(Bracket.matches)
            .joinedload(BracketMatch.match)
            .joinedload(Match.athlete2)
            .selectinload(Athlete.coach_links)
            .joinedload(AthleteCoachLink.coach),
            selectinload(Bracket.matches)
            .joinedload(BracketMatch.match)
            .joinedload(Match.winner)
            .selectinload(Athlete.coach_links)
            .joinedload(AthleteCoachLink.coach),
        )
        .order_by(Bracket.id.asc())
    )

    return list(result.scalars().all())


async def get_matches_for_tournament_raw(db: AsyncSession, tournament_id: int) -> list[Bracket]:
    result = await db.execute(
        select(Bracket)
        .join(TimetableEntry, TimetableEntry.bracket_id == Bracket.id)
        .where(
            Bracket.tournament_id == tournament_id,
            TimetableEntry.tournament_id == tournament_id,
        )
        .options(
            selectinload(Bracket.category),
            selectinload(Bracket.place_1_athlete).selectinload(Athlete.coach_links).joinedload(AthleteCoachLink.coach),
            selectinload(Bracket.place_2_athlete).selectinload(Athlete.coach_links).joinedload(AthleteCoachLink.coach),
            selectinload(Bracket.place_3_a_athlete)
            .selectinload(Athlete.coach_links)
            .joinedload(AthleteCoachLink.coach),
            selectinload(Bracket.place_3_b_athlete)
            .selectinload(Athlete.coach_links)
            .joinedload(AthleteCoachLink.coach),
            selectinload(Bracket.timetable_entry),
            selectinload(Bracket.matches)
            .joinedload(BracketMatch.match)
            .joinedload(Match.athlete1)
            .selectinload(Athlete.coach_links)
            .joinedload(AthleteCoachLink.coach),
            selectinload(Bracket.matches)
            .joinedload(BracketMatch.match)
            .joinedload(Match.athlete2)
            .selectinload(Athlete.coach_links)
            .joinedload(AthleteCoachLink.coach),
            selectinload(Bracket.matches)
            .joinedload(BracketMatch.match)
            .joinedload(Match.winner)
            .selectinload(Athlete.coach_links)
            .joinedload(AthleteCoachLink.coach),
        )
        .order_by(
            TimetableEntry.day.asc(),
            TimetableEntry.tatami.asc(),
            TimetableEntry.start_time.asc(),
            TimetableEntry.order_index.asc(),
            Bracket.id.asc(),
        )
    )

    return list(result.scalars().all())


async def get_tournament_bootstrap_snapshot(db: AsyncSession, tournament_id: int) -> TournamentBootstrapSnapshot:
    tournament = await get_tournament(db, tournament_id)
    # Only Tatami reads the snapshot: from now on coaches can no longer change applications.
    tournament.bootstrapped_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(tournament)
    brackets = await get_tournament_brackets(db, tournament_id, sorted_brackets=True)
    bracket_matches = await get_matches_for_tournament_full(db, tournament_id)
    timetable_entries = await list_timetable_entries(db, tournament_id)
    athletes = await list_bootstrap_athletes(db)

    return TournamentBootstrapSnapshot(
        tournament=TournamentResponse.model_validate(tournament),
        brackets=[BracketResponse.model_validate(bracket) for bracket in brackets],
        bracket_matches=[BracketMatchesFull.model_validate(bracket) for bracket in bracket_matches],
        timetable_entries=[TimetableEntryResponse.model_validate(entry) for entry in timetable_entries],
        athletes=athletes,
    )


async def list_bootstrap_athletes(db: AsyncSession) -> list[BootstrapAthlete]:
    """Full athlete roster for Tatami; the athlete list is global, not tournament-scoped."""
    result = await db.execute(
        select(Athlete)
        .options(selectinload(Athlete.coach_links).selectinload(AthleteCoachLink.coach))
        .order_by(Athlete.id.asc())
    )
    return [
        BootstrapAthlete(
            id=athlete.id,
            first_name=athlete.first_name,
            last_name=athlete.last_name,
            coaches_last_name=[link.coach.last_name for link in athlete.coach_links if link.coach is not None],
        )
        for athlete in result.scalars().all()
    ]


async def regenerate_tournament(db: AsyncSession, tournament_id: int) -> None:
    await regenerate_tournament_brackets(db, tournament_id)


async def generate_brackets_export_file(
    db: AsyncSession, tournament_id: int, mode: ExportMode = "filled"
) -> tuple[bytes, str]:
    tournament = await db.get(Tournament, tournament_id)
    if not tournament:
        raise HTTPException(status_code=404, detail="Tournament not found")

    brackets = await get_matches_for_tournament_raw(db, tournament_id)
    # Rendering ~100 pages takes seconds of CPU: keep it off the event loop.
    pdf = await run_in_threadpool(generate_pdf, brackets, tournament.name, start_date=tournament.start_date, mode=mode)
    if pdf is None:
        raise HTTPException(status_code=400, detail="Нет данных для генерации.")
    return pdf, export_filename(tournament.name, mode)


async def update_tournament_status(db: AsyncSession, tournament_id: int, status: str) -> Tournament:
    tournament = await db.get(Tournament, tournament_id)
    if not tournament:
        raise HTTPException(404, "Tournament not found")
    if status not in [s.value for s in TournamentStatus]:
        raise HTTPException(400, f"Invalid status: {status}")
    current_status = TournamentStatus(tournament.status)
    requested_status = TournamentStatus(status)
    if requested_status != current_status and requested_status not in TOURNAMENT_STATUS_TRANSITIONS[current_status]:
        raise HTTPException(409, f"Invalid tournament status transition: {tournament.status} -> {status}")

    try:
        tournament.status = status
        await db.commit()
        await db.refresh(tournament)
        return tournament
    except Exception:
        await db.rollback()
        raise HTTPException(status_code=500, detail="An error occurred while updating tournament status")


async def start_tournament(db: AsyncSession, tournament_id: int) -> None:
    tournament = await db.get(Tournament, tournament_id)
    if not tournament:
        raise HTTPException(404, "Tournament not found")
    if tournament.status != TournamentStatus.UPCOMING.value:
        raise HTTPException(400, "Tournament already started or finished")

    try:
        tournament.status = TournamentStatus.STARTED.value
        await db.commit()
    except Exception:
        await db.rollback()
        raise HTTPException(status_code=500, detail="An error occurred while starting the tournament")


async def get_applications(db: AsyncSession, tournament_id: int) -> list[Application]:
    result = await db.execute(
        select(Application)
        .options(
            selectinload(Application.athlete).selectinload(Athlete.coach_links).joinedload(AthleteCoachLink.coach),
            selectinload(Application.category),
            selectinload(Application.events),
        )
        .where(Application.tournament_id == tournament_id)
        .order_by(Application.id)
    )
    return list(result.scalars().all())


async def submit_application(db: AsyncSession, tournament_id: int, data: ApplicationCreate, actor: str) -> None:
    existing = await db.execute(
        select(Application).where(
            Application.tournament_id == tournament_id,
            Application.athlete_id == data.athlete_id,
            Application.category_id == data.category_id,
        )
    )
    if existing.scalar():
        raise HTTPException(status_code=400, detail="Application already exists")

    try:
        application = Application(
            tournament_id=tournament_id,
            category_id=data.category_id,
            athlete_id=data.athlete_id,
            status=ApplicationStatus.PENDING.value,
            comment=data.comment,
        )
        record_event(
            application,
            actor=actor,
            action="submitted",
            from_status=None,
            to_status=ApplicationStatus.PENDING.value,
            comment=data.comment,
        )
        db.add(application)
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=400, detail="Invalid tournament, athlete, or category")
    except Exception:
        await db.rollback()
        raise HTTPException(status_code=500, detail="An error occurred while submitting the application")


async def approve_application(db: AsyncSession, tournament_id: int, application_id: int, actor: str) -> int:
    app = await db.get(Application, application_id)
    if not app or app.tournament_id != tournament_id:
        raise HTTPException(status_code=404, detail="Application not found")
    if not admin_can_transition(ApplicationStatus(app.status), ApplicationStatus.APPROVED):
        raise HTTPException(status_code=409, detail=f"Application cannot be approved in status {app.status}")

    bracket_result = await db.execute(
        select(Bracket).where(
            Bracket.tournament_id == app.tournament_id,
            Bracket.category_id == app.category_id,
        )
    )
    bracket = bracket_result.scalars().first()
    if not bracket:
        bracket = Bracket(
            tournament_id=app.tournament_id,
            category_id=app.category_id,
        )
        db.add(bracket)
        await db.commit()
        await db.refresh(bracket)

    existing = await db.execute(
        select(BracketParticipant).where(
            BracketParticipant.bracket_id == bracket.id,
            BracketParticipant.athlete_id == app.athlete_id,
        )
    )
    if existing.scalars().first():
        raise HTTPException(status_code=400, detail="Athlete already in bracket")

    result = await db.execute(
        select(BracketParticipant.seed)
        .where(BracketParticipant.bracket_id == bracket.id)
        .order_by(BracketParticipant.seed.desc())
        .limit(1)
    )
    max_seed = result.scalar() or 0
    new_seed = (max_seed or 0) + 1

    participant = BracketParticipant(
        bracket_id=bracket.id,
        athlete_id=app.athlete_id,
        seed=new_seed,
    )
    db.add(participant)

    add_event(
        db,
        app.id,
        actor=actor,
        action="approved",
        from_status=app.status,
        to_status=ApplicationStatus.APPROVED.value,
    )
    app.status = ApplicationStatus.APPROVED.value
    app.review_comment = None

    try:
        await db.commit()
        return bracket.id
    except Exception:
        await db.rollback()
        raise HTTPException(status_code=500, detail="An error occurred while approving the application")


async def approve_all_applications(db: AsyncSession, tournament_id: int, actor: str) -> tuple[int, set[int]]:
    query = select(Application).where(Application.tournament_id == tournament_id)
    query = query.where(Application.status == ApplicationStatus.PENDING.value)
    applications_result = await db.execute(query)
    applications = applications_result.scalars().all()
    if not applications:
        return 0, set()

    apps_by_category: dict[int, list[Application]] = defaultdict(list)
    for app in applications:
        apps_by_category[app.category_id].append(app)

    updated_bracket_ids: set[int] = set()
    for category_id, apps in apps_by_category.items():
        bracket_result = await db.execute(
            select(Bracket).where(
                Bracket.tournament_id == tournament_id,
                Bracket.category_id == category_id,
            )
        )
        bracket = bracket_result.scalars().first()
        if not bracket:
            bracket = Bracket(
                tournament_id=tournament_id,
                category_id=category_id,
            )
            db.add(bracket)
            await db.commit()
            await db.refresh(bracket)

        max_seed_result = await db.execute(
            select(BracketParticipant.seed)
            .where(BracketParticipant.bracket_id == bracket.id)
            .order_by(BracketParticipant.seed.desc())
            .limit(1)
        )
        max_seed = max_seed_result.scalar() or 0
        for i, app in enumerate(apps):
            existing = await db.execute(
                select(BracketParticipant).where(
                    BracketParticipant.bracket_id == bracket.id,
                    BracketParticipant.athlete_id == app.athlete_id,
                )
            )
            # Already in the bracket (e.g. added manually): still mark approved,
            # otherwise the application would stay pending forever.
            if not existing.scalars().first():
                participant = BracketParticipant(
                    bracket_id=bracket.id,
                    athlete_id=app.athlete_id,
                    seed=max_seed + i + 1,
                )
                db.add(participant)
            add_event(
                db,
                app.id,
                actor=actor,
                action="approved",
                from_status=app.status,
                to_status=ApplicationStatus.APPROVED.value,
            )
            app.status = ApplicationStatus.APPROVED.value
        updated_bracket_ids.add(bracket.id)

    try:
        await db.commit()
        return len(applications), updated_bracket_ids
    except Exception:
        await db.rollback()
        raise HTTPException(status_code=500, detail="An error occurred while approving applications")


async def remove_competitor(db: AsyncSession, participant_id: int, actor: str) -> int | None:
    result = await db.execute(
        select(BracketParticipant)
        .options(selectinload(BracketParticipant.bracket))
        .where(BracketParticipant.id == participant_id)
    )
    participant = result.scalars().first()

    if not participant:
        raise HTTPException(status_code=404, detail="Participant not found")

    bracket = participant.bracket
    bracket_id = participant.bracket_id

    try:
        await db.delete(participant)
        await reorder_seeds_and_get_next(db, bracket_id)

        # The athlete drops out of this category only: reject the matching
        # application (kept for history) instead of deleting every application
        # of the athlete in the tournament.
        if bracket is not None and participant.athlete_id is not None:
            app = await db.scalar(
                select(Application).where(
                    Application.tournament_id == bracket.tournament_id,
                    Application.category_id == bracket.category_id,
                    Application.athlete_id == participant.athlete_id,
                    Application.status == ApplicationStatus.APPROVED.value,
                )
            )
            if app is not None:
                add_event(
                    db,
                    app.id,
                    actor=actor,
                    action="removed",
                    from_status=app.status,
                    to_status=ApplicationStatus.REJECTED.value,
                    comment="Removed from the bracket",
                )
                app.status = ApplicationStatus.REJECTED.value

        await db.commit()
        return bracket_id
    except Exception:
        await db.rollback()
        raise HTTPException(status_code=500, detail="An error occurred while removing the competitor")


# action -> (statuses it applies to, target status)
_REVIEW_ACTIONS: dict[str, tuple[frozenset[ApplicationStatus], ApplicationStatus]] = {
    "return": (frozenset({ApplicationStatus.PENDING}), ApplicationStatus.RETURNED),
    "reject": (
        frozenset({ApplicationStatus.PENDING, ApplicationStatus.RETURNED, ApplicationStatus.APPROVED}),
        ApplicationStatus.REJECTED,
    ),
    "unapprove": (frozenset({ApplicationStatus.APPROVED}), ApplicationStatus.PENDING),
    "reopen": (frozenset({ApplicationStatus.REJECTED}), ApplicationStatus.PENDING),
}
_REVIEW_EVENT_NAMES = {"return": "returned", "reject": "rejected", "unapprove": "unapproved", "reopen": "reopened"}


async def _remove_from_bracket(db: AsyncSession, app: Application) -> int | None:
    """Drop the athlete of an approved application from its bracket. Returns the bracket to regenerate."""
    bracket = await db.scalar(
        select(Bracket).where(Bracket.tournament_id == app.tournament_id, Bracket.category_id == app.category_id)
    )
    if bracket is None:
        return None
    if bracket.status != BracketStatus.PENDING.value:
        raise HTTPException(status_code=409, detail="The bracket has already started")
    participant = await db.scalar(
        select(BracketParticipant).where(
            BracketParticipant.bracket_id == bracket.id, BracketParticipant.athlete_id == app.athlete_id
        )
    )
    if participant is None:
        return None
    await db.delete(participant)
    await db.flush()
    await reorder_seeds_and_get_next(db, bracket.id)
    return bracket.id


async def review_application(
    db: AsyncSession,
    tournament_id: int,
    application_id: int,
    action: str,
    comment: str | None,
    actor: str,
) -> int | None:
    """Admin review step other than approve. Returns a bracket id to regenerate, if any."""
    app = await db.get(Application, application_id)
    if not app or app.tournament_id != tournament_id:
        raise HTTPException(status_code=404, detail="Application not found")
    allowed_from, target = _REVIEW_ACTIONS[action]
    current = ApplicationStatus(app.status)
    if current not in allowed_from or not admin_can_transition(current, target):
        raise HTTPException(status_code=409, detail=f"Cannot {action} an application in status {app.status}")
    if action == "return" and not comment:
        raise HTTPException(status_code=422, detail="Tell the coach what to change")

    bracket_id = await _remove_from_bracket(db, app) if current == ApplicationStatus.APPROVED else None

    add_event(
        db,
        app.id,
        actor=actor,
        action=_REVIEW_EVENT_NAMES[action],
        from_status=app.status,
        to_status=target.value,
        comment=comment,
    )
    app.status = target.value
    if action == "reopen":
        app.review_comment = None
    elif comment:
        app.review_comment = comment
    await db.commit()
    return bracket_id


async def clear_bootstrap_lock(db: AsyncSession, tournament_id: int) -> Tournament:
    tournament = await get_tournament(db, tournament_id)
    tournament.bootstrapped_at = None
    await db.commit()
    await db.refresh(tournament)
    return tournament


async def list_timetable_entries(db: AsyncSession, tournament_id: int) -> list[TimetableEntry]:
    result = await db.execute(
        select(TimetableEntry)
        .where(TimetableEntry.tournament_id == tournament_id)
        .options(selectinload(TimetableEntry.bracket).selectinload(Bracket.category))
        .order_by(
            TimetableEntry.day.asc(),
            TimetableEntry.tatami.asc(),
            TimetableEntry.start_time.asc(),
            TimetableEntry.order_index.asc(),
        )
    )
    return list(result.scalars().all())


async def replace_timetable_entries(
    db: AsyncSession, tournament_id: int, payload: TimetableReplace
) -> list[TimetableEntry]:
    entries_payload = payload.entries
    bracket_ids = [entry.bracket_id for entry in entries_payload if entry.bracket_id is not None]
    if len(bracket_ids) != len(set(bracket_ids)):
        raise HTTPException(status_code=400, detail="Duplicate bracket_id in timetable")

    def _label(entry: TimetableEntryCreate) -> str:
        if entry.bracket_id is not None:
            return f"bracket_id {entry.bracket_id}"
        if entry.title:
            return f"title '{entry.title}'"
        return f"entry_type {entry.entry_type}"

    for entry in entries_payload:
        if entry.end_time < entry.start_time:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"End time must be after start time (day {entry.day}, tatami {entry.tatami}, "
                    f"{entry.start_time}-{entry.end_time}, {_label(entry)})"
                ),
            )

    grouped: dict[tuple[int, int], list[TimetableEntryCreate]] = defaultdict(list)
    for entry in entries_payload:
        grouped[(entry.day, entry.tatami)].append(entry)

    for (day, tatami), items in grouped.items():
        by_time = sorted(items, key=lambda e: (e.start_time, e.end_time, e.order_index))
        for prev, current in zip(by_time, by_time[1:]):
            if prev.end_time > current.start_time:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Entries overlap on day {day}, tatami {tatami}: "
                        f"{prev.start_time}-{prev.end_time} ({_label(prev)}) overlaps "
                        f"{current.start_time}-{current.end_time} ({_label(current)})"
                    ),
                )

        by_order = sorted(items, key=lambda e: e.order_index)
        last_time = None
        for entry in by_order:
            current_time = (entry.start_time, entry.end_time)
            if last_time and current_time < last_time:
                raise HTTPException(
                    status_code=400,
                    detail=f"Timetable order does not match time order (day {day}, tatami {tatami})",
                )
            last_time = current_time

    await db.execute(delete(TimetableEntry).where(TimetableEntry.tournament_id == tournament_id))
    entries = [
        TimetableEntry(
            tournament_id=tournament_id,
            entry_type=item.entry_type,
            day=item.day,
            tatami=item.tatami,
            start_time=item.start_time,
            end_time=item.end_time,
            order_index=item.order_index,
            title=item.title,
            notes=item.notes,
            bracket_id=item.bracket_id,
        )
        for item in payload.entries
    ]
    db.add_all(entries)
    await db.commit()
    result = await db.execute(
        select(TimetableEntry)
        .where(TimetableEntry.tournament_id == tournament_id)
        .options(selectinload(TimetableEntry.bracket).selectinload(Bracket.category))
        .order_by(
            TimetableEntry.day.asc(),
            TimetableEntry.tatami.asc(),
            TimetableEntry.start_time.asc(),
            TimetableEntry.order_index.asc(),
        )
    )
    return list(result.scalars().all())
