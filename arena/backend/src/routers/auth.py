from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from jose import JWTError, jwt
from sqlalchemy.ext.asyncio import AsyncSession

from src.config import DEV_MODE, JWT_SECRET
from src.database import get_db
from src.dependencies.auth import REFRESH_TOKEN_TYPE, get_current_user
from src.schemas import LoginRequest, MeResponse, PasswordTokenInfo, SetPasswordRequest, TokenRequest, TokenResponse
from src.services.accounts import consume_password_token, inspect_password_token
from src.services.auth import authenticate_user, create_refresh_token, create_token, get_user_by_username

ACCESS_TOKEN_EXPIRE_SECONDS = 60 * 30  # 30 minutes
REFRESH_TOKEN_EXPIRE_SECONDS = 60 * 60 * 24 * 7  # 7 days

router = APIRouter(prefix="/auth", tags=["Auth"])


@router.post("/token", response_model=TokenResponse)
async def get_bearer_token(
    data: LoginRequest,
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
    user = await authenticate_user(db, data.username, data.password)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid credentials")

    token = create_token(user.username, user.role, ACCESS_TOKEN_EXPIRE_SECONDS)
    return TokenResponse(access_token=token)


@router.post("/login")
async def login(
    data: LoginRequest,
    db: AsyncSession = Depends(get_db),
) -> Response:
    user = await authenticate_user(db, data.username, data.password)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid credentials")

    access_token = create_token(user.username, user.role, ACCESS_TOKEN_EXPIRE_SECONDS)
    refresh_token = create_refresh_token(user.username, REFRESH_TOKEN_EXPIRE_SECONDS, user.token_version)
    response = JSONResponse(
        content={
            "message": "Login successful",
            # "access_token": access_token,
            # "refresh_token": refresh_token,
        }
    )
    response.set_cookie(
        key="token",
        value=access_token,
        httponly=True,
        secure=not DEV_MODE,
        samesite="lax",
        max_age=ACCESS_TOKEN_EXPIRE_SECONDS,
        path="/",
    )
    response.set_cookie(
        key="refresh_token",
        value=refresh_token,
        httponly=True,
        secure=not DEV_MODE,
        samesite="lax",
        max_age=REFRESH_TOKEN_EXPIRE_SECONDS,
        path="/",
    )
    return response


@router.post("/refresh", response_model=TokenResponse)
async def refresh_token(request: Request, db: AsyncSession = Depends(get_db)) -> Response:
    refresh_token = request.cookies.get("refresh_token")
    if not refresh_token:
        raise HTTPException(status_code=401, detail="No refresh token provided")
    try:
        payload = jwt.decode(refresh_token, JWT_SECRET, algorithms=["HS256"])
        username = payload.get("sub")
        if not username or payload.get("type") != REFRESH_TOKEN_TYPE:
            raise HTTPException(status_code=401, detail="Invalid refresh token")
        # The role must come from the database, never from the token or a default:
        # otherwise any account would become admin on refresh.
        user = await get_user_by_username(db, username)
        # token_version is bumped on password change and deactivation, which
        # revokes every refresh token issued before.
        if user is None or not user.is_active or payload.get("ver") != user.token_version:
            raise HTTPException(status_code=401, detail="Invalid refresh token")
        access_token = create_token(user.username, user.role, ACCESS_TOKEN_EXPIRE_SECONDS)

        response = JSONResponse(
            # content={"access_token": access_token, "refresh_token": refresh_token}
            content={"message": "Token refreshed"}
        )
        response.set_cookie(
            key="token",
            value=access_token,
            httponly=True,
            secure=not DEV_MODE,
            samesite="lax",
            max_age=ACCESS_TOKEN_EXPIRE_SECONDS,
            path="/",
        )
        return response
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid refresh token")


@router.post("/logout")
def logout(response: Response) -> dict[str, str]:
    response.delete_cookie("token", path="/")
    response.delete_cookie("refresh_token", path="/")
    return {"message": "Logged out"}


@router.get("/me", response_model=MeResponse)
async def me(
    current_user: dict[str, Any] = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MeResponse:
    if current_user.get("sub") == "service":
        return MeResponse(username="service", role="admin", coach_id=None)
    user = await get_user_by_username(db, str(current_user.get("sub")))
    if user is None:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return MeResponse(username=user.username, role=user.role, coach_id=user.coach_id)


@router.post("/password-token", response_model=PasswordTokenInfo)
async def password_token_info(data: TokenRequest, db: AsyncSession = Depends(get_db)) -> PasswordTokenInfo:
    """Describe an invite/reset link so the page can show whose password is being set."""
    found = await inspect_password_token(db, data.token)
    if found is None:
        raise HTTPException(status_code=404, detail="Link is invalid or expired")
    user, token = found
    return PasswordTokenInfo(username=user.username, purpose=token.purpose, expires_at=token.expires_at)


@router.post("/set-password")
async def set_password(data: SetPasswordRequest, db: AsyncSession = Depends(get_db)) -> dict[str, str]:
    username = await consume_password_token(db, data.token, data.password)
    if username is None:
        raise HTTPException(status_code=404, detail="Link is invalid or expired")
    return {"status": "ok", "username": username}
