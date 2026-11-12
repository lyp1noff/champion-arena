import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException
from jose import jwt
from passlib.context import CryptContext
from sqlalchemy import delete, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

from src.config import DEV_MODE, JWT_SECRET
from src.database import get_async_session
from src.logger import logger
from src.models import User

pwd_context = CryptContext(schemes=["argon2"], deprecated="auto")


def hash_password(password: str) -> str:
    return str(pwd_context.hash(password))


def verify_password(plain: str, hashed: str) -> bool:
    if not hashed:
        # Account without a password yet (pending invite).
        return False
    try:
        return bool(pwd_context.verify(plain, hashed))
    except ValueError:
        return False


def create_token(username: str, role: str, expires_in: int) -> Any:
    expire = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
    return jwt.encode(
        {"sub": username, "role": role, "type": "access", "exp": expire},
        JWT_SECRET,
        algorithm="HS256",
    )


def create_refresh_token(username: str, expires_in: int, version: int = 0) -> Any:
    expire = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
    return jwt.encode(
        {"sub": username, "type": "refresh", "ver": version, "exp": expire},
        JWT_SECRET,
        algorithm="HS256",
    )


MAX_FAILED_LOGINS = 10
LOGIN_LOCKOUT = timedelta(minutes=15)


async def authenticate_user(db: AsyncSession, username: str, password: str) -> User | None:
    """Return the user for valid credentials, None otherwise.

    Raises 429 while the account is locked after repeated failures and 403 for a
    deactivated account (only revealed after a correct password).
    """
    result = await db.execute(
        select(User).where(func.lower(User.username) == username.strip().lower()).order_by(User.id).limit(1)
    )
    user = result.scalar_one_or_none()
    if user is None:
        return None

    now = datetime.now(timezone.utc)
    if user.locked_until is not None and user.locked_until > now:
        raise HTTPException(status_code=429, detail="Too many failed login attempts, try again later")

    if not verify_password(password, user.password_hash):
        user.failed_login_count += 1
        if user.failed_login_count >= MAX_FAILED_LOGINS:
            user.failed_login_count = 0
            user.locked_until = now + LOGIN_LOCKOUT
            logger.warning("Login locked for user %s after repeated failures", user.username)
        await db.commit()
        return None

    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is disabled")

    if user.failed_login_count or user.locked_until:
        user.failed_login_count = 0
        user.locked_until = None
        await db.commit()
    return user


async def get_user_by_username(db: AsyncSession, username: str) -> User | None:
    result = await db.execute(select(User).where(User.username == username))
    return result.scalar_one_or_none()


async def create_default_user(db: AsyncSession) -> None:
    if not DEV_MODE:
        await db.execute(delete(User).where(User.username.in_(["qwe", "test", "demo"])))
        await db.commit()

    result = await db.execute(select(func.count()).select_from(User))
    count = result.scalar_one()

    if count == 0:
        raw_password = secrets.token_urlsafe(12)
        hashed = hash_password(raw_password)

        user = User(username="champ", password_hash=hashed, role="admin")
        db.add(user)
        await db.commit()

        logger.info("Default admin created")
        logger.info("    Username: champ")
        logger.info(f"    Password: {raw_password}")


async def set_password(username: str, password: str) -> bool:
    async with get_async_session() as session:
        result = await session.execute(select(User).where(User.username == username))
        user = result.scalar_one_or_none()

        if not user:
            return False

        user.password_hash = hash_password(password)
        await session.commit()
        return True


async def create_admin(username: str, password: str) -> bool:
    async with get_async_session() as session:
        result = await session.execute(select(User).where(User.username == username))
        user = result.scalar_one_or_none()

        if user:
            return False

        new_user = User(
            username=username,
            password_hash=hash_password(password),
            role="admin",
        )
        session.add(new_user)
        await session.commit()
        return True
