from typing import Any, Literal
from urllib.parse import quote

from fastapi import APIRouter, Body, Depends, File, HTTPException, Query, Response, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from src.database import get_db
from src.dependencies.auth import require_admin
from src.routers.brackets import regenerate_matches_endpoint
from src.schemas import (
    ApplicationCreate,
    ApplicationResponse,
    ApplicationReview,
    BracketMatchesFull,
    BracketResponse,
    PaginatedTournamentResponse,
    TimetableEntryResponse,
    TimetableReplace,
    TournamentBootstrapSnapshot,
    TournamentCreate,
    TournamentResponse,
    TournamentUpdate,
)
from src.services.import_competitors import import_competitors_from_cbr
from src.services.tournaments import approve_all_applications as approve_all_applications_service
from src.services.tournaments import approve_application as approve_application_service
from src.services.tournaments import clear_bootstrap_lock as clear_bootstrap_lock_service
from src.services.tournaments import create_tournament as create_tournament_service
from src.services.tournaments import delete_tournament as delete_tournament_service
from src.services.tournaments import generate_brackets_export_file as generate_brackets_export_file_service
from src.services.tournaments import get_applications as get_applications_service
from src.services.tournaments import get_matches_for_tournament_full as get_matches_for_tournament_full_service
from src.services.tournaments import get_participant_count_per_coach as get_participant_count_per_coach_service
from src.services.tournaments import get_tournament as get_tournament_service
from src.services.tournaments import get_tournament_bootstrap_snapshot as get_tournament_bootstrap_snapshot_service
from src.services.tournaments import get_tournament_brackets as get_tournament_brackets_service
from src.services.tournaments import list_timetable_entries as list_timetable_entries_service
from src.services.tournaments import list_tournaments as list_tournaments_service
from src.services.tournaments import regenerate_tournament as regenerate_tournament_service
from src.services.tournaments import remove_competitor as remove_competitor_service
from src.services.tournaments import replace_timetable_entries as replace_timetable_entries_service
from src.services.tournaments import review_application as review_application_service
from src.services.tournaments import start_tournament as start_tournament_service
from src.services.tournaments import submit_application as submit_application_service
from src.services.tournaments import update_tournament as update_tournament_service
from src.services.tournaments import update_tournament_status as update_tournament_status_service

router = APIRouter(
    prefix="/tournaments",
    tags=["Tournaments"],
)


@router.get("", response_model=PaginatedTournamentResponse)
async def get_tournaments(
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=100),
    order_by: str = Query("id"),
    order: str = Query("asc"),
    search: str = Query(None),
    db: AsyncSession = Depends(get_db),
) -> PaginatedTournamentResponse:
    tournaments, total = await list_tournaments_service(db, page, limit, order_by, order, search)
    return PaginatedTournamentResponse(
        data=[TournamentResponse.model_validate(tournament) for tournament in tournaments],
        total=total,
        page=page,
        limit=limit,
    )


@router.get("/{id}", response_model=TournamentResponse)
async def get_tournament(id: int, db: AsyncSession = Depends(get_db)) -> TournamentResponse:
    tournament = await get_tournament_service(db, id)
    return TournamentResponse.model_validate(tournament)


@router.get(
    "/{tournament_id}/bootstrap-snapshot",
    response_model=TournamentBootstrapSnapshot,
    dependencies=[Depends(require_admin)],
)
async def get_tournament_bootstrap_snapshot(
    tournament_id: int,
    db: AsyncSession = Depends(get_db),
) -> TournamentBootstrapSnapshot:
    return await get_tournament_bootstrap_snapshot_service(db, tournament_id)


@router.post("", response_model=TournamentResponse, dependencies=[Depends(require_admin)])
async def create_tournament(tournament: TournamentCreate, db: AsyncSession = Depends(get_db)) -> TournamentResponse:
    new_tournament = await create_tournament_service(db, tournament)
    return TournamentResponse.model_validate(new_tournament)


@router.put("/{id}", response_model=TournamentResponse, dependencies=[Depends(require_admin)])
async def update_tournament(
    id: int, tournament_update: TournamentUpdate, db: AsyncSession = Depends(get_db)
) -> TournamentResponse:
    tournament = await update_tournament_service(db, id, tournament_update)
    return TournamentResponse.model_validate(tournament)


@router.delete("/{id}", dependencies=[Depends(require_admin)], status_code=204)
async def delete_tournament(id: int, db: AsyncSession = Depends(get_db)) -> None:
    await delete_tournament_service(db, id)


@router.get("/{tournament_id}/brackets", response_model=list[BracketResponse])
async def get_all_brackets(
    tournament_id: int,
    sorted: bool = Query(True, description="Sort brackets by category and id"),
    db: AsyncSession = Depends(get_db),
) -> list[BracketResponse]:
    brackets = await get_tournament_brackets_service(db, tournament_id, sorted)
    return [BracketResponse.model_validate(bracket) for bracket in brackets]


# CLI ONLY
@router.get("/{tournament_id}/coaches/participants")
async def get_participant_count_per_coach(
    tournament_id: int, db: AsyncSession = Depends(get_db)
) -> list[dict[str, int | str]]:
    return await get_participant_count_per_coach_service(db, tournament_id)


@router.get(
    "/{tournament_id}/matches_full",
    response_model=list[BracketMatchesFull],
    dependencies=[Depends(require_admin)],
)
async def get_matches_for_tournament_full(
    tournament_id: int, db: AsyncSession = Depends(get_db)
) -> list[BracketMatchesFull]:
    brackets = await get_matches_for_tournament_full_service(db, tournament_id)
    return [BracketMatchesFull.model_validate(bracket) for bracket in brackets]


@router.post("/{tournament_id}/regenerate", dependencies=[Depends(require_admin)])
async def regenerate_tournament(tournament_id: int, db: AsyncSession = Depends(get_db)) -> dict[str, str]:
    await regenerate_tournament_service(db, tournament_id)
    return {"status": "ok"}


@router.get(
    "/{tournament_id}/export_file",
    dependencies=[Depends(require_admin)],
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}}}},
)
async def generate_brackets_export_file(
    tournament_id: int,
    mode: Literal["filled", "manual"] = Query("filled"),
    db: AsyncSession = Depends(get_db),
) -> Response:
    pdf, filename = await generate_brackets_export_file_service(db, tournament_id, mode)
    # The PDF is streamed straight to the admin: nothing is stored or publicly reachable.
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{_ascii_filename(filename)}"; '
            f"filename*=UTF-8''{quote(filename)}",
            "Cache-Control": "no-store",
        },
    )


def _ascii_filename(filename: str) -> str:
    ascii_name = filename.encode("ascii", "ignore").decode().strip("_ ") or "tournament.pdf"
    return ascii_name if ascii_name.endswith(".pdf") else f"{ascii_name}.pdf"


@router.post("/{tournament_id}/import", dependencies=[Depends(require_admin)])
async def import_competitors(
    tournament_id: int,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    try:
        content = await file.read()
        return await import_competitors_from_cbr(db, tournament_id, content)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"An error occurred while importing competitors: {str(e)}")


@router.get("/{tournament_id}/timetable", response_model=list[TimetableEntryResponse])
async def get_timetable(
    tournament_id: int,
    db: AsyncSession = Depends(get_db),
) -> list[TimetableEntryResponse]:
    entries = await list_timetable_entries_service(db, tournament_id)
    return [TimetableEntryResponse.model_validate(entry) for entry in entries]


@router.put(
    "/{tournament_id}/timetable/replace",
    dependencies=[Depends(require_admin)],
    response_model=list[TimetableEntryResponse],
)
async def replace_timetable(
    tournament_id: int,
    payload: TimetableReplace,
    db: AsyncSession = Depends(get_db),
) -> list[TimetableEntryResponse]:
    entries = await replace_timetable_entries_service(db, tournament_id, payload)
    return [TimetableEntryResponse.model_validate(entry) for entry in entries]


@router.get("/{id}/status")
async def get_tournament_status(id: int, db: AsyncSession = Depends(get_db)) -> dict[str, str]:
    tournament = await get_tournament_service(db, id)
    return {"status": tournament.status}


@router.patch("/{id}/status", dependencies=[Depends(require_admin)])
async def update_tournament_status(
    id: int,
    status: str = Body(..., embed=True),
    db: AsyncSession = Depends(get_db),
) -> TournamentResponse:
    tournament = await update_tournament_status_service(db, id, status)
    return TournamentResponse.model_validate(tournament)


@router.post("/{id}/start", dependencies=[Depends(require_admin)])
async def start_tournament(id: int, db: AsyncSession = Depends(get_db)) -> dict[str, str]:
    await start_tournament_service(db, id)
    return {"status": "ok"}


@router.get(
    "/{tournament_id}/applications",
    response_model=list[ApplicationResponse],
    dependencies=[Depends(require_admin)],
)
async def get_applications(
    tournament_id: int,
    db: AsyncSession = Depends(get_db),
) -> list[ApplicationResponse]:
    applications = await get_applications_service(db, tournament_id)
    return [ApplicationResponse.model_validate(app) for app in applications]


@router.post("/{tournament_id}/applications")
async def submit_application(
    tournament_id: int,
    data: ApplicationCreate,
    admin: dict[str, Any] = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    await submit_application_service(db, tournament_id, data, actor=str(admin.get("sub")))
    return {"status": "ok"}


@router.post("/{tournament_id}/applications/{application_id}/approve")
async def add_participant_from_application(
    tournament_id: int,
    application_id: int,
    admin: dict[str, Any] = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    bracket_id = await approve_application_service(db, tournament_id, application_id, actor=str(admin.get("sub")))
    if bracket_id:
        await regenerate_matches_endpoint(bracket_id, db)
    return {"status": "ok"}


@router.post("/{tournament_id}/applications/{application_id}/review")
async def review_application(
    tournament_id: int,
    application_id: int,
    data: ApplicationReview,
    admin: dict[str, Any] = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    bracket_id = await review_application_service(
        db, tournament_id, application_id, data.action, data.comment or None, actor=str(admin.get("sub"))
    )
    if bracket_id:
        await regenerate_matches_endpoint(bracket_id, db)
    return {"status": "ok"}


@router.delete(
    "/{tournament_id}/bootstrap-lock", response_model=TournamentResponse, dependencies=[Depends(require_admin)]
)
async def clear_bootstrap_lock(tournament_id: int, db: AsyncSession = Depends(get_db)) -> TournamentResponse:
    """Reopen coach registration after an accidental Tatami bootstrap."""
    return TournamentResponse.model_validate(await clear_bootstrap_lock_service(db, tournament_id))


@router.post("/{tournament_id}/applications/approve-all")
async def approve_all_applications(
    tournament_id: int,
    admin: dict[str, Any] = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, int | str]:
    approved_count, skipped_count, updated_bracket_ids = await approve_all_applications_service(
        db, tournament_id, actor=str(admin.get("sub"))
    )
    if approved_count == 0 and skipped_count == 0:
        return {"status": "no applications to approve"}
    for bracket_id in updated_bracket_ids:
        await regenerate_matches_endpoint(bracket_id, db)
    # skipped: applications left pending because their bracket has already started.
    return {"status": "ok", "approved": approved_count, "skipped": skipped_count}


@router.delete("/participants/{participant_id}")
async def remove_competitor(
    participant_id: int,
    admin: dict[str, Any] = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    bracket_id = await remove_competitor_service(db, participant_id, actor=str(admin.get("sub")))
    if bracket_id:
        await regenerate_matches_endpoint(bracket_id, db)
    return {"status": "ok"}
