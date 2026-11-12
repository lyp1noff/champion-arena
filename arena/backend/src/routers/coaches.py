from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.database import get_db
from src.dependencies.auth import require_admin
from src.models import AthleteCoachLink, Coach, User
from src.schemas import (
    CoachAccountCreate,
    CoachAccountResponse,
    CoachAccountUpdate,
    CoachCreate,
    CoachResponse,
    CoachUpdate,
    PasswordLinkResponse,
)
from src.services.accounts import (
    account_response,
    active_link_expiry_by_user,
    create_coach_account,
    create_password_link,
    get_coach_account,
    set_coach_account_active,
)

router = APIRouter(prefix="/coaches", tags=["Coaches"], dependencies=[Depends(require_admin)])


def _coach_response(coach: Coach, athlete_count: int = 0, account: CoachAccountResponse | None = None) -> CoachResponse:
    return CoachResponse(
        id=coach.id,
        first_name=coach.first_name,
        last_name=coach.last_name,
        athlete_count=athlete_count,
        account=account,
    )


@router.get("", response_model=list[CoachResponse])
async def get_coaches(db: AsyncSession = Depends(get_db)) -> list[CoachResponse]:
    result = await db.execute(
        select(Coach, func.count(AthleteCoachLink.id))
        .outerjoin(AthleteCoachLink, AthleteCoachLink.coach_id == Coach.id)
        .group_by(Coach.id)
        .order_by(Coach.last_name, Coach.first_name, Coach.id)
    )
    rows = result.all()
    users_result = await db.execute(select(User).where(User.coach_id.is_not(None)))
    users_by_coach = {user.coach_id: user for user in users_result.scalars().all()}
    link_expiry = await active_link_expiry_by_user(db, [user.id for user in users_by_coach.values()])

    def account_for(coach_id: int) -> CoachAccountResponse | None:
        user = users_by_coach.get(coach_id)
        return account_response(user, link_expiry.get(user.id)) if user else None

    return [_coach_response(coach, int(athlete_count), account_for(coach.id)) for coach, athlete_count in rows]


@router.get("/{id}", response_model=CoachResponse)
async def get_coach(id: int, db: AsyncSession = Depends(get_db)) -> CoachResponse:
    result = await db.execute(
        select(Coach, func.count(AthleteCoachLink.id))
        .outerjoin(AthleteCoachLink, AthleteCoachLink.coach_id == Coach.id)
        .where(Coach.id == id)
        .group_by(Coach.id)
    )
    row = result.one_or_none()
    if row is None:
        raise HTTPException(status_code=404, detail="Coach not found")
    coach, athlete_count = row
    user = await get_coach_account(db, id)
    account = None
    if user is not None:
        link_expiry = await active_link_expiry_by_user(db, [user.id])
        account = account_response(user, link_expiry.get(user.id))
    return _coach_response(coach, int(athlete_count), account)


@router.post("", response_model=CoachResponse)
async def create_coach(coach: CoachCreate, db: AsyncSession = Depends(get_db)) -> CoachResponse:
    new_coach = Coach(first_name=coach.first_name, last_name=coach.last_name)
    db.add(new_coach)
    await db.commit()
    await db.refresh(new_coach)
    return _coach_response(new_coach)


@router.put("/{id}", response_model=CoachResponse)
async def update_coach(id: int, coach_data: CoachUpdate, db: AsyncSession = Depends(get_db)) -> CoachResponse:
    coach = await db.get(Coach, id)
    if coach is None:
        raise HTTPException(status_code=404, detail="Coach not found")

    coach.first_name = coach_data.first_name
    coach.last_name = coach_data.last_name
    athlete_count = await db.scalar(
        select(func.count()).select_from(AthleteCoachLink).where(AthleteCoachLink.coach_id == id)
    )
    await db.commit()
    await db.refresh(coach)
    return _coach_response(coach, int(athlete_count or 0))


@router.delete("/{id}", status_code=204)
async def delete_coach(id: int, db: AsyncSession = Depends(get_db)) -> None:
    coach = await db.get(Coach, id, with_for_update=True)
    if coach is None:
        raise HTTPException(status_code=404, detail="Coach not found")

    athlete_count = await db.scalar(
        select(func.count()).select_from(AthleteCoachLink).where(AthleteCoachLink.coach_id == id)
    )
    if athlete_count:
        raise HTTPException(status_code=409, detail="Coach cannot be deleted while athletes are assigned")
    if await get_coach_account(db, id) is not None:
        raise HTTPException(status_code=409, detail="Coach cannot be deleted while an account exists")

    await db.delete(coach)
    await db.commit()


@router.post("/{id}/account", response_model=PasswordLinkResponse)
async def create_account(id: int, data: CoachAccountCreate, db: AsyncSession = Depends(get_db)) -> PasswordLinkResponse:
    """Create a login for the coach. The returned token is shown once; build the invite link from it."""
    user, token, expires_at = await create_coach_account(db, id, data.username)
    return PasswordLinkResponse(account=account_response(user, expires_at), token=token, expires_at=expires_at)


@router.post("/{id}/account/link", response_model=PasswordLinkResponse)
async def create_account_link(id: int, db: AsyncSession = Depends(get_db)) -> PasswordLinkResponse:
    """New invite (no password yet) or password-reset link; previous unused links stop working."""
    user, token, expires_at = await create_password_link(db, id)
    return PasswordLinkResponse(account=account_response(user, expires_at), token=token, expires_at=expires_at)


@router.patch("/{id}/account", response_model=CoachAccountResponse)
async def update_account(id: int, data: CoachAccountUpdate, db: AsyncSession = Depends(get_db)) -> CoachAccountResponse:
    user = await set_coach_account_active(db, id, data.is_active)
    link_expiry = await active_link_expiry_by_user(db, [user.id])
    return account_response(user, link_expiry.get(user.id))
