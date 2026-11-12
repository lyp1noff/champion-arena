from datetime import date, timedelta

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.models import (
    Application,
    Athlete,
    AthleteCoachLink,
    Bracket,
    BracketParticipant,
    Category,
    Coach,
    Tournament,
    User,
)
from src.services.auth import create_token

ADMIN = {"Authorization": f"Bearer {create_token('boss', 'admin', 600)}"}
TODAY = date.today()


def auth(username: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_token(username, 'coach', 600)}"}


async def _coach(db: AsyncSession, last_name: str, username: str) -> Coach:
    coach = Coach(last_name=last_name, first_name="")
    db.add(coach)
    await db.flush()
    db.add(User(username=username, password_hash="", role="coach", coach_id=coach.id))
    await db.commit()
    return coach


@pytest_asyncio.fixture
async def setup(db_session: AsyncSession) -> dict[str, int]:
    coach = await _coach(db_session, "Кічерман", "kich")
    other = await _coach(db_session, "Іванов", "ivanov")
    open_tournament = Tournament(
        name="Open",
        location="Kyiv",
        status="upcoming",
        start_date=TODAY + timedelta(days=20),
        end_date=TODAY + timedelta(days=21),
        registration_start_date=TODAY - timedelta(days=1),
        registration_end_date=TODAY + timedelta(days=5),
    )
    closed_tournament = Tournament(
        name="Closed",
        location="Kyiv",
        status="upcoming",
        start_date=TODAY + timedelta(days=3),
        end_date=TODAY + timedelta(days=3),
        registration_start_date=TODAY - timedelta(days=10),
        registration_end_date=TODAY - timedelta(days=1),
    )
    kumite = Category(name="KUMITE 6", min_age=6, max_age=6, gender="male")
    kata = Category(name="KATA 6", min_age=6, max_age=6, gender="male")
    others_athlete = Athlete(last_name="Чужий", first_name="Петро", gender="male", birth_date=date(2019, 5, 1))
    db_session.add_all([open_tournament, closed_tournament, kumite, kata, others_athlete])
    await db_session.flush()
    db_session.add(AthleteCoachLink(athlete_id=others_athlete.id, coach_id=other.id))
    await db_session.commit()
    return {
        "coach": coach.id,
        "other": other.id,
        "open": open_tournament.id,
        "closed": closed_tournament.id,
        "kumite": kumite.id,
        "kata": kata.id,
        "others_athlete": others_athlete.id,
    }


ATHLETE = {"last_name": "Савицький", "first_name": "Гліб", "gender": "male", "birth_date": "2019-03-10"}


async def _create_athlete(client: AsyncClient, payload: dict | None = None) -> dict:
    response = await client.post("/coach/athletes", json=payload or ATHLETE, headers=auth("kich"))
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.asyncio
async def test_coach_routes_require_coach_role(anon_client: AsyncClient, setup: dict, db_session: AsyncSession) -> None:
    assert (await anon_client.get("/coach/athletes")).status_code == 401
    assert (await anon_client.get("/coach/athletes", headers=ADMIN)).status_code == 403
    assert (await anon_client.get("/coach/athletes", headers=auth("kich"))).status_code == 200

    user = await db_session.scalar(select(User).where(User.username == "kich"))
    assert user is not None
    user.is_active = False
    await db_session.commit()
    # Disabled accounts lose access immediately, not after the token expires.
    assert (await anon_client.get("/coach/athletes", headers=auth("kich"))).status_code == 403


@pytest.mark.asyncio
async def test_create_athlete_warns_about_similar_and_search_hides_birth_date(
    anon_client: AsyncClient, setup: dict
) -> None:
    created = await _create_athlete(anon_client)
    assert created["coaches_last_name"] == ["Кічерман"]

    # Same name with different apostrophe/case -> warning with candidates.
    similar = {**ATHLETE, "last_name": "савицький ", "birth_date": "2019-03-11"}
    conflict = await anon_client.post("/coach/athletes", json=similar, headers=auth("kich"))
    assert conflict.status_code == 409
    assert [c["id"] for c in conflict.json()["detail"]["candidates"]] == [created["id"]]

    forced = await anon_client.post("/coach/athletes", json={**similar, "force": True}, headers=auth("kich"))
    assert forced.status_code == 200

    mine = (await anon_client.get("/coach/athletes", headers=auth("kich"))).json()
    assert len(mine) == 2

    found = (await anon_client.get("/coach/athletes/search", params={"q": "Чужий"}, headers=auth("kich"))).json()
    assert found == [
        {
            "id": setup["others_athlete"],
            "last_name": "Чужий",
            "first_name": "Петро",
            "birth_year": 2019,
            "coaches_last_name": ["Іванов"],
            "is_mine": False,
        }
    ]

    invalid = await anon_client.post("/coach/athletes", json={**ATHLETE, "birth_date": None}, headers=auth("kich"))
    assert invalid.status_code == 422


@pytest.mark.asyncio
async def test_claim_lets_coach_apply_existing_athlete(anon_client: AsyncClient, setup: dict) -> None:
    payload = {"athlete_id": setup["others_athlete"], "category_id": setup["kumite"]}
    url = f"/coach/tournaments/{setup['open']}/applications"

    assert (await anon_client.post(url, json=payload, headers=auth("kich"))).status_code == 403

    claimed = await anon_client.post(f"/coach/athletes/{setup['others_athlete']}/claim", headers=auth("kich"))
    assert sorted(claimed.json()["coaches_last_name"]) == ["Іванов", "Кічерман"]
    assert (await anon_client.post(url, json=payload, headers=auth("kich"))).status_code == 200


@pytest.mark.asyncio
async def test_application_lifecycle(anon_client: AsyncClient, setup: dict, db_session: AsyncSession) -> None:
    athlete = await _create_athlete(anon_client)
    url = f"/coach/tournaments/{setup['open']}/applications"
    payload = {"athlete_id": athlete["id"], "category_id": setup["kumite"], "comment": "вага 25"}

    submitted = await anon_client.post(url, json=payload, headers=auth("kich"))
    assert submitted.status_code == 200
    app = submitted.json()
    assert app["status"] == "pending"
    assert [e["action"] for e in app["events"]] == ["submitted"]
    assert app["events"][0]["actor"] == "kich"

    assert (await anon_client.post(url, json=payload, headers=auth("kich"))).status_code == 409

    edited = await anon_client.put(
        f"/coach/applications/{app['id']}", json={"category_id": setup["kata"]}, headers=auth("kich")
    )
    assert edited.json()["category"]["id"] == setup["kata"]

    withdrawn = await anon_client.post(f"/coach/applications/{app['id']}/withdraw", headers=auth("kich"))
    assert withdrawn.json()["status"] == "withdrawn"

    # Applying the same athlete/category again reuses the withdrawn application.
    again = await anon_client.post(url, json={**payload, "category_id": setup["kata"]}, headers=auth("kich"))
    assert again.json()["id"] == app["id"]
    assert again.json()["status"] == "pending"

    # Another coach cannot touch it.
    other_edit = await anon_client.post(f"/coach/applications/{app['id']}/withdraw", headers=auth("ivanov"))
    assert other_edit.status_code == 403

    approved = await anon_client.post(f"/tournaments/{setup['open']}/applications/{app['id']}/approve", headers=ADMIN)
    assert approved.status_code == 200, approved.text

    listed = (await anon_client.get(url, headers=auth("kich"))).json()
    assert listed[0]["status"] == "approved"
    assert [e["action"] for e in listed[0]["events"]] == ["submitted", "edited", "withdrawn", "resubmitted", "approved"]
    assert listed[0]["events"][-1]["actor"] == "boss"

    # After approval only the admin may change it.
    locked_edit = await anon_client.put(
        f"/coach/applications/{app['id']}", json={"category_id": setup["kumite"]}, headers=auth("kich")
    )
    assert locked_edit.status_code == 409
    assert (
        await anon_client.post(f"/coach/applications/{app['id']}/withdraw", headers=auth("kich"))
    ).status_code == 409
    athlete_edit = await anon_client.put(f"/coach/athletes/{athlete['id']}", json=ATHLETE, headers=auth("kich"))
    assert athlete_edit.status_code == 409

    # Approving twice is rejected by the status policy.
    twice = await anon_client.post(f"/tournaments/{setup['open']}/applications/{app['id']}/approve", headers=ADMIN)
    assert twice.status_code == 409


@pytest.mark.asyncio
async def test_registration_window_is_enforced(anon_client: AsyncClient, setup: dict) -> None:
    athlete = await _create_athlete(anon_client)
    response = await anon_client.post(
        f"/coach/tournaments/{setup['closed']}/applications",
        json={"athlete_id": athlete["id"], "category_id": setup["kumite"]},
        headers=auth("kich"),
    )
    assert response.status_code == 409

    tournaments = {t["id"]: t for t in (await anon_client.get("/coach/tournaments", headers=auth("kich"))).json()}
    assert tournaments[setup["open"]]["registration_open"] is True
    assert tournaments[setup["closed"]]["registration_open"] is False


@pytest.mark.asyncio
async def test_admin_entered_application_is_visible_read_only(
    anon_client: AsyncClient, setup: dict, db_session: AsyncSession
) -> None:
    athlete = await _create_athlete(anon_client)
    admin_entry = await anon_client.post(
        f"/tournaments/{setup['open']}/applications",
        json={"tournament_id": setup["open"], "athlete_id": athlete["id"], "category_id": setup["kumite"]},
        headers=ADMIN,
    )
    assert admin_entry.status_code == 200

    listed = (await anon_client.get(f"/coach/tournaments/{setup['open']}/applications", headers=auth("kich"))).json()
    assert len(listed) == 1
    assert listed[0]["is_mine"] is False
    assert listed[0]["events"][0]["actor"] == "boss"
    assert (
        await anon_client.post(f"/coach/applications/{listed[0]['id']}/withdraw", headers=auth("kich"))
    ).status_code == 403


@pytest.mark.asyncio
async def test_approve_all_marks_athletes_already_in_bracket(
    anon_client: AsyncClient, setup: dict, db_session: AsyncSession
) -> None:
    athlete = await _create_athlete(anon_client)
    await anon_client.post(
        f"/coach/tournaments/{setup['open']}/applications",
        json={"athlete_id": athlete["id"], "category_id": setup["kumite"]},
        headers=auth("kich"),
    )
    bracket = Bracket(tournament_id=setup["open"], category_id=setup["kumite"])
    db_session.add(bracket)
    await db_session.flush()
    db_session.add(BracketParticipant(bracket_id=bracket.id, athlete_id=athlete["id"], seed=1))
    await db_session.commit()

    response = await anon_client.post(f"/tournaments/{setup['open']}/applications/approve-all", headers=ADMIN)
    assert response.status_code == 200, response.text

    status = await db_session.scalar(
        select(Application.status)
        .where(Application.athlete_id == athlete["id"])
        .execution_options(populate_existing=True)
    )
    assert status == "approved"


# --- Admin review (phase 3) ---


async def _submit(client: AsyncClient, setup: dict, athlete_id: int, category: str = "kumite") -> int:
    response = await client.post(
        f"/coach/tournaments/{setup['open']}/applications",
        json={"athlete_id": athlete_id, "category_id": setup[category]},
        headers=auth("kich"),
    )
    assert response.status_code == 200, response.text
    return int(response.json()["id"])


async def _review(client: AsyncClient, setup: dict, app_id: int, action: str, comment: str | None = None) -> int:
    response = await client.post(
        f"/tournaments/{setup['open']}/applications/{app_id}/review",
        json={"action": action, "comment": comment},
        headers=ADMIN,
    )
    return response.status_code


async def _admin_app(client: AsyncClient, setup: dict, app_id: int) -> dict:
    apps = (await client.get(f"/tournaments/{setup['open']}/applications", headers=ADMIN)).json()
    return next(app for app in apps if app["id"] == app_id)


async def _in_bracket(db: AsyncSession, setup: dict, athlete_id: int, category: str = "kumite") -> bool:
    found = await db.scalar(
        select(BracketParticipant.id)
        .join(Bracket, Bracket.id == BracketParticipant.bracket_id)
        .where(
            Bracket.tournament_id == setup["open"],
            Bracket.category_id == setup[category],
            BracketParticipant.athlete_id == athlete_id,
        )
    )
    return found is not None


@pytest.mark.asyncio
async def test_return_for_changes_round_trip(anon_client: AsyncClient, setup: dict) -> None:
    athlete = await _create_athlete(anon_client)
    app_id = await _submit(anon_client, setup, athlete["id"])

    assert await _review(anon_client, setup, app_id, "return") == 422  # the coach must be told what to fix
    assert await _review(anon_client, setup, app_id, "return", "не та категорія") == 200

    mine = (await anon_client.get(f"/coach/tournaments/{setup['open']}/applications", headers=auth("kich"))).json()
    assert mine[0]["status"] == "returned"
    assert mine[0]["review_comment"] == "не та категорія"

    fixed = await anon_client.put(
        f"/coach/applications/{app_id}", json={"category_id": setup["kata"]}, headers=auth("kich")
    )
    assert fixed.json()["status"] == "pending"

    approved = await anon_client.post(f"/tournaments/{setup['open']}/applications/{app_id}/approve", headers=ADMIN)
    assert approved.status_code == 200
    app = await _admin_app(anon_client, setup, app_id)
    assert app["review_comment"] is None
    assert app["coach_id"] == setup["coach"]
    assert [e["action"] for e in app["events"]] == ["submitted", "returned", "resubmitted", "approved"]


@pytest.mark.asyncio
async def test_unapprove_reject_reopen(anon_client: AsyncClient, setup: dict, db_session: AsyncSession) -> None:
    athlete = await _create_athlete(anon_client)
    app_id = await _submit(anon_client, setup, athlete["id"])

    assert await _review(anon_client, setup, app_id, "unapprove") == 409
    assert await _review(anon_client, setup, app_id, "reopen") == 409
    await anon_client.post(f"/tournaments/{setup['open']}/applications/{app_id}/approve", headers=ADMIN)
    assert await _in_bracket(db_session, setup, athlete["id"])
    assert await _review(anon_client, setup, app_id, "return", "x") == 409  # only from pending

    assert await _review(anon_client, setup, app_id, "unapprove") == 200
    assert not await _in_bracket(db_session, setup, athlete["id"])
    assert (await _admin_app(anon_client, setup, app_id))["status"] == "pending"

    await anon_client.post(f"/tournaments/{setup['open']}/applications/{app_id}/approve", headers=ADMIN)
    assert await _review(anon_client, setup, app_id, "reject", "не приїде") == 200
    assert not await _in_bracket(db_session, setup, athlete["id"])

    assert await _review(anon_client, setup, app_id, "reopen") == 200
    app = await _admin_app(anon_client, setup, app_id)
    assert app["status"] == "pending"
    assert app["review_comment"] is None
    assert [e["action"] for e in app["events"]] == [
        "submitted",
        "approved",
        "unapproved",
        "approved",
        "rejected",
        "reopened",
    ]


@pytest.mark.asyncio
async def test_started_bracket_cannot_be_unapproved(
    anon_client: AsyncClient, setup: dict, db_session: AsyncSession
) -> None:
    athlete = await _create_athlete(anon_client)
    app_id = await _submit(anon_client, setup, athlete["id"])
    await anon_client.post(f"/tournaments/{setup['open']}/applications/{app_id}/approve", headers=ADMIN)
    bracket = await db_session.scalar(select(Bracket).where(Bracket.category_id == setup["kumite"]))
    assert bracket is not None
    bracket.status = "started"
    await db_session.commit()

    assert await _review(anon_client, setup, app_id, "unapprove") == 409
    assert (await _admin_app(anon_client, setup, app_id))["status"] == "approved"


@pytest.mark.asyncio
async def test_removing_participant_rejects_only_that_category(
    anon_client: AsyncClient, setup: dict, db_session: AsyncSession
) -> None:
    athlete = await _create_athlete(anon_client)
    kumite_id = await _submit(anon_client, setup, athlete["id"], "kumite")
    kata_id = await _submit(anon_client, setup, athlete["id"], "kata")
    await anon_client.post(f"/tournaments/{setup['open']}/applications/approve-all", headers=ADMIN)

    participant_id = await db_session.scalar(
        select(BracketParticipant.id)
        .join(Bracket, Bracket.id == BracketParticipant.bracket_id)
        .where(Bracket.category_id == setup["kumite"], BracketParticipant.athlete_id == athlete["id"])
    )
    removed = await anon_client.delete(f"/tournaments/participants/{participant_id}", headers=ADMIN)
    assert removed.status_code == 200, removed.text

    kumite = await _admin_app(anon_client, setup, kumite_id)
    assert kumite["status"] == "rejected"
    assert kumite["events"][-1]["action"] == "removed"
    assert (await _admin_app(anon_client, setup, kata_id))["status"] == "approved"
    assert await _in_bracket(db_session, setup, athlete["id"], "kata")


@pytest.mark.asyncio
async def test_bootstrap_closes_coach_registration(anon_client: AsyncClient, setup: dict) -> None:
    athlete = await _create_athlete(anon_client)
    snapshot = await anon_client.get(f"/tournaments/{setup['open']}/bootstrap-snapshot", headers=ADMIN)
    assert snapshot.status_code == 200, snapshot.text
    assert snapshot.json()["tournament"]["bootstrapped_at"] is not None

    tournaments = {t["id"]: t for t in (await anon_client.get("/coach/tournaments", headers=auth("kich"))).json()}
    assert tournaments[setup["open"]]["registration_open"] is False
    blocked = await anon_client.post(
        f"/coach/tournaments/{setup['open']}/applications",
        json={"athlete_id": athlete["id"], "category_id": setup["kumite"]},
        headers=auth("kich"),
    )
    assert blocked.status_code == 409

    unlocked = await anon_client.delete(f"/tournaments/{setup['open']}/bootstrap-lock", headers=ADMIN)
    assert unlocked.status_code == 200
    assert unlocked.json()["bootstrapped_at"] is None
    await _submit(anon_client, setup, athlete["id"])
