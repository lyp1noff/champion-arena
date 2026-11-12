"""Coach accounts and one-time password links (invite / reset).

Links are handed to coaches manually (Viber/Telegram), so no mail server is
needed. Only a SHA-256 of the link token is stored.
"""

import hashlib
import secrets
from collections.abc import Sequence
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from src.models import Coach, PasswordToken, PasswordTokenPurpose, User, UserRole
from src.schemas import CoachAccountResponse
from src.services.auth import hash_password

PASSWORD_LINK_TTL = timedelta(hours=72)


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode()).hexdigest()


def _now() -> datetime:
    return datetime.now(timezone.utc)


def account_response(user: User, link_expires_at: datetime | None = None) -> CoachAccountResponse:
    return CoachAccountResponse(
        user_id=user.id,
        username=user.username,
        is_active=user.is_active,
        password_set=bool(user.password_hash),
        link_expires_at=link_expires_at,
    )


async def active_link_expiry_by_user(db: AsyncSession, user_ids: Sequence[int]) -> dict[int, datetime]:
    if not user_ids:
        return {}
    result = await db.execute(
        select(PasswordToken.user_id, func.max(PasswordToken.expires_at))
        .where(
            PasswordToken.user_id.in_(user_ids),
            PasswordToken.used_at.is_(None),
            PasswordToken.expires_at > _now(),
        )
        .group_by(PasswordToken.user_id)
    )
    return {user_id: expires_at for user_id, expires_at in result.all()}


async def get_coach_account(db: AsyncSession, coach_id: int) -> User | None:
    result = await db.execute(select(User).where(User.coach_id == coach_id))
    return result.scalar_one_or_none()


async def _require_coach_account(db: AsyncSession, coach_id: int) -> User:
    user = await get_coach_account(db, coach_id)
    if user is None:
        raise HTTPException(status_code=404, detail="Coach has no account")
    return user


async def _issue_link(db: AsyncSession, user: User) -> tuple[str, datetime]:
    """Create a new link and revoke any previous unused ones. Does not commit."""
    now = _now()
    await db.execute(
        update(PasswordToken)
        .where(PasswordToken.user_id == user.id, PasswordToken.used_at.is_(None))
        .values(used_at=now)
    )
    raw_token = secrets.token_urlsafe(32)
    expires_at = now + PASSWORD_LINK_TTL
    purpose = PasswordTokenPurpose.RESET if user.password_hash else PasswordTokenPurpose.INVITE
    db.add(
        PasswordToken(
            user_id=user.id,
            token_hash=_hash_token(raw_token),
            purpose=purpose.value,
            expires_at=expires_at,
        )
    )
    await db.flush()
    return raw_token, expires_at


async def create_coach_account(db: AsyncSession, coach_id: int, username: str) -> tuple[User, str, datetime]:
    coach = await db.get(Coach, coach_id)
    if coach is None:
        raise HTTPException(status_code=404, detail="Coach not found")
    if await get_coach_account(db, coach_id) is not None:
        raise HTTPException(status_code=409, detail="Coach already has an account")
    taken = await db.scalar(select(func.count()).select_from(User).where(func.lower(User.username) == username))
    if taken:
        raise HTTPException(status_code=409, detail="Username is already taken")

    user = User(username=username, password_hash="", role=UserRole.COACH.value, coach_id=coach_id)
    db.add(user)
    await db.flush()
    raw_token, expires_at = await _issue_link(db, user)
    await db.commit()
    return user, raw_token, expires_at


async def create_password_link(db: AsyncSession, coach_id: int) -> tuple[User, str, datetime]:
    user = await _require_coach_account(db, coach_id)
    raw_token, expires_at = await _issue_link(db, user)
    await db.commit()
    return user, raw_token, expires_at


async def set_coach_account_active(db: AsyncSession, coach_id: int, is_active: bool) -> User:
    user = await _require_coach_account(db, coach_id)
    if user.is_active != is_active:
        user.is_active = is_active
        if not is_active:
            user.token_version += 1
            await db.execute(
                update(PasswordToken)
                .where(PasswordToken.user_id == user.id, PasswordToken.used_at.is_(None))
                .values(used_at=_now())
            )
    await db.commit()
    return user


async def inspect_password_token(
    db: AsyncSession, raw_token: str, *, for_update: bool = False
) -> tuple[User, PasswordToken] | None:
    query = (
        select(PasswordToken, User)
        .join(User, User.id == PasswordToken.user_id)
        .where(
            PasswordToken.token_hash == _hash_token(raw_token),
            PasswordToken.used_at.is_(None),
            PasswordToken.expires_at > _now(),
            User.is_active.is_(True),
        )
    )
    if for_update:
        # Serialize concurrent submissions of the same link.
        query = query.with_for_update()
    row = (await db.execute(query)).one_or_none()
    if row is None:
        return None
    token, user = row
    return user, token


async def consume_password_token(db: AsyncSession, raw_token: str, password: str) -> str | None:
    """Set the password from a valid link. Returns the username, or None for an invalid link."""
    found = await inspect_password_token(db, raw_token, for_update=True)
    if found is None:
        return None
    user, token = found
    token.used_at = _now()
    user.password_hash = hash_password(password)
    user.token_version += 1
    user.failed_login_count = 0
    user.locked_until = None
    await db.commit()
    return user.username
