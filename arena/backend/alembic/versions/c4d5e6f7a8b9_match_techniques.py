"""match technique counts (yuko / waza-ari / ippon per athlete), round robin standings

Revision ID: c4d5e6f7a8b9
Revises: d7e8f9a0b1c2
Create Date: 2026-11-27 18:00:00

"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "c4d5e6f7a8b9"
down_revision: Union[str, None] = "d7e8f9a0b1c2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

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
    op.add_column("brackets", sa.Column("standings", sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column("brackets", "standings")
    for name in reversed(COLUMNS):
        op.drop_column("matches", name)
