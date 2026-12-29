import pytest

from trips.ranking import Exposure, duration_text, explain, measure, rank, stretches, whole_miles
from trips.risk import Risk

L, M, H, S, N = Risk


def route(hours, average=0.0, **miles):
    spent = dict.fromkeys(Risk, 0.0) | {Risk[k.upper()]: v for k, v in miles.items()}
    return Exposure(miles=spent, average=average, worst=L, hours=hours)


def test_each_checkpoint_speaks_for_the_road_nearest_to_it():
    exposure = measure([0, 25, 50, 60], [L, S, L, H], hours=1)
    assert exposure.miles == {L: 12.5 + 17.5, M: 0, S: 25, H: 5, N: 0}
    assert sum(exposure.miles.values()) == 60
    assert exposure.average == pytest.approx((25 * 3 + 5 * 2) / 60)
    assert exposure.worst == S


def test_neighbours_with_the_same_risk_become_one_stretch():
    assert stretches([0, 10, 20, 30], [L, L, H, H]) == [(0, 15, L), (15, 30, H)]


@pytest.mark.parametrize(
    ("routes", "best"),
    [
        # fewest Severe miles wins, whatever the rest looks like
        ([route(5, 1.0, severe=30), route(9, 2.0, severe=10, high=200)], 1),
        # then fewest High miles
        ([route(5, 0.5, high=30), route(9, 0.9, high=10)], 1),
        # then the lowest average
        ([route(5, 0.30), route(9, 0.10)], 1),
        # then the shortest time
        ([route(9, 0.10), route(5, 0.10)], 1),
        # any No Travel at all goes last
        ([route(5, 0.1, no_travel=0.3), route(9, 2.0, severe=100)], 1),
    ],
)
def test_order_of_preference(routes, best):
    assert rank(routes)[0] == best


def test_the_reason_names_the_rule_that_decided():
    safer, faster = route(9, 0.2, high=10), route(5, 0.5, high=30)
    assert explain(safer, [faster]) == (
        "Fewest High miles: 10, and 30 on the next best. It takes 4 h longer than the fastest."
    )
    assert "lowest average risk: 0.10, and 0.30" in explain(route(5, 0.1), [route(6, 0.3)])
    assert "this one is faster" in explain(route(5), [route(6)])


def test_duration_text():
    assert [duration_text(h) for h in (0, 0.25, 2, 3.35)] == [
        "0 min",
        "15 min",
        "2 h",
        "3 h 21 min",
    ]


def test_a_short_stretch_still_counts():
    assert [whole_miles(m) for m in (0, 0.3, 1.4, 12.6)] == [0, 1, 1, 13]
