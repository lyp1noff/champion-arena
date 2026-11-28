"""Technique counts (yuko / waza-ari / ippon) per athlete on matches.

NULL for bouts finished before they were recorded.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "tatami_0004"
down_revision: str | None = "tatami_0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

COLUMNS = (
    "yuko_athlete1",
    "wazaari_athlete1",
    "ippon_athlete1",
    "yuko_athlete2",
    "wazaari_athlete2",
    "ippon_athlete2",
)


def upgrade() -> None:
    for name in COLUMNS:
        op.add_column("matches", sa.Column(name, sa.Integer(), nullable=True))


def downgrade() -> None:
    for name in reversed(COLUMNS):
        op.drop_column("matches", name)
