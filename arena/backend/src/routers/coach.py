from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from src.database import get_db
from src.dependencies.auth import get_current_coach
from src.models import Application, Athlete, User
from src.schemas import (
    ClubAthleteResponse,
    CoachApplicationCreate,
    CoachApplicationResponse,
    CoachApplicationUpdate,
    CoachAthleteCreate,
    CoachAthleteInput,
    CoachAthleteResponse,
    CoachCategoryResponse,
    CoachTournamentResponse,
    SimilarAthletesConflict,
)
from src.services import coach_portal as portal

router = APIRouter(prefix="/coach", tags=["Coach cabinet"])


def _athlete_response(athlete: Athlete) -> CoachAthleteResponse:
    return CoachAthleteResponse(
        id=athlete.id,
        last_name=athlete.last_name,
        first_name=athlete.first_name,
        gender=athlete.gender,
        birth_date=athlete.birth_date,
        coaches_last_name=[link.coach.last_name for link in athlete.coach_links if link.coach is not None],
    )


def _application_response(application: Application, coach: User) -> CoachApplicationResponse:
    response = CoachApplicationResponse.model_validate(application)
    response.is_mine = application.coach_id == coach.coach_id
    return response


@router.get("/athletes", response_model=list[CoachAthleteResponse])
async def my_athletes(
    coach: User = Depends(get_current_coach), db: AsyncSession = Depends(get_db)
) -> list[CoachAthleteResponse]:
    return [_athlete_response(athlete) for athlete in await portal.list_my_athletes(db, coach)]


@router.get("/athletes/search", response_model=list[ClubAthleteResponse])
async def search_athletes(
    q: str = Query(min_length=2, max_length=100),
    coach: User = Depends(get_current_coach),
    db: AsyncSession = Depends(get_db),
) -> list[ClubAthleteResponse]:
    return await portal.search_club_athletes(db, coach, q)


@router.post(
    "/athletes",
    response_model=CoachAthleteResponse,
    responses={409: {"model": SimilarAthletesConflict, "description": "Similar athletes exist; retry with force"}},
)
async def create_athlete(
    data: CoachAthleteCreate, coach: User = Depends(get_current_coach), db: AsyncSession = Depends(get_db)
) -> CoachAthleteResponse:
    return _athlete_response(await portal.create_my_athlete(db, coach, data))


@router.put("/athletes/{athlete_id}", response_model=CoachAthleteResponse)
async def update_athlete(
    athlete_id: int,
    data: CoachAthleteInput,
    coach: User = Depends(get_current_coach),
    db: AsyncSession = Depends(get_db),
) -> CoachAthleteResponse:
    return _athlete_response(await portal.update_my_athlete(db, coach, athlete_id, data))


@router.post("/athletes/{athlete_id}/claim", response_model=CoachAthleteResponse)
async def claim_athlete(
    athlete_id: int, coach: User = Depends(get_current_coach), db: AsyncSession = Depends(get_db)
) -> CoachAthleteResponse:
    return _athlete_response(await portal.claim_athlete(db, coach, athlete_id))


@router.get("/tournaments", response_model=list[CoachTournamentResponse])
async def tournaments(
    coach: User = Depends(get_current_coach), db: AsyncSession = Depends(get_db)
) -> list[CoachTournamentResponse]:
    return await portal.list_coach_tournaments(db, coach, portal.today_utc())


@router.get("/categories", response_model=list[CoachCategoryResponse])
async def categories(
    _coach: User = Depends(get_current_coach), db: AsyncSession = Depends(get_db)
) -> list[CoachCategoryResponse]:
    return [
        CoachCategoryResponse(id=c.id, name=c.name, min_age=c.min_age, max_age=c.max_age, gender=c.gender)
        for c in await portal.list_categories(db)
    ]


@router.get("/tournaments/{tournament_id}/applications", response_model=list[CoachApplicationResponse])
async def my_applications(
    tournament_id: int, coach: User = Depends(get_current_coach), db: AsyncSession = Depends(get_db)
) -> list[CoachApplicationResponse]:
    applications = await portal.list_my_applications(db, coach, tournament_id)
    return [_application_response(app, coach) for app in applications]


@router.post("/tournaments/{tournament_id}/applications", response_model=CoachApplicationResponse)
async def submit_application(
    tournament_id: int,
    data: CoachApplicationCreate,
    coach: User = Depends(get_current_coach),
    db: AsyncSession = Depends(get_db),
) -> CoachApplicationResponse:
    application = await portal.create_application(db, coach, tournament_id, data, portal.today_utc())
    return _application_response(application, coach)


@router.put("/applications/{application_id}", response_model=CoachApplicationResponse)
async def update_application(
    application_id: int,
    data: CoachApplicationUpdate,
    coach: User = Depends(get_current_coach),
    db: AsyncSession = Depends(get_db),
) -> CoachApplicationResponse:
    application = await portal.update_application(db, coach, application_id, data, portal.today_utc())
    return _application_response(application, coach)


@router.post("/applications/{application_id}/withdraw", response_model=CoachApplicationResponse)
async def withdraw_application(
    application_id: int, coach: User = Depends(get_current_coach), db: AsyncSession = Depends(get_db)
) -> CoachApplicationResponse:
    application = await portal.withdraw_application(db, coach, application_id, portal.today_utc())
    return _application_response(application, coach)


@router.post("/applications/{application_id}/resubmit", response_model=CoachApplicationResponse)
async def resubmit_application(
    application_id: int, coach: User = Depends(get_current_coach), db: AsyncSession = Depends(get_db)
) -> CoachApplicationResponse:
    application = await portal.resubmit_application(db, coach, application_id, portal.today_utc())
    return _application_response(application, coach)
