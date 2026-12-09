"""Coach cabinet: the coach's own athletes and tournament applications.

Rules (see champion_domain.application_policy):
- a coach applies only athletes linked to them, and only while registration is open;
- before review (pending/returned) the coach may edit or withdraw; returned and
  withdrawn applications can be resubmitted; after approval only the admin edits;
- every status change is written to application_events.
"""

from collections.abc import Sequence
from datetime import UTC, date, datetime

from champion_domain import ApplicationStatus, TournamentStatus, coach_can_edit, coach_can_resubmit, coach_can_withdraw
from fastapi import HTTPException
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from src.logger import logger
from src.models import (
    Application,
    ApplicationEvent,
    Athlete,
    AthleteCoachLink,
    Category,
    Tournament,
    User,
)
from src.schemas import (
    ClubAthleteResponse,
    CoachApplicationCreate,
    CoachApplicationUpdate,
    CoachAthleteCreate,
    CoachAthleteInput,
    CoachTournamentResponse,
)

SEARCH_LIMIT = 20


def today_utc() -> date:
    return datetime.now(UTC).date()


def is_registration_open(tournament: Tournament, today: date) -> bool:
    if tournament.status != TournamentStatus.UPCOMING.value or tournament.bootstrapped_at is not None:
        return False
    start, end = tournament.registration_start_date, tournament.registration_end_date
    return start is not None and end is not None and start <= today <= end


def record_event(
    application: Application,
    *,
    actor: str,
    action: str,
    from_status: str | None,
    to_status: str,
    comment: str | None = None,
) -> None:
    application.events.append(
        ApplicationEvent(
            actor=actor[:50],
            action=action,
            from_status=from_status,
            to_status=to_status,
            comment=comment,
        )
    )


def add_event(
    db: AsyncSession,
    application_id: int,
    *,
    actor: str,
    action: str,
    from_status: str | None,
    to_status: str,
    comment: str | None = None,
) -> None:
    """Event row for an application whose `events` collection is not loaded (avoids async lazy loads)."""
    db.add(
        ApplicationEvent(
            application_id=application_id,
            actor=actor[:50],
            action=action,
            from_status=from_status,
            to_status=to_status,
            comment=comment,
        )
    )


def _coach_id(coach: User) -> int:
    assert coach.coach_id is not None  # guaranteed by get_current_coach
    return coach.coach_id


def _coach_names(athlete: Athlete) -> list[str]:
    return [link.coach.last_name for link in athlete.coach_links if link.coach is not None]


def club_athlete(athlete: Athlete, coach_id: int) -> ClubAthleteResponse:
    return ClubAthleteResponse(
        id=athlete.id,
        last_name=athlete.last_name,
        first_name=athlete.first_name,
        birth_year=athlete.birth_date.year if athlete.birth_date else None,
        coaches_last_name=_coach_names(athlete),
        is_mine=any(link.coach_id == coach_id for link in athlete.coach_links),
    )


ATHLETE_COACHES = selectinload(Athlete.coach_links).selectinload(AthleteCoachLink.coach)
APPLICATION_DETAILS = (
    selectinload(Application.athlete),
    selectinload(Application.category),
    selectinload(Application.events),
)


# --- athletes ---------------------------------------------------------------


async def list_my_athletes(db: AsyncSession, coach: User) -> list[Athlete]:
    result = await db.execute(
        select(Athlete)
        .join(AthleteCoachLink, AthleteCoachLink.athlete_id == Athlete.id)
        .where(AthleteCoachLink.coach_id == _coach_id(coach))
        .options(ATHLETE_COACHES)
        .order_by(Athlete.last_name, Athlete.first_name, Athlete.id)
    )
    return list(result.scalars().unique().all())


async def search_club_athletes(db: AsyncSession, coach: User, query: str) -> list[ClubAthleteResponse]:
    tokens = [token for token in query.split() if token][:3]
    if not tokens or len(query.strip()) < 2:
        return []
    statement = select(Athlete).options(ATHLETE_COACHES)
    for token in tokens:
        pattern = f"%{token}%"
        statement = statement.where(or_(Athlete.last_name.ilike(pattern), Athlete.first_name.ilike(pattern)))
    result = await db.execute(statement.order_by(Athlete.last_name, Athlete.first_name).limit(SEARCH_LIMIT))
    return [club_athlete(athlete, _coach_id(coach)) for athlete in result.scalars().all()]


def normalize_name(value: str) -> str:
    """Cheap normalization for duplicate warnings; smarter matching comes with the admin dedup page."""
    value = value.strip().lower()
    for char in ("'", "’", "ʼ", "`", "-", " "):
        value = value.replace(char, "")
    return value.replace("ё", "е")


async def find_similar_athletes(db: AsyncSession, data: CoachAthleteInput) -> list[Athlete]:
    last, first = normalize_name(data.last_name), normalize_name(data.first_name)
    result = await db.execute(select(Athlete).options(ATHLETE_COACHES))
    similar = []
    for athlete in result.scalars().all():
        same_last = normalize_name(athlete.last_name) == last
        same_first = normalize_name(athlete.first_name) == first
        if same_last and (same_first or athlete.birth_date == data.birth_date):
            similar.append(athlete)
    return similar


async def create_my_athlete(db: AsyncSession, coach: User, data: CoachAthleteCreate) -> Athlete:
    if not data.force:
        similar = await find_similar_athletes(db, data)
        if similar:
            raise HTTPException(
                status_code=409,
                detail={
                    "message": "Similar athletes already exist",
                    "candidates": [club_athlete(a, _coach_id(coach)).model_dump() for a in similar],
                },
            )
    athlete = Athlete(
        last_name=data.last_name,
        first_name=data.first_name,
        gender=data.gender,
        birth_date=data.birth_date,
    )
    athlete.coach_links.append(AthleteCoachLink(coach_id=_coach_id(coach)))
    db.add(athlete)
    await db.commit()
    logger.info("Coach %s created athlete %s (force=%s)", coach.username, athlete.id, data.force)
    return await _load_athlete(db, athlete.id)


async def _load_athlete(db: AsyncSession, athlete_id: int) -> Athlete:
    athlete = await db.scalar(
        select(Athlete)
        .where(Athlete.id == athlete_id)
        .options(ATHLETE_COACHES)
        .execution_options(populate_existing=True)
    )
    if athlete is None:
        raise HTTPException(status_code=404, detail="Athlete not found")
    return athlete


async def _require_my_athlete(db: AsyncSession, coach: User, athlete_id: int) -> Athlete:
    athlete = await _load_athlete(db, athlete_id)
    if not any(link.coach_id == _coach_id(coach) for link in athlete.coach_links):
        raise HTTPException(status_code=403, detail="Athlete is not linked to you")
    return athlete


async def update_my_athlete(db: AsyncSession, coach: User, athlete_id: int, data: CoachAthleteInput) -> Athlete:
    athlete = await _require_my_athlete(db, coach, athlete_id)
    locked = await db.scalar(
        select(Application.id)
        .join(Tournament, Tournament.id == Application.tournament_id)
        .where(
            Application.athlete_id == athlete_id,
            Application.status == ApplicationStatus.APPROVED.value,
            Tournament.status != TournamentStatus.FINISHED.value,
        )
        .limit(1)
    )
    if locked is not None:
        raise HTTPException(
            status_code=409, detail="Athlete has an approved application in an active tournament; ask the admin"
        )
    athlete.last_name = data.last_name
    athlete.first_name = data.first_name
    athlete.gender = data.gender
    athlete.birth_date = data.birth_date
    await db.commit()
    return await _load_athlete(db, athlete_id)


async def claim_athlete(db: AsyncSession, coach: User, athlete_id: int) -> Athlete:
    """'Take this athlete': link an existing club athlete to the coach (other links stay)."""
    athlete = await _load_athlete(db, athlete_id)
    if not any(link.coach_id == _coach_id(coach) for link in athlete.coach_links):
        db.add(AthleteCoachLink(athlete_id=athlete.id, coach_id=_coach_id(coach)))
        await db.commit()
        logger.info(
            "Coach %s claimed athlete %s (previous coaches: %s)", coach.username, athlete.id, _coach_names(athlete)
        )
    return await _load_athlete(db, athlete_id)


# --- tournaments and applications -------------------------------------------


async def list_coach_tournaments(db: AsyncSession, coach: User, today: date) -> list[CoachTournamentResponse]:
    my_counts: dict[int, int] = {}
    result = await db.execute(select(Application.tournament_id).where(Application.coach_id == _coach_id(coach)))
    for tournament_id in result.scalars().all():
        my_counts[tournament_id] = my_counts.get(tournament_id, 0) + 1

    tournaments = await db.execute(
        select(Tournament)
        .where(or_(Tournament.status == TournamentStatus.UPCOMING.value, Tournament.id.in_(list(my_counts))))
        .order_by(Tournament.start_date.desc(), Tournament.id.desc())
    )
    return [
        CoachTournamentResponse(
            id=t.id,
            name=t.name,
            location=t.location,
            start_date=t.start_date,
            end_date=t.end_date,
            registration_start_date=t.registration_start_date,
            registration_end_date=t.registration_end_date,
            status=TournamentStatus(t.status),
            registration_open=is_registration_open(t, today),
            my_applications=my_counts.get(t.id, 0),
        )
        for t in tournaments.scalars().all()
    ]


async def list_categories(db: AsyncSession) -> Sequence[Category]:
    result = await db.execute(select(Category).order_by(Category.name))
    return result.scalars().all()


async def list_my_applications(db: AsyncSession, coach: User, tournament_id: int) -> list[Application]:
    """Applications the coach owns, plus admin-entered ones for the coach's athletes (read-only)."""
    my_athletes = select(AthleteCoachLink.athlete_id).where(AthleteCoachLink.coach_id == _coach_id(coach))
    result = await db.execute(
        select(Application)
        .where(
            Application.tournament_id == tournament_id,
            or_(
                Application.coach_id == _coach_id(coach),
                (Application.coach_id.is_(None) & Application.athlete_id.in_(my_athletes)),
            ),
        )
        .options(*APPLICATION_DETAILS)
        .order_by(Application.id)
    )
    return list(result.scalars().all())


async def _load_application(db: AsyncSession, application_id: int) -> Application:
    application = await db.scalar(
        select(Application)
        .where(Application.id == application_id)
        .options(*APPLICATION_DETAILS)
        .execution_options(populate_existing=True)
    )
    if application is None:
        raise HTTPException(status_code=404, detail="Application not found")
    return application


async def _require_open_tournament(db: AsyncSession, tournament_id: int, today: date) -> Tournament:
    tournament = await db.get(Tournament, tournament_id)
    if tournament is None:
        raise HTTPException(status_code=404, detail="Tournament not found")
    if not is_registration_open(tournament, today):
        raise HTTPException(status_code=409, detail="Registration is closed")
    return tournament


async def _require_category(db: AsyncSession, category_id: int) -> None:
    if await db.get(Category, category_id) is None:
        raise HTTPException(status_code=404, detail="Category not found")


async def _require_my_application(db: AsyncSession, coach: User, application_id: int) -> Application:
    application = await _load_application(db, application_id)
    if application.coach_id != _coach_id(coach):
        raise HTTPException(status_code=403, detail="Application belongs to another coach or the admin")
    return application


async def _find_existing_application(
    db: AsyncSession, *, tournament_id: int, athlete_id: int, category_id: int, exclude_id: int | None = None
) -> Application | None:
    statement = select(Application).where(
        Application.tournament_id == tournament_id,
        Application.athlete_id == athlete_id,
        Application.category_id == category_id,
    )
    if exclude_id is not None:
        statement = statement.where(Application.id != exclude_id)
    result = await db.execute(statement.options(*APPLICATION_DETAILS))
    return result.scalar_one_or_none()


async def create_application(
    db: AsyncSession, coach: User, tournament_id: int, data: CoachApplicationCreate, today: date
) -> Application:
    await _require_open_tournament(db, tournament_id, today)
    await _require_my_athlete(db, coach, data.athlete_id)
    await _require_category(db, data.category_id)

    existing = await _find_existing_application(
        db, tournament_id=tournament_id, athlete_id=data.athlete_id, category_id=data.category_id
    )
    if existing is not None:
        status = ApplicationStatus(existing.status)
        if existing.coach_id != _coach_id(coach) or not coach_can_resubmit(status):
            raise HTTPException(status_code=409, detail=f"Application already exists ({existing.status})")
        # A withdrawn/returned application of this coach is reused: resubmit it.
        record_event(
            existing,
            actor=coach.username,
            action="resubmitted",
            from_status=existing.status,
            to_status=ApplicationStatus.PENDING.value,
            comment=data.comment,
        )
        existing.status = ApplicationStatus.PENDING.value
        existing.comment = data.comment
        await db.commit()
        return await _load_application(db, existing.id)

    application = Application(
        tournament_id=tournament_id,
        athlete_id=data.athlete_id,
        category_id=data.category_id,
        coach_id=_coach_id(coach),
        comment=data.comment,
        status=ApplicationStatus.PENDING.value,
    )
    record_event(
        application,
        actor=coach.username,
        action="submitted",
        from_status=None,
        to_status=ApplicationStatus.PENDING.value,
        comment=data.comment,
    )
    db.add(application)
    await db.commit()
    return await _load_application(db, application.id)


async def update_application(
    db: AsyncSession, coach: User, application_id: int, data: CoachApplicationUpdate, today: date
) -> Application:
    """Edit before review. Editing a returned application resubmits it."""
    application = await _require_my_application(db, coach, application_id)
    await _require_open_tournament(db, application.tournament_id, today)
    status = ApplicationStatus(application.status)
    if not coach_can_edit(status):
        raise HTTPException(status_code=409, detail=f"Application cannot be edited in status {status}")
    await _require_category(db, data.category_id)
    duplicate = await _find_existing_application(
        db,
        tournament_id=application.tournament_id,
        athlete_id=application.athlete_id,
        category_id=data.category_id,
        exclude_id=application.id,
    )
    if duplicate is not None:
        raise HTTPException(status_code=409, detail="Athlete already has an application in this category")

    application.category_id = data.category_id
    application.comment = data.comment
    record_event(
        application,
        actor=coach.username,
        action="resubmitted" if status == ApplicationStatus.RETURNED else "edited",
        from_status=status.value,
        to_status=ApplicationStatus.PENDING.value,
        comment=data.comment,
    )
    application.status = ApplicationStatus.PENDING.value
    await db.commit()
    return await _load_application(db, application.id)


async def withdraw_application(db: AsyncSession, coach: User, application_id: int, today: date) -> Application:
    application = await _require_my_application(db, coach, application_id)
    await _require_open_tournament(db, application.tournament_id, today)
    status = ApplicationStatus(application.status)
    if not coach_can_withdraw(status):
        raise HTTPException(status_code=409, detail=f"Application cannot be withdrawn in status {status}")
    record_event(
        application,
        actor=coach.username,
        action="withdrawn",
        from_status=status.value,
        to_status=ApplicationStatus.WITHDRAWN.value,
    )
    application.status = ApplicationStatus.WITHDRAWN.value
    await db.commit()
    return await _load_application(db, application.id)


async def resubmit_application(db: AsyncSession, coach: User, application_id: int, today: date) -> Application:
    application = await _require_my_application(db, coach, application_id)
    await _require_open_tournament(db, application.tournament_id, today)
    status = ApplicationStatus(application.status)
    if not coach_can_resubmit(status):
        raise HTTPException(status_code=409, detail=f"Application cannot be resubmitted in status {status}")
    record_event(
        application,
        actor=coach.username,
        action="resubmitted",
        from_status=status.value,
        to_status=ApplicationStatus.PENDING.value,
    )
    application.status = ApplicationStatus.PENDING.value
    await db.commit()
    return await _load_application(db, application.id)
