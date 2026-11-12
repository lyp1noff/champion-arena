import pytest
import pytest_asyncio
from httpx import AsyncClient, Response
from sqlalchemy.ext.asyncio import AsyncSession

from src.models import Coach
from src.services.auth import MAX_FAILED_LOGINS, create_token

ADMIN = {"Authorization": f"Bearer {create_token('admin', 'admin', 600)}"}
PASSWORD = "correct-horse-1"


@pytest_asyncio.fixture
async def coach_id(db_session: AsyncSession) -> int:
    coach = Coach(last_name="Кічерман", first_name="Іван")
    db_session.add(coach)
    await db_session.commit()
    return coach.id


async def _create_account(client: AsyncClient, coach_id: int, username: str = "kicherman") -> dict:
    response = await client.post(f"/coaches/{coach_id}/account", json={"username": username}, headers=ADMIN)
    assert response.status_code == 200, response.text
    return response.json()


async def _login(client: AsyncClient, username: str, password: str) -> Response:
    response = await client.post("/auth/login", json={"username": username, "password": password})
    # The cookie would take precedence over the admin bearer header in later calls.
    client.cookies.clear()
    return response


def _bearer(response: Response) -> dict[str, str]:
    token = response.cookies.get("token")
    assert token is not None
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_invite_flow_activates_coach_login(anon_client: AsyncClient, coach_id: int) -> None:
    created = await _create_account(anon_client, coach_id, username="  Kicherman ")
    assert created["account"]["username"] == "kicherman"
    assert created["account"]["password_set"] is False

    # No password yet: login impossible.
    assert (await _login(anon_client, "kicherman", "")).status_code in {401, 422}

    info = await anon_client.post("/auth/password-token", json={"token": created["token"]})
    assert info.status_code == 200
    assert info.json()["username"] == "kicherman"
    assert info.json()["purpose"] == "invite"

    set_response = await anon_client.post("/auth/set-password", json={"token": created["token"], "password": PASSWORD})
    assert set_response.status_code == 200

    # One-time link.
    reuse = await anon_client.post("/auth/set-password", json={"token": created["token"], "password": PASSWORD})
    assert reuse.status_code == 404

    login = await _login(anon_client, "Kicherman", PASSWORD)
    assert login.status_code == 200
    me = await anon_client.get("/auth/me", headers=_bearer(login))
    assert me.json() == {"username": "kicherman", "role": "coach", "coach_id": coach_id}

    # A coach is not an admin.
    assert (await anon_client.get("/coaches", headers=_bearer(login))).status_code == 403

    coaches = (await anon_client.get("/coaches", headers=ADMIN)).json()
    account = next(item for item in coaches if item["id"] == coach_id)["account"]
    assert account["password_set"] is True
    assert account["link_expires_at"] is None


@pytest.mark.asyncio
async def test_account_creation_validation(anon_client: AsyncClient, coach_id: int, db_session: AsyncSession) -> None:
    await _create_account(anon_client, coach_id, username="taken")
    other = Coach(last_name="Other", first_name="")
    db_session.add(other)
    await db_session.commit()

    second = await anon_client.post(f"/coaches/{coach_id}/account", json={"username": "x-user"}, headers=ADMIN)
    taken = await anon_client.post(f"/coaches/{other.id}/account", json={"username": "TAKEN"}, headers=ADMIN)
    invalid = await anon_client.post(f"/coaches/{other.id}/account", json={"username": "a b"}, headers=ADMIN)
    missing = await anon_client.post("/coaches/999999/account", json={"username": "ghost"}, headers=ADMIN)
    delete_blocked = await anon_client.delete(f"/coaches/{coach_id}", headers=ADMIN)

    assert second.status_code == 409
    assert taken.status_code == 409
    assert invalid.status_code == 422
    assert missing.status_code == 404
    assert delete_blocked.status_code == 409


@pytest.mark.asyncio
async def test_new_link_revokes_previous_and_reset_revokes_sessions(anon_client: AsyncClient, coach_id: int) -> None:
    created = await _create_account(anon_client, coach_id)
    await anon_client.post("/auth/set-password", json={"token": created["token"], "password": PASSWORD})
    login = await _login(anon_client, "kicherman", PASSWORD)
    old_refresh = login.cookies.get("refresh_token")

    first = (await anon_client.post(f"/coaches/{coach_id}/account/link", headers=ADMIN)).json()
    second = (await anon_client.post(f"/coaches/{coach_id}/account/link", headers=ADMIN)).json()
    assert second["account"]["link_expires_at"] is not None

    assert (await anon_client.post("/auth/password-token", json={"token": first["token"]})).status_code == 404
    info = await anon_client.post("/auth/password-token", json={"token": second["token"]})
    assert info.json()["purpose"] == "reset"

    new_password = "another-secret-2"
    reset = await anon_client.post("/auth/set-password", json={"token": second["token"], "password": new_password})
    assert reset.status_code == 200

    refresh = await anon_client.post("/auth/refresh", headers={"Cookie": f"refresh_token={old_refresh}"})
    assert refresh.status_code == 401
    assert (await _login(anon_client, "kicherman", PASSWORD)).status_code == 401
    assert (await _login(anon_client, "kicherman", new_password)).status_code == 200


@pytest.mark.asyncio
async def test_deactivated_account_cannot_login_or_refresh(anon_client: AsyncClient, coach_id: int) -> None:
    created = await _create_account(anon_client, coach_id)
    await anon_client.post("/auth/set-password", json={"token": created["token"], "password": PASSWORD})
    login = await _login(anon_client, "kicherman", PASSWORD)
    refresh_cookie = {"Cookie": f"refresh_token={login.cookies.get('refresh_token')}"}
    assert (await anon_client.post("/auth/refresh", headers=refresh_cookie)).status_code == 200
    anon_client.cookies.clear()

    link = (await anon_client.post(f"/coaches/{coach_id}/account/link", headers=ADMIN)).json()
    deactivate = await anon_client.patch(f"/coaches/{coach_id}/account", json={"is_active": False}, headers=ADMIN)
    assert deactivate.status_code == 200
    assert deactivate.json()["is_active"] is False

    assert (await _login(anon_client, "kicherman", PASSWORD)).status_code == 403
    assert (await anon_client.post("/auth/refresh", headers=refresh_cookie)).status_code == 401
    assert (await anon_client.post("/auth/password-token", json={"token": link["token"]})).status_code == 404

    await anon_client.patch(f"/coaches/{coach_id}/account", json={"is_active": True}, headers=ADMIN)
    assert (await _login(anon_client, "kicherman", PASSWORD)).status_code == 200


@pytest.mark.asyncio
async def test_repeated_failures_lock_login(anon_client: AsyncClient, coach_id: int) -> None:
    created = await _create_account(anon_client, coach_id)
    await anon_client.post("/auth/set-password", json={"token": created["token"], "password": PASSWORD})

    for _ in range(MAX_FAILED_LOGINS):
        assert (await _login(anon_client, "kicherman", "wrong-password")).status_code == 401

    assert (await _login(anon_client, "kicherman", PASSWORD)).status_code == 429


@pytest.mark.asyncio
async def test_set_password_rejects_short_password_and_unknown_token(anon_client: AsyncClient, coach_id: int) -> None:
    created = await _create_account(anon_client, coach_id)

    short = await anon_client.post("/auth/set-password", json={"token": created["token"], "password": "short"})
    unknown = await anon_client.post("/auth/set-password", json={"token": "x" * 43, "password": PASSWORD})

    assert short.status_code == 422
    assert unknown.status_code == 404
    # A rejected attempt must not burn the link.
    assert (await anon_client.post("/auth/password-token", json={"token": created["token"]})).status_code == 200
