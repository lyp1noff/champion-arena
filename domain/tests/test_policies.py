import unittest
from dataclasses import dataclass

from champion_domain import (
    ApplicationStatus,
    admin_can_transition,
    bump_bracket_version,
    coach_can_edit,
    coach_can_resubmit,
    coach_can_withdraw,
    final_loser_id,
    match_loser_id,
)


@dataclass
class BracketStub:
    version: int | None


@dataclass
class MatchStub:
    winner_id: int | None
    athlete1_id: int | None
    athlete2_id: int | None


class PolicyTests(unittest.TestCase):
    def test_bump_bracket_version(self) -> None:
        bracket = BracketStub(version=3)
        bump_bracket_version(bracket)
        self.assertEqual(bracket.version, 4)

        bracket_none = BracketStub(version=None)
        bump_bracket_version(bracket_none)
        self.assertEqual(bracket_none.version, 1)

    def test_match_loser_id_from_match_object(self) -> None:
        match = MatchStub(winner_id=10, athlete1_id=10, athlete2_id=20)
        self.assertEqual(match_loser_id(match), 20)
        self.assertEqual(final_loser_id(match), 20)

    def test_match_loser_id_from_explicit_values(self) -> None:
        self.assertEqual(match_loser_id(10, 10, 20), 20)
        self.assertEqual(final_loser_id(20, 10, 20), 10)


if __name__ == "__main__":
    unittest.main()


class ApplicationPolicyTests(unittest.TestCase):
    def test_coach_actions(self) -> None:
        self.assertTrue(coach_can_edit(ApplicationStatus.PENDING))
        self.assertTrue(coach_can_edit(ApplicationStatus.RETURNED))
        for status in (ApplicationStatus.APPROVED, ApplicationStatus.REJECTED, ApplicationStatus.WITHDRAWN):
            self.assertFalse(coach_can_edit(status))
            self.assertFalse(coach_can_withdraw(status))
        self.assertTrue(coach_can_resubmit(ApplicationStatus.WITHDRAWN))
        self.assertTrue(coach_can_resubmit(ApplicationStatus.RETURNED))
        self.assertFalse(coach_can_resubmit(ApplicationStatus.REJECTED))
        self.assertFalse(coach_can_resubmit(ApplicationStatus.PENDING))

    def test_admin_transitions(self) -> None:
        self.assertTrue(admin_can_transition(ApplicationStatus.PENDING, ApplicationStatus.RETURNED))
        self.assertTrue(admin_can_transition(ApplicationStatus.APPROVED, ApplicationStatus.PENDING))
        self.assertFalse(admin_can_transition(ApplicationStatus.RETURNED, ApplicationStatus.APPROVED))
        self.assertTrue(admin_can_transition(ApplicationStatus.APPROVED, ApplicationStatus.REJECTED))
        self.assertTrue(admin_can_transition(ApplicationStatus.REJECTED, ApplicationStatus.PENDING))
        self.assertFalse(admin_can_transition(ApplicationStatus.REJECTED, ApplicationStatus.APPROVED))
        self.assertFalse(admin_can_transition(ApplicationStatus.WITHDRAWN, ApplicationStatus.PENDING))
