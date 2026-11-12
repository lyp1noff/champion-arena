"""Who may move a tournament application between statuses.

Coach: edits and withdraws only before review (pending/returned) and can
resubmit returned or withdrawn applications. After approval only the admin
changes an application.

Admin: reviews pending applications (approve/return/reject), can take an
approval back (to pending, or rejected when the athlete drops out) and can
reopen a rejected application by mistake.
"""

from .statuses import ApplicationStatus

COACH_EDITABLE_STATUSES = frozenset({ApplicationStatus.PENDING, ApplicationStatus.RETURNED})
COACH_RESUBMITTABLE_STATUSES = frozenset({ApplicationStatus.RETURNED, ApplicationStatus.WITHDRAWN})

ADMIN_APPLICATION_TRANSITIONS: dict[ApplicationStatus, frozenset[ApplicationStatus]] = {
    ApplicationStatus.PENDING: frozenset(
        {ApplicationStatus.APPROVED, ApplicationStatus.RETURNED, ApplicationStatus.REJECTED}
    ),
    ApplicationStatus.APPROVED: frozenset({ApplicationStatus.PENDING, ApplicationStatus.REJECTED}),
    ApplicationStatus.RETURNED: frozenset({ApplicationStatus.REJECTED}),
    ApplicationStatus.REJECTED: frozenset({ApplicationStatus.PENDING}),
    ApplicationStatus.WITHDRAWN: frozenset(),
}


def coach_can_edit(status: ApplicationStatus) -> bool:
    return status in COACH_EDITABLE_STATUSES


def coach_can_withdraw(status: ApplicationStatus) -> bool:
    return status in COACH_EDITABLE_STATUSES


def coach_can_resubmit(status: ApplicationStatus) -> bool:
    return status in COACH_RESUBMITTABLE_STATUSES


def admin_can_transition(current: ApplicationStatus, target: ApplicationStatus) -> bool:
    return target in ADMIN_APPLICATION_TRANSITIONS[current]
