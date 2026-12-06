"""Deposit arithmetic and cash-deposit validation at their boundaries, with synthetic policies.

The pricing suites compare whole schedules against reference tables, so they pass whenever the current City rates
happen to hide a change: a 26% penalty rate makes every product even, and a 1% jail rate makes `base * 1` equal
`base / 1`. A mutation audit with mutmut found those and several missing-field and boundary cases. These tests fix the
rule itself, half-up rounding, the jail minimum, the dated fee table, the court-cost range and the legacy schedule
lookups, with rates and entries chosen so that each change is visible.
"""

import unittest
from decimal import Decimal
from unittest.mock import patch

import cash_validation as cash
import citation_pricing
import pricing_amounts

FEES = {
    "penaltyPercent": 1,
    "jailMinimumCents": 3,
    "jailPercent": 2,
    "crimeLabCents": 7,
    "courtRates": [{"effectiveDate": "0001-01-01", "cents": 11}],
}
DATED_FEES = dict(FEES, penaltyPercent=10, crimeLabCents=500)


def entry(*measurements):
    return {"measurements": list(measurements)}


class AssessmentArithmetic(unittest.TestCase):
    def assessed(self, base, **options):
        with (
            patch.object(citation_pricing, "policy", return_value={"fees": FEES}),
            patch.object(citation_pricing, "fees_at", return_value=DATED_FEES) as dated,
        ):
            return pricing_amounts.assessment_cents(base, 11, **options), dated

    def test_every_line_and_the_total_add_up(self):
        lines, dated = self.assessed(1000)
        self.assertEqual(lines, {"base": 1000, "penalty": 10, "jail": 20, "crimeLab": 7, "court": 11, "total": 1048})
        dated.assert_not_called()

    def test_penalty_and_jail_round_half_up_to_the_cent(self):
        self.assertEqual(self.assessed(149)[0]["penalty"], 1, "1.49 cents rounds down")
        self.assertEqual(self.assessed(150)[0]["penalty"], 2, "1.50 cents rounds up")
        self.assertEqual(self.assessed(1024)[0]["jail"], 20, "20.48 cents rounds down")
        self.assertEqual(self.assessed(1025)[0]["jail"], 21, "20.50 cents rounds up")

    def test_jail_is_never_below_its_minimum_and_legacy_records_use_only_the_minimum(self):
        self.assertEqual(self.assessed(100)[0]["jail"], 3)
        self.assertEqual(self.assessed(1000, legacy=True)[0]["jail"], 3)
        self.assertEqual(self.assessed(1000, legacy=True)[0]["total"], 1000 + 10 + 3 + 7 + 11)

    def test_a_pricing_date_uses_the_fee_table_in_force_on_that_date(self):
        lines, dated = self.assessed(1000, at="2030-01-01")
        dated.assert_called_once_with("2030-01-01")
        self.assertEqual(lines, {"base": 1000, "penalty": 100, "jail": 20, "crimeLab": 500, "court": 11, "total": 1631})

    def test_current_city_rates(self):
        """Exact current figures, at a jail rounding boundary above the minimum."""
        self.assertEqual(
            citation_pricing.assessment_cents(100049, 4800),
            {"base": 100049, "penalty": 26013, "jail": 1000, "crimeLab": 1300, "court": 4800, "total": 133162},
        )
        self.assertEqual(citation_pricing.assessment_cents(100050, 4800)["jail"], 1001)
        self.assertEqual(citation_pricing.assessment_cents(123456, 4800, legacy=True)["jail"], 1000)

    def test_delegates_pass_keyword_arguments_through(self):
        self.assertEqual(pricing_amounts.fees_at(at="2026-08-01"), citation_pricing.fees_at("2026-08-01"))
        self.assertEqual(pricing_amounts.ordinal(tier="2nd"), 2)
        ready = citation_pricing.resolve("10.101(7)(b)")
        self.assertEqual(pricing_amounts.ready(entry=ready), citation_pricing.ready(ready))


class MeasuredBases(unittest.TestCase):
    def test_measurements_default_to_a_lower_bound_of_zero_and_no_upper_bound(self):
        rule = entry({"key": "count"})
        for value, valid in ((0, True), (10**9, True), (-1, False), (True, False), ("1", False), (None, False)):
            with self.subTest(value=value):
                self.assertIs(pricing_amounts._base_measurements_valid(rule, "per-inch", {"count": value}), valid)
        self.assertTrue(pricing_amounts._base_measurements_valid({}, "per-inch", {}))

    def test_declared_bounds_and_whole_numbers_are_enforced(self):
        rule = entry({"key": "percent", "min": 1, "max": 100, "whole": True})
        for value, valid in ((1, True), (100, True), (0, False), (101, False), (2.5, False), (3.0, True)):
            with self.subTest(value=value):
                self.assertIs(pricing_amounts._base_measurements_valid(rule, "bands", {"percent": value}), valid)

    def test_an_unremoved_tree_skips_only_its_diameter(self):
        rule = entry({"key": "diameter", "min": 1}, {"key": "removed", "boolean": True}, {"key": "count", "min": 1})
        self.assertTrue(pricing_amounts._base_measurements_valid(rule, "tree-alternative", {"removed": False, "count": 1}))
        self.assertFalse(
            pricing_amounts._base_measurements_valid(rule, "tree-alternative", {"removed": False, "count": 0}), "later fields are still checked"
        )
        self.assertFalse(
            pricing_amounts._base_measurements_valid(rule, "tree-alternative", {"removed": True, "count": 1}), "a removed tree needs its diameter"
        )
        self.assertFalse(pricing_amounts._base_measurements_valid(rule, "tree-alternative", {"removed": None, "count": 1}))
        self.assertFalse(
            pricing_amounts._base_measurements_valid(rule, "per-inch", {"removed": False, "count": 1}), "only the alternative may skip it"
        )
        other = entry({"key": "length", "min": 1}, {"key": "removed", "boolean": True})
        self.assertFalse(pricing_amounts._base_measurements_valid(other, "tree-alternative", {"removed": False}), "only the diameter is skipped")

    def test_band_edges_follow_their_inclusive_and_exclusive_flags(self):
        rule = {
            "field": "n",
            "bands": [{"min": 10, "minExclusive": True, "max": 20, "cents": 1}, {"min": 20, "max": 30, "maxInclusive": True, "cents": 2}],
        }
        for value, cents in ((10, None), (10.5, 1), (19.99, 1), (20, 2), (30, 2), (30.01, None)):
            with self.subTest(value=value):
                self.assertEqual(pricing_amounts._measured_base_cents("bands", rule, {"n": value}), cents)

    def test_building_duration_thresholds_are_inclusive(self):
        rule = {"areaThreshold": 100, "daysThreshold": 365, "largeCents": [3, 4], "smallCents": [1, 2]}
        for area, days, cents in ((99, 364, 1), (99, 365, 2), (100, 364, 3), (100, 365, 4)):
            with self.subTest(area=area, days=days):
                self.assertEqual(pricing_amounts._measured_base_cents("building-duration", rule, {"area": area, "days": days}), cents)


class FakePricing:
    def __init__(self, policy=None):
        self._policy = {} if policy is None else policy
        self.resolved = []

    def policy(self):
        return self._policy

    def item_key(self, item):
        return "library:" + item

    def resolve(self, ordinance, library_key, entry_id, at=None):
        self.resolved.append((ordinance, library_key, entry_id, at))
        return {"id": entry_id}

    def base_cents(self, resolved, tier, measurements):
        return None if resolved["id"] == "unpriced" else 12345


def amount(value):
    return Decimal(str(value))


class CashDeposits(unittest.TestCase):
    def test_a_policy_without_the_approval_setting_refuses_zero_bases(self):
        with self.assertRaisesRegex(ValueError, "City Attorney"):
            cash._validate_zero_base(0, {"authoringVersion": 8}, FakePricing({}))

    def test_court_costs_must_lie_between_fifteen_dollars_and_the_policy_maximum(self):
        for costs, valid in (("15.00", True), ("48.00", True), ("14.99", False), ("48.01", False)):
            with self.subTest(costs=costs):
                arguments = (Decimal(100), Decimal(costs), Decimal(100), {}, "2026-08-01", citation_pricing)
                if valid:
                    cash._validate_total(*arguments)
                else:
                    self.assertRaisesRegex(ValueError, "does not match its base", cash._validate_total, *arguments)

    def test_records_without_an_authoring_version_use_legacy_assessments(self):
        self.assertEqual(cash._assessment_total(Decimal(100), Decimal(48), {}, {}, "2026-08-01", citation_pricing), Decimal(197))
        legacy = {"amount": amount, "mode": "schedule", "check_date_window": False, "snap": {}, "issued": "2026-08-01"}
        legacy.update(item="item", pricing=citation_pricing, legacy_base=None)
        cash.validate_cash_citation(c={"amount": 197, "base": 100, "cc": 48}, **legacy)
        with self.assertRaisesRegex(ValueError, "does not match its base"):
            cash.validate_cash_citation(c={"amount": 198, "base": 100, "cc": 48}, **legacy)

    def test_the_scheduled_base_uses_the_recorded_entry_and_pricing_date(self):
        pricing = FakePricing()
        self.assertEqual(
            cash._scheduled_base({"ord": "27.05", "scheduleEntryId": "entry_1", "pricedOn": "2026-07-01"}, "2026-08-01", "item", pricing),
            Decimal("123.45"),
        )
        self.assertEqual(cash._scheduled_base({"ord": "27.05"}, "2026-08-01", "item", pricing), Decimal("123.45"))
        self.assertEqual(pricing.resolved, [("27.05", "library:item", "entry_1", "2026-07-01"), ("27.05", "library:item", "", "2026-08-01")])
        self.assertIsNone(cash._scheduled_base({"ord": "27.05", "scheduleEntryId": "unpriced"}, "2026-08-01", "item", pricing))

    def test_a_legacy_schedule_check_defaults_to_the_first_tier_and_old_court_costs(self):
        tiers = []

        def legacy_base(ordinance, tier):
            tiers.append((ordinance, tier))
            return Decimal(100)

        cash._validate_schedule(Decimal(100), Decimal(48), {"ord": "27.05"}, {}, "2026-08-01", "item", FakePricing(), legacy_base)
        self.assertEqual(tiers, [("27.05", "1st")])
        with self.assertRaisesRegex(ValueError, "Scheduled deposit does not match"):
            cash._validate_schedule(Decimal(100), Decimal(38), {"ord": "27.05"}, {}, "2026-08-01", "item", FakePricing(), legacy_base)


LEGACY = {
    "legacyEntries": [
        {"o": "27.05(2)", "r": "", "t": [{"a": 100, "l": "1st"}, {"a": 200, "l": "2nd"}]},
        {"o": "27.06(1)", "t": [{"a": 50, "l": "1st"}]},
        {"o": "27.07(1)", "t": [{"a": 60, "l": "1st"}]},
        {"o": "27.07(2)", "t": [{"a": 70, "l": "1st"}]},
        {"o": "27.08(1)"},
        {"o": "27.09", "r": "1st offense $100; 2nd offense $250", "t": [{"a": 100, "l": "1st"}, {"a": 200, "l": "2nd"}]},
        {"o": "27.10", "t": [{"a": 75, "l": "1st"}]},
        {"o": "27.11", "r": "1st offense $100; 2nd offense $200", "t": [{"a": 100, "l": "1st"}, {"a": 200, "l": "2nd"}]},
        {"o": "27.12"},
    ],
    "fallback": [
        {"id": "other", "ch": [], "sec": ["31.04"], "tiers": [{"ordinal": 1, "amountCents": 4000}]},
        {"id": "ladder-12-month", "ch": ["9"], "sec": [], "tiers": [{"ordinal": n, "amountCents": n * 1000} for n in (1, 2, 3, 4)]},
    ],
}


class LegacySchedule(unittest.TestCase):
    def base(self, ordinance, tier="1st"):
        return cash.legacy_scheduled_base(LEGACY, ordinance, tier)

    def test_an_exact_entry_without_a_recital_uses_its_tiers(self):
        self.assertEqual(self.base("27.10"), Decimal(75))
        self.assertEqual(self.base("27.05(2)", "2nd"), Decimal(200))
        self.assertEqual(self.base("27.05(2)", "3rd+"), Decimal(200), "a missing tier uses the last one")
        self.assertIsNone(self.base("27.12"), "an entry without tiers has no base")

    def test_a_recital_that_contradicts_the_tiers_has_no_base(self):
        self.assertIsNone(self.base("27.09"))
        self.assertEqual(self.base("27.11", "2nd"), Decimal(200))

    def test_a_section_with_exactly_one_priced_subsection_uses_it(self):
        self.assertEqual(self.base("27.06"), Decimal(50))
        self.assertIsNone(self.base("27.07"), "two subsections are ambiguous")
        self.assertIsNone(self.base("27.08"), "an unpriced subsection does not count")

    def test_the_fallback_matches_by_section_then_chapter_and_the_ladder_includes_chapter_22(self):
        self.assertEqual(self.base("31.04"), Decimal(40))
        self.assertEqual(self.base("9.01", "1st"), Decimal(10))
        self.assertEqual(self.base("22.01", "2nd"), Decimal(20))
        self.assertEqual(self.base("22.01", "3rd+"), Decimal(30), "the first third-or-later tier")
        self.assertIsNone(self.base("23.01"))
        self.assertIsNone(self.base("not an ordinance"))


if __name__ == "__main__":
    unittest.main()
