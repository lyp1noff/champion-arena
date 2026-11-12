from . import (
    athletes,
    auth,
    brackets,
    categories,
    coach,
    coaches,
    matches,
    sync,
    tournaments,
    upload,
    websocket,
)

routers = [
    coaches.router,
    coach.router,
    athletes.router,
    tournaments.router,
    categories.router,
    brackets.router,
    matches.router,
    sync.router,
    upload.router,
    auth.router,
    websocket.router,
]
