"""application workflow: returned/withdrawn statuses, owner coach, events

Revision ID: c6d7e8f9a0b1
Revises: b4c5d6e7f8a9
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c6d7e8f9a0b1"
down_revision: str | None = "b4c5d6e7f8a9"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint("ck_applications_status", "applications", type_="check")
    op.create_check_constraint(
        "ck_applications_status",
        "applications",
        "status IN ('pending', 'approved', 'returned', 'rejected', 'withdrawn')",
    )
    op.add_column("applications", sa.Column("coach_id", sa.Integer(), nullable=True))
    op.add_column("applications", sa.Column("review_comment", sa.String(length=500), nullable=True))
    op.create_foreign_key(
        "fk_applications_coach_id", "applications", "coaches", ["coach_id"], ["id"], ondelete="SET NULL"
    )
    op.create_index("ix_applications_coach_id", "applications", ["coach_id"])

    op.create_table(
        "application_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "application_id",
            sa.Integer(),
            sa.ForeignKey("applications.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("actor", sa.String(length=50), nullable=False),
        sa.Column("action", sa.String(length=30), nullable=False),
        sa.Column("from_status", sa.String(length=20), nullable=True),
        sa.Column("to_status", sa.String(length=20), nullable=False),
        sa.Column("comment", sa.String(length=500), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_application_events_application_id", "application_events", ["application_id"])


def downgrade() -> None:
    op.drop_index("ix_application_events_application_id", table_name="application_events")
    op.drop_table("application_events")
    op.drop_index("ix_applications_coach_id", table_name="applications")
    op.drop_constraint("fk_applications_coach_id", "applications", type_="foreignkey")
    op.drop_column("applications", "review_comment")
    op.drop_column("applications", "coach_id")
    op.execute("UPDATE applications SET status = 'pending' WHERE status IN ('returned', 'withdrawn')")
    op.drop_constraint("ck_applications_status", "applications", type_="check")
    op.create_check_constraint(
        "ck_applications_status",
        "applications",
        "status IN ('pending', 'approved', 'rejected')",
    )
