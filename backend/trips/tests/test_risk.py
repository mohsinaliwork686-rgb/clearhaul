import pytest

from trips.risk import Risk, Weather, assess, level_starts, rain_risk, snow_risk, wind_risk

L, M, H, S, N = Risk


@pytest.mark.parametrize(
    ("mph", "risk"),
    [(0, L), (24.9, L), (25, M), (34, M), (34.9, M), (35, H), (44.9, H), (45, S), (54.9, S)]
    + [(55, N), (90, N)],
)
def test_wind_with_a_light_load(mph, risk):
    assert wind_risk(mph, load_lb=10_000) == risk


@pytest.mark.parametrize(
    ("rate", "risk"),
    [(0, L), (0.099, L), (0.10, M), (0.249, M), (0.25, H), (0.499, H), (0.50, S), (1.00, S)]
    + [(1.001, N)],
)
def test_rain(rate, risk):
    assert rain_risk(rate) == risk


@pytest.mark.parametrize(
    ("rate", "risk"),
    [(0, L), (0.49, L), (0.5, M), (0.99, M), (1.0, H), (1.99, H), (2.0, S), (3.0, S), (3.01, N)],
)
def test_snow(rate, risk):
    assert snow_risk(rate) == risk


@pytest.mark.parametrize(
    ("mph", "load_lb", "risk"),
    [
        (40, 40_000, H),  # the rule starts above 40,000 lb
        (40, 40_001, S),
        (34.9, 60_000, M),  # no load rule below 35 mph
        (50, 30_000, S),  # the rule starts above 30,000 lb
        (50, 30_001, N),
        (45, 40_001, N),
        (55, 0, N),
    ],
)
def test_load_rules(mph, load_lb, risk):
    assert wind_risk(mph, load_lb) == risk


def test_the_worst_condition_decides():
    result = assess(Weather(wind_mph=30, gust_mph=50, rain_in_hr=0.3, snow_in_hr=2.5), 10_000)
    assert (result.risk, result.cause, result.load_rule) == (S, "snow", False)


def test_the_load_only_changes_wind():
    calm = Weather(wind_mph=10, gust_mph=12, rain_in_hr=0.3, snow_in_hr=0)
    assert assess(calm, 80_000) == assess(calm, 0)


def test_says_when_the_load_made_it_worse():
    windy = Weather(wind_mph=40, gust_mph=55, rain_in_hr=0, snow_in_hr=0)
    assert assess(windy, 45_000).load_rule
    assert not assess(windy, 20_000).load_rule


def test_gusts_are_shown_but_do_not_decide():
    gusty = Weather(wind_mph=20, gust_mph=70, rain_in_hr=0, snow_in_hr=0)
    assert assess(gusty, 45_000).risk == L


@pytest.mark.parametrize("load_lb", [0, 30_000, 30_001, 40_000, 40_001, 80_000])
def test_the_legend_says_the_same_as_the_rules(load_lb):
    starts = level_starts(load_lb)["wind"]
    for mph in range(0, 80):
        assert sum(mph >= start for start in starts) == wind_risk(mph, load_lb), f"{mph} mph"
