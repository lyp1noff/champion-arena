import unittest

from champion_domain.use_cases import (
    RoundRobinBout,
    Techniques,
    TieBreak,
    group_points,
    rank_round_robin,
    round_robin_placements,
)

A, B, C, D, E, F = 1, 2, 3, 4, 5, 6


def tech(yuko: int = 0, wazaari: int = 0, ippon: int = 0) -> Techniques:
    return Techniques(yuko=yuko, wazaari=wazaari, ippon=ippon)


def bout(a1: int, a2: int, winner: int, t1: Techniques | None = None, t2: Techniques | None = None) -> RoundRobinBout:
    t1 = t1 or tech()
    t2 = t2 or tech()
    return RoundRobinBout(a1, a2, True, winner, t1.points, t2.points, t1, t2)


def draw(a1: int, a2: int, t1: Techniques | None = None, t2: Techniques | None = None) -> RoundRobinBout:
    t1 = t1 or tech()
    t2 = t2 or tech()
    return RoundRobinBout(a1, a2, True, None, t1.points, t2.points, t1, t2)


def legacy(a1: int, a2: int, winner: int, s1: int, s2: int) -> RoundRobinBout:
    """A bout finished before techniques were recorded: only the totals are known."""
    return RoundRobinBout(a1, a2, True, winner, s1, s2)


def pending(a1: int, a2: int) -> RoundRobinBout:
    return RoundRobinBout(a1, a2, False)


def order(bouts: list[RoundRobinBout], ids: list[int]) -> list[int]:
    return [row.athlete_id for row in rank_round_robin(ids, bouts).rows]


class RankRoundRobinTests(unittest.TestCase):
    def test_stronger_always_wins(self) -> None:
        for size in (3, 4, 5, 6):
            ids = [A, B, C, D, E, F][:size]
            bouts = [bout(ids[i], ids[j], ids[i], tech(wazaari=1)) for i in range(size) for j in range(i + 1, size)]
            result = rank_round_robin(ids, bouts)
            self.assertEqual([row.athlete_id for row in result.rows], ids)
            self.assertEqual([row.position for row in result.rows], list(range(1, size + 1)))
            self.assertTrue(result.all_finished)
            self.assertEqual(result.rows[0].stats.wins, size - 1)
            self.assertTrue(all(row.tie_break is None for row in result.rows))

    def test_two_tied_split_by_head_to_head(self) -> None:
        bouts = [
            bout(A, B, A, tech(1)),
            bout(A, C, C, tech(), tech(1)),
            bout(A, D, A, tech(1)),
            bout(B, C, B, tech(5)),
            bout(B, D, B, tech(5)),
            bout(C, D, D, tech(), tech(1)),
        ]
        result = rank_round_robin([A, B, C, D], bouts)
        self.assertEqual([row.athlete_id for row in result.rows][:2], [A, B])
        self.assertEqual(result.rows[0].tie_break, TieBreak.HEAD_TO_HEAD)
        self.assertEqual(result.rows[1].tie_break, TieBreak.HEAD_TO_HEAD)

    def test_cycle_of_three_split_by_scored(self) -> None:
        bouts = [
            bout(A, B, A, tech(ippon=1)),
            bout(B, C, B, tech(wazaari=1)),
            bout(C, A, C, tech(1)),
        ]
        result = rank_round_robin([A, B, C], bouts)
        self.assertEqual([row.athlete_id for row in result.rows], [A, B, C])
        self.assertTrue(all(row.tie_break == TieBreak.SCORED for row in result.rows))

    def test_cycle_of_three_split_by_conceded(self) -> None:
        # Everyone scored 4; A conceded least.
        bouts = [
            bout(A, B, A, tech(4), tech(0)),
            bout(B, C, B, tech(4), tech(1)),
            bout(C, A, C, tech(3), tech(0)),
        ]
        result = rank_round_robin([A, B, C], bouts)
        self.assertEqual([row.athlete_id for row in result.rows], [A, C, B])
        self.assertEqual(result.rows[0].tie_break, TieBreak.CONCEDED)

    def test_split_part_restarts_from_head_to_head(self) -> None:
        # A, B, C on 3 wins. A, B scored more than C; then B beat A head-to-head.
        bouts = [
            bout(A, B, B, tech(1), tech(2)),
            bout(B, C, C, tech(1), tech(2)),
            bout(C, A, A, tech(1), tech(2)),
            bout(A, D, A, tech(8)),
            bout(B, D, B, tech(8)),
            bout(C, D, C, tech(1)),
        ]
        result = rank_round_robin([A, B, C, D], bouts)
        # Scored: A 11, B 11, C 4 -> {A, B} then C; within {A, B} B won head-to-head.
        self.assertEqual([row.athlete_id for row in result.rows], [B, A, C, D])
        self.assertEqual(result.rows[0].tie_break, TieBreak.HEAD_TO_HEAD)
        self.assertEqual(result.rows[2].tie_break, TieBreak.SCORED)

    def test_ippon_criteria(self) -> None:
        # Cycle with equal totals scored and conceded; only A scored an ippon.
        bouts = [
            bout(A, B, A, tech(ippon=1), tech(3)),
            bout(B, C, B, tech(3), tech(3)),
            bout(C, A, C, tech(3), tech(3)),
        ]
        result = rank_round_robin([A, B, C], bouts)
        self.assertEqual(result.rows[0].athlete_id, A)
        self.assertEqual([row.athlete_id for row in result.rows], [A, B, C])
        self.assertEqual(result.rows[0].tie_break, TieBreak.IPPON_FOR)
        self.assertEqual(result.rows[1].tie_break, TieBreak.HEAD_TO_HEAD)

    def test_technique_criteria_skipped_for_legacy_bouts(self) -> None:
        bouts = [
            bout(A, B, A, tech(ippon=1), tech(3)),
            legacy(B, C, B, 3, 3),
            bout(C, A, C, tech(3), tech(3)),
        ]
        result = rank_round_robin([A, B, C], bouts)
        stats_b = next(row.stats for row in result.rows if row.athlete_id == B)
        self.assertIsNone(stats_b.ippon_for)
        self.assertEqual(result.unresolved, [[A, B, C]])

    def test_unresolved_tie_shares_position(self) -> None:
        bouts = [
            bout(A, B, A, tech(1), tech(1)),
            bout(B, C, B, tech(1), tech(1)),
            bout(C, A, C, tech(1), tech(1)),
        ]
        result = rank_round_robin([A, B, C], bouts)
        self.assertEqual([row.position for row in result.rows], [1, 1, 1])
        self.assertTrue(all(row.unresolved for row in result.rows))

    def test_not_finished(self) -> None:
        result = rank_round_robin([A, B, C], [bout(A, B, A, tech(1)), pending(B, C), pending(A, C)])
        self.assertFalse(result.all_finished)
        self.assertEqual(result.rows[0].athlete_id, A)

    def test_bout_with_bye_is_ignored(self) -> None:
        result = rank_round_robin([A, B], [bout(A, B, B, tech(), tech(1)), RoundRobinBout(A, None, False)])
        self.assertTrue(result.all_finished)
        self.assertEqual(result.rows[0].athlete_id, B)


class DrawTests(unittest.TestCase):
    def test_group_points(self) -> None:
        self.assertEqual(group_points(bout(A, B, A, tech(1))), (3, 0))
        self.assertEqual(group_points(bout(A, B, B, tech(), tech(1))), (0, 3))
        self.assertEqual(group_points(draw(A, B, tech(1), tech(1))), (1, 1))
        self.assertEqual(group_points(draw(A, B)), (0, 0))
        self.assertEqual(group_points(RoundRobinBout(A, B, True, None, 0, 0)), (0, 0))

    def test_scoreless_draw_counts_as_draw_with_no_points(self) -> None:
        result = rank_round_robin([A, B], [draw(A, B)])
        stats = result.rows[0].stats
        self.assertEqual((stats.points, stats.draws, stats.losses, stats.wins), (0, 1, 0, 0))
        self.assertTrue(result.all_finished)

    def test_two_tied_after_drawn_head_to_head_split_by_scored(self) -> None:
        bouts = [draw(A, B, tech(1), tech(1)), bout(A, C, A, tech(ippon=1)), bout(B, C, B, tech(1))]
        result = rank_round_robin([A, B, C], bouts)
        self.assertEqual([row.athlete_id for row in result.rows], [A, B, C])
        self.assertEqual([row.stats.points for row in result.rows], [4, 4, 0])
        self.assertEqual(result.rows[0].tie_break, TieBreak.SCORED)

    def test_mini_table_separates_leader_then_pair_restarts(self) -> None:
        # A, B, C on 7 points. Mini-table: A 6, B 1, C 1 -> A first.
        # B and C drew, so head-to-head does not split them; C scored more.
        bouts = [
            bout(A, B, A, tech(1)),
            bout(A, C, A, tech(1)),
            draw(B, C, tech(1), tech(1)),
            bout(A, D, D, tech(), tech(1)),
            draw(A, E, tech(1), tech(1)),
            bout(B, D, B, tech(1)),
            bout(B, E, B, tech(1)),
            bout(C, D, C, tech(ippon=2)),
            bout(C, E, C, tech(ippon=2)),
            draw(D, E),
        ]
        result = rank_round_robin([A, B, C, D, E], bouts)
        points = {row.athlete_id: row.stats.points for row in result.rows}
        self.assertEqual([points[A], points[B], points[C]], [7, 7, 7])
        self.assertEqual([row.athlete_id for row in result.rows][:3], [A, C, B])
        self.assertEqual(result.rows[0].tie_break, TieBreak.HEAD_TO_HEAD)
        self.assertEqual(result.rows[1].tie_break, TieBreak.SCORED)
        self.assertEqual(result.rows[2].tie_break, TieBreak.SCORED)

    def test_identical_drawn_pair_is_unresolved(self) -> None:
        result = rank_round_robin([A, B], [draw(A, B, tech(1), tech(1))])
        self.assertEqual(result.unresolved, [[A, B]])
        self.assertEqual([row.position for row in result.rows], [1, 1])
        placements = round_robin_placements(result)
        self.assertEqual((placements.place_1_id, placements.place_2_id), (None, None))

    def test_unresolved_pair_for_third_and_fourth_both_get_third(self) -> None:
        even = tech(1)
        bouts = [
            bout(A, B, A, tech(2)),
            bout(A, C, A, tech(2)),
            bout(A, D, A, tech(2)),
            bout(B, C, B, tech(2)),
            bout(B, D, B, tech(2)),
            draw(C, D, even, even),
        ]
        result = rank_round_robin([A, B, C, D], bouts)
        self.assertEqual(result.unresolved, [[C, D]])
        placements = round_robin_placements(result)
        self.assertEqual((placements.place_1_id, placements.place_2_id), (A, B))
        self.assertEqual({placements.place_3_a_id, placements.place_3_b_id}, {C, D})


class RoundRobinPlacementsTests(unittest.TestCase):
    def full(self, ids: list[int]) -> list[RoundRobinBout]:
        return [bout(ids[i], ids[j], ids[i], tech(1)) for i in range(len(ids)) for j in range(i + 1, len(ids))]

    def test_group_of_three_has_one_third(self) -> None:
        placements = round_robin_placements(rank_round_robin([A, B, C], self.full([A, B, C])))
        self.assertEqual((placements.place_1_id, placements.place_2_id), (A, B))
        self.assertEqual((placements.place_3_a_id, placements.place_3_b_id), (C, None))

    def test_group_of_five_has_two_thirds(self) -> None:
        placements = round_robin_placements(rank_round_robin([A, B, C, D, E], self.full([A, B, C, D, E])))
        self.assertEqual(
            (placements.place_1_id, placements.place_2_id, placements.place_3_a_id, placements.place_3_b_id),
            (A, B, C, D),
        )

    def test_one_third_place(self) -> None:
        placements = round_robin_placements(rank_round_robin([A, B, C, D], self.full([A, B, C, D])), third_places=1)
        self.assertEqual((placements.place_3_a_id, placements.place_3_b_id), (C, None))

    def test_unfinished_group_has_no_places(self) -> None:
        placements = round_robin_placements(rank_round_robin([A, B], [pending(A, B)]))
        self.assertIsNone(placements.place_1_id)

    def test_unresolved_tie_for_first_leaves_places_empty(self) -> None:
        bouts = [
            bout(A, B, A, tech(1), tech(1)),
            bout(B, C, B, tech(1), tech(1)),
            bout(C, A, C, tech(1), tech(1)),
        ]
        placements = round_robin_placements(rank_round_robin([A, B, C], bouts))
        self.assertEqual(placements, round_robin_placements(rank_round_robin([A], [pending(A, B)])))

    def test_unresolved_tie_for_third_leaves_thirds_empty(self) -> None:
        # A beats everyone, B beats C, D, E; C > D > E > C with identical scores.
        even = tech(1)
        bouts = [
            bout(A, B, A, even, even),
            bout(A, C, A, even, even),
            bout(A, D, A, even, even),
            bout(A, E, A, even, even),
            bout(B, C, B, even, even),
            bout(B, D, B, even, even),
            bout(B, E, B, even, even),
            bout(C, D, C, even, even),
            bout(D, E, D, even, even),
            bout(E, C, E, even, even),
        ]
        standings = rank_round_robin([A, B, C, D, E], bouts)
        self.assertEqual(standings.unresolved, [[C, D, E]])
        placements = round_robin_placements(standings)
        self.assertEqual(
            (placements.place_1_id, placements.place_2_id, placements.place_3_a_id, placements.place_3_b_id),
            (A, B, None, None),
        )


if __name__ == "__main__":
    unittest.main()
