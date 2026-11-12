"""tournament bootstrapped_at: closes coach registration once Tatami took the snapshot

Revision ID: d7e8f9a0b1c2
Revises: c6d7e8f9a0b1
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "d7e8f9a0b1c2"
down_revision: str | None = "c6d7e8f9a0b1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("tournaments", sa.Column("bootstrapped_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("tournaments", "bootstrapped_at")
