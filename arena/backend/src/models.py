import enum
import uuid
from datetime import date, datetime, time
from typing import Any, Optional

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    String,
    Time,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import (
    Mapped,
    declared_attr,
    mapped_column,
    relationship,
)

from champion_domain import ApplicationStatus, BracketStatus, MatchStatus, TournamentStatus

from .database import Base


class Gender(enum.Enum):
    MALE = "male"
    FEMALE = "female"


class UserRole(enum.Enum):
    ADMIN = "admin"
    USER = "user"  # legacy, unused
    COACH = "coach"


class PasswordTokenPurpose(enum.Enum):
    INVITE = "invite"
    RESET = "reset"


class BracketType(enum.Enum):
    SINGLE_ELIMINATION = "single_elimination"
    ROUND_ROBIN = "round_robin"


class MatchStage(enum.Enum):
    MAIN = "main"
    REPECHAGE = "repechage"


class TimestampMixin:
    @declared_attr
    def created_at(cls) -> Mapped[datetime]:
        return mapped_column(DateTime(timezone=True), default=func.now())

    @declared_attr
    def updated_at(cls) -> Mapped[datetime]:
        return mapped_column(DateTime(timezone=True), default=func.now(), onupdate=func.now())


class User(Base, TimestampMixin):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    username: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20), default=UserRole.ADMIN.value)
    # Empty password_hash means "no password yet": the account can only be
    # activated through an invite link.
    coach_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("coaches.id", ondelete="RESTRICT"), unique=True, nullable=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    # Bumped to invalidate all refresh tokens (password change, deactivation).
    token_version: Mapped[int] = mapped_column(default=0, server_default="0")
    failed_login_count: Mapped[int] = mapped_column(default=0, server_default="0")
    locked_until: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    coach: Mapped[Optional["Coach"]] = relationship()


class PasswordToken(Base):
    """One-time invite / password reset link. Only the SHA-256 of the token is stored."""

    __tablename__ = "password_tokens"
    __table_args__ = (CheckConstraint("purpose IN ('invite', 'reset')", name="ck_password_tokens_purpose"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    purpose: Mapped[str] = mapped_column(String(20))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=func.now())

    user: Mapped["User"] = relationship()


class Athlete(Base, TimestampMixin):
    __tablename__ = "athletes"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    last_name: Mapped[str] = mapped_column(String(100))
    first_name: Mapped[str] = mapped_column(String(100))
    gender: Mapped[str] = mapped_column(String(10))
    birth_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)

    coach_links: Mapped[list["AthleteCoachLink"]] = relationship(back_populates="athlete", cascade="all, delete-orphan")
    coaches: Mapped[list["Coach"]] = relationship(
        secondary="athlete_coach_links", back_populates="athletes", viewonly=True
    )
    brackets: Mapped[list["BracketParticipant"]] = relationship(back_populates="athlete", cascade="all, delete-orphan")


class Coach(Base, TimestampMixin):
    __tablename__ = "coaches"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    last_name: Mapped[str] = mapped_column(String(100), index=True)
    first_name: Mapped[str] = mapped_column(String(100), index=True)

    athlete_links: Mapped[list["AthleteCoachLink"]] = relationship(back_populates="coach", cascade="all, delete-orphan")
    athletes: Mapped[list["Athlete"]] = relationship(
        secondary="athlete_coach_links", back_populates="coaches", viewonly=True
    )


class AthleteCoachLink(Base, TimestampMixin):
    __tablename__ = "athlete_coach_links"
    __table_args__ = (UniqueConstraint("athlete_id", "coach_id", name="uix_athlete_coach"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    athlete_id: Mapped[int] = mapped_column(ForeignKey("athletes.id", ondelete="CASCADE"), index=True)
    coach_id: Mapped[int] = mapped_column(ForeignKey("coaches.id", ondelete="CASCADE"), index=True)

    athlete: Mapped["Athlete"] = relationship(back_populates="coach_links")
    coach: Mapped["Coach"] = relationship(back_populates="athlete_links")


class Category(Base, TimestampMixin):
    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(100), index=True)
    min_age: Mapped[int] = mapped_column()
    max_age: Mapped[int] = mapped_column()
    gender: Mapped[str] = mapped_column(String(10))

    brackets: Mapped[list["Bracket"]] = relationship(back_populates="category")


class Tournament(Base, TimestampMixin):
    __tablename__ = "tournaments"
    __table_args__ = (
        CheckConstraint("end_date >= start_date", name="check_tournament_dates"),
        CheckConstraint("status IN ('draft', 'upcoming', 'started', 'finished')", name="ck_tournaments_status"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(255), index=True)
    location: Mapped[str] = mapped_column(String(255))
    status: Mapped[str] = mapped_column(String(20), default=TournamentStatus.DRAFT.value)
    start_date: Mapped[date] = mapped_column()
    end_date: Mapped[date] = mapped_column()
    registration_start_date: Mapped[Optional[date]] = mapped_column(nullable=True)
    registration_end_date: Mapped[Optional[date]] = mapped_column(nullable=True)
    image_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    # Set when Tatami takes the bootstrap snapshot: coach registration closes so
    # Arena and the offline node do not drift apart. Cleared by the admin to reopen.
    bootstrapped_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    brackets: Mapped[list["Bracket"]] = relationship(back_populates="tournament", cascade="all, delete-orphan")
    timetable_entries: Mapped[list["TimetableEntry"]] = relationship(
        back_populates="tournament", cascade="all, delete-orphan"
    )


class Application(Base, TimestampMixin):
    __tablename__ = "applications"
    __table_args__ = (
        UniqueConstraint("athlete_id", "category_id", "tournament_id", name="uix_application_unique"),
        CheckConstraint(
            "status IN ('pending', 'approved', 'returned', 'rejected', 'withdrawn')", name="ck_applications_status"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    tournament_id: Mapped[int] = mapped_column(ForeignKey("tournaments.id", ondelete="CASCADE"), index=True)
    athlete_id: Mapped[int] = mapped_column(ForeignKey("athletes.id", ondelete="CASCADE"), index=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id", ondelete="CASCADE"), index=True)
    status: Mapped[str] = mapped_column(String(20), default=ApplicationStatus.PENDING.value)
    comment: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    # Coach who owns the application; NULL for applications entered by the admin.
    coach_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("coaches.id", ondelete="SET NULL"), index=True, nullable=True
    )
    # Admin's reason for returning/rejecting; shown to the coach.
    review_comment: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)

    athlete: Mapped["Athlete"] = relationship()
    category: Mapped["Category"] = relationship()
    coach: Mapped[Optional["Coach"]] = relationship()
    events: Mapped[list["ApplicationEvent"]] = relationship(
        back_populates="application", cascade="all, delete-orphan", order_by="ApplicationEvent.id"
    )


class ApplicationEvent(Base):
    """Audit trail of application status changes ("I did submit it" disputes)."""

    __tablename__ = "application_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), index=True)
    actor: Mapped[str] = mapped_column(String(50))
    action: Mapped[str] = mapped_column(String(30))
    from_status: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    to_status: Mapped[str] = mapped_column(String(20))
    comment: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=func.now())

    application: Mapped["Application"] = relationship(back_populates="events")


class Bracket(Base, TimestampMixin):
    __tablename__ = "brackets"
    __table_args__ = (
        UniqueConstraint("tournament_id", "category_id", "group_id", name="uix_tournament_category_group"),
        CheckConstraint("status IN ('pending', 'started', 'finished')", name="ck_brackets_status"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    tournament_id: Mapped[int] = mapped_column(ForeignKey("tournaments.id", ondelete="CASCADE"), index=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id", ondelete="RESTRICT"), index=True)
    group_id: Mapped[int] = mapped_column(default=1)
    type: Mapped[str] = mapped_column(String(50), default=BracketType.SINGLE_ELIMINATION.value)
    status: Mapped[str] = mapped_column(String(20), default=BracketStatus.PENDING.value)
    version: Mapped[int] = mapped_column(default=1)
    place_1_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("athletes.id", ondelete="SET NULL"), nullable=True, index=True
    )
    place_2_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("athletes.id", ondelete="SET NULL"), nullable=True, index=True
    )
    place_3_a_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("athletes.id", ondelete="SET NULL"), nullable=True, index=True
    )
    place_3_b_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("athletes.id", ondelete="SET NULL"), nullable=True, index=True
    )
    # Round robin group table, recomputed with the places (see services/placements.py).
    standings: Mapped[Optional[list[dict[str, Any]]]] = mapped_column(JSON, nullable=True)

    def get_display_name(self) -> str:
        """Generate display name combining category name and group number"""
        category_name = self.category.name if self.category else "Unknown Category"
        # Check if group_id is set and not equal to 1
        group_id = getattr(self, "group_id", None)
        if group_id is not None and group_id != 1:
            return f"{category_name} (Group {group_id})"
        return category_name

    @property
    def display_name(self) -> str:
        return self.get_display_name()

    tournament: Mapped["Tournament"] = relationship(back_populates="brackets")
    category: Mapped["Category"] = relationship(back_populates="brackets")
    place_1_athlete: Mapped[Optional["Athlete"]] = relationship(foreign_keys=[place_1_id])
    place_2_athlete: Mapped[Optional["Athlete"]] = relationship(foreign_keys=[place_2_id])
    place_3_a_athlete: Mapped[Optional["Athlete"]] = relationship(foreign_keys=[place_3_a_id])
    place_3_b_athlete: Mapped[Optional["Athlete"]] = relationship(foreign_keys=[place_3_b_id])
    matches: Mapped[list["BracketMatch"]] = relationship(back_populates="bracket", cascade="all, delete-orphan")
    participants: Mapped[list["BracketParticipant"]] = relationship(
        back_populates="bracket", cascade="all, delete-orphan"
    )
    timetable_entry: Mapped[Optional["TimetableEntry"]] = relationship(
        back_populates="bracket", uselist=False, cascade="all, delete-orphan"
    )


class BracketParticipant(Base):
    __tablename__ = "bracket_participants"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    bracket_id: Mapped[int] = mapped_column(ForeignKey("brackets.id", ondelete="CASCADE"), index=True)
    athlete_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("athletes.id", ondelete="SET NULL"), nullable=True, index=True
    )
    seed: Mapped[int] = mapped_column()

    bracket: Mapped["Bracket"] = relationship(back_populates="participants")
    athlete: Mapped[Optional["Athlete"]] = relationship(back_populates="brackets")


class BracketMatch(Base):
    __tablename__ = "bracket_matches"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    bracket_id: Mapped[int] = mapped_column(ForeignKey("brackets.id", ondelete="CASCADE"), index=True)
    round_number: Mapped[int] = mapped_column()
    position: Mapped[int] = mapped_column()
    match_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("matches.id", ondelete="CASCADE"), index=True)
    next_slot: Mapped[Optional[int]] = mapped_column(nullable=True)

    bracket: Mapped["Bracket"] = relationship(back_populates="matches")
    match: Mapped["Match"] = relationship(back_populates="bracket_match", cascade="all, delete", single_parent=True)


class Match(Base, TimestampMixin):
    __tablename__ = "matches"
    __table_args__ = (CheckConstraint("status IN ('not_started', 'started', 'finished')", name="ck_matches_status"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    athlete1_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("athletes.id", ondelete="SET NULL"), nullable=True, index=True
    )
    athlete2_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("athletes.id", ondelete="SET NULL"), nullable=True, index=True
    )
    winner_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("athletes.id", ondelete="SET NULL"), nullable=True, index=True
    )
    score_athlete1: Mapped[Optional[int]] = mapped_column(nullable=True)
    score_athlete2: Mapped[Optional[int]] = mapped_column(nullable=True)
    # Technique counts behind the score. NULL for bouts finished before they were recorded.
    yuko_athlete1: Mapped[Optional[int]] = mapped_column(nullable=True)
    wazaari_athlete1: Mapped[Optional[int]] = mapped_column(nullable=True)
    ippon_athlete1: Mapped[Optional[int]] = mapped_column(nullable=True)
    yuko_athlete2: Mapped[Optional[int]] = mapped_column(nullable=True)
    wazaari_athlete2: Mapped[Optional[int]] = mapped_column(nullable=True)
    ippon_athlete2: Mapped[Optional[int]] = mapped_column(nullable=True)
    round_type: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    stage: Mapped[str] = mapped_column(String(20), default=MatchStage.MAIN.value, index=True)
    repechage_side: Mapped[Optional[str]] = mapped_column(String(1), nullable=True, index=True)
    repechage_step: Mapped[Optional[int]] = mapped_column(nullable=True, index=True)
    status: Mapped[str] = mapped_column(String(20), default=MatchStatus.NOT_STARTED.value)
    started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    ended_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    athlete1: Mapped[Optional["Athlete"]] = relationship(foreign_keys=[athlete1_id])
    athlete2: Mapped[Optional["Athlete"]] = relationship(foreign_keys=[athlete2_id])
    winner: Mapped[Optional["Athlete"]] = relationship(foreign_keys=[winner_id])
    bracket_match: Mapped[Optional["BracketMatch"]] = relationship(back_populates="match", uselist=False)


class TimetableEntry(Base, TimestampMixin):
    __tablename__ = "timetable_entries"
    __table_args__ = (
        CheckConstraint("end_time >= start_time", name="check_timetable_end_time"),
        UniqueConstraint("bracket_id", name="uix_timetable_bracket_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    tournament_id: Mapped[int] = mapped_column(ForeignKey("tournaments.id", ondelete="CASCADE"), index=True)
    bracket_id: Mapped[Optional[int]] = mapped_column(ForeignKey("brackets.id", ondelete="CASCADE"), nullable=True)
    entry_type: Mapped[str] = mapped_column(String(20))
    title: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    day: Mapped[int] = mapped_column()
    tatami: Mapped[int] = mapped_column()
    start_time: Mapped[time] = mapped_column(Time)
    end_time: Mapped[time] = mapped_column(Time)
    order_index: Mapped[int] = mapped_column()

    tournament: Mapped["Tournament"] = relationship(back_populates="timetable_entries")
    bracket: Mapped[Optional["Bracket"]] = relationship(back_populates="timetable_entry")
