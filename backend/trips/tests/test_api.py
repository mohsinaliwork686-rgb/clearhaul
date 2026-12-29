from datetime import timedelta

import httpx
import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from .conftest import tomtom_route

ORIGIN, DESTINATION = {"lat": 41.0, "lon": -105.0}, {"lat": 41.0, "lon": -109.0}


@pytest.fixture
def post(departs):
    def send(path="plan", **changes):
        trip = {
            "origin": ORIGIN,
            "destination": DESTINATION,
            "departs": departs.isoformat(),
            "load_lb": 42_000,
            "every": 25,
        }
        return APIClient().post(f"/api/{path}", trip | changes, format="json")

    return send


def test_a_calm_day_recommends_the_fastest(services, post):
    plan = post().json()
    assert [r["roads"][0] for r in plan["routes"]] == ["I-80", "US-40", "US-26"]
    assert plan["recommended"] == plan["routes"][0]["id"]
    assert plan["routes"][0]["risk_miles"] == [210, 0, 0, 0, 0]


def test_wind_on_the_direct_road_sends_a_heavy_truck_around(services, post):
    services.weather_at = lambda lat, lon, t: (
        40 if lat > 40.95 and -108 < lon < -106 else 5,
        0,
        0,
        0,
    )
    services.routes = services.routes[:2]

    heavy = post(load_lb=42_000).json()
    assert heavy["routes"][0]["roads"] == ["US-40"]
    direct = heavy["routes"][1]
    assert direct["risk_miles"][3] > 50, "35-44 mph is Severe above 40,000 lb"
    assert any(c["load_rule"] and c["cause"] == "wind" for c in direct["checkpoints"])

    light = post(load_lb=20_000).json()
    direct = next(r for r in light["routes"] if r["roads"] == ["I-80"])
    assert direct["risk_miles"][3] == 0
    assert direct["risk_miles"][2] > 50, "and only High with a light load"


def test_weather_is_read_at_the_arrival_time(services, post, departs):
    """A storm that is over before the truck gets there doesn't count."""
    start = None

    def storm_until_two_hours_in(lat, lon, t):
        return (60, 70, 0, 0) if start and t <= start + 2 * 3600 else (5, 9, 0, 0)

    start = post().json()["departs_unix"]
    services.weather_at = storm_until_two_hours_in
    cache.clear()
    checkpoints = next(r for r in post().json()["routes"] if r["roads"] == ["I-80"])["checkpoints"]
    assert checkpoints[0]["risk"] == 4
    assert checkpoints[-1]["risk"] == 0
    assert [c["arrives_unix"] for c in checkpoints] == sorted(
        c["arrives_unix"] for c in checkpoints
    )
    assert checkpoints[-1]["arrives_unix"] == start + 4 * 3600


def test_no_route_is_recommended_when_all_of_them_are_closed_by_wind(services, post):
    services.weather_at = lambda *_: (60, 80, 0, 0)
    plan = post().json()
    assert plan["recommended"] is None
    assert "another departure" in plan["reason"]
    assert len(plan["routes"]) == 3


@pytest.mark.parametrize(("every", "count"), [(10, 22), (25, 10), (50, 6)])
def test_sampling_distance(services, post, every, count):
    direct = next(r for r in post(every=every).json()["routes"] if r["roads"] == ["I-80"])
    assert len(direct["checkpoints"]) == count


def test_the_stretches_draw_one_unbroken_line(services, post):
    services.weather_at = lambda lat, lon, t: (30 if lon < -107 else 5, 0, 0, 0)
    stretches = post().json()["routes"][0]["stretches"]
    assert len(stretches) == 2
    assert stretches[0]["line"][-1] == stretches[1]["line"][0]
    assert stretches[0]["to_mile"] == stretches[1]["from_mile"]


def test_near_copies_are_replaced_by_a_real_alternative(services, post, departs, monkeypatch):
    same_road = [(41.0, -105.0), (41.0, -109.0)]
    detour = [(41.0, -105.0), (42.0, -107.0), (41.0, -109.0)]
    answers = iter(
        [
            [tomtom_route(departs, same_road, 4, 210), tomtom_route(departs, same_road, 4.1, 211)],
            [tomtom_route(departs, detour, 5, 260, "US-26")],
            [tomtom_route(departs, detour, 5, 260, "US-26")],
        ]
    )
    original = services.get

    def get(url, params=None, timeout=None):
        if "tomtom" in url:
            services.routes = next(answers)
        return original(url, params, timeout)

    monkeypatch.setattr(httpx, "get", get)
    assert [r["roads"][0] for r in post().json()["routes"]] == ["I-80", "US-26"]


def test_one_road_with_two_names_is_shown_once(services, post, departs):
    route = services.routes[0]
    street = {
        "sectionType": "IMPORTANT_ROAD_STRETCH",
        "importantRoadStretchIndex": 1,
        "startPointIndex": 1,
        "streetName": {"text": "Interstate Highway 80"},
    }
    services.routes = [route | {"sections": [*route["sections"], street]}]
    assert post().json()["routes"][0]["roads"] == ["I-80"]


def test_two_routes_on_the_same_road_say_which_is_which(services, post, departs):
    services.routes = [
        tomtom_route(departs, [(41.0, -105.0), (41.0, -109.0)], 4, 210, "I-80"),
        tomtom_route(departs, [(41.0, -105.0), (42.5, -107.0), (41.0, -109.0)], 5, 290, "I-80"),
        tomtom_route(departs, [(41.0, -105.0), (39.0, -107.0), (41.0, -109.0)], 6, 320, "US-40"),
    ]
    assert [r["side"] for r in post().json()["routes"]] == ["further south", "further north", ""]


def test_changing_the_sampling_distance_keeps_the_routes(services, post):
    post(every=25)
    post(every=50)
    assert sum("tomtom" in url for url, _ in services.calls) == 1


def test_the_truck_weight_goes_to_the_router_in_kilograms(services, post):
    post(load_lb=45_000)
    _, params = services.calls[0]
    assert params["vehicleWeight"] == round(80_000 * 0.45359237)
    assert params["travelMode"] == "truck"


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        ({"destination": ORIGIN}, "same place"),
        ({"load_lb": -5}, "another look"),
        ({"every": 15}, "another look"),
        ({"origin": {"lat": 51.5, "lon": -0.1}}, "another look"),
        ({"departs": "2020-01-01T08:00:00"}, "already passed"),
        ({"departs": "2027-01-01T08:00:00Z"}, "another look"),
    ],
)
def test_bad_trips_get_a_clear_answer(services, post, changes, message):
    answer = post(**changes)
    assert answer.status_code == 400
    assert message in answer.json()["message"]
    assert not services.calls, "nothing is asked of the services"


def test_too_far_ahead(services, post, departs):
    answer = post(departs=(departs + timedelta(days=20)).isoformat())
    assert answer.status_code == 400
    assert "next 14 days" in answer.json()["message"]


def test_the_weather_limit_reaches_the_page(services, post):
    services.weather_status = 429
    answer = post()
    assert answer.status_code == 503
    assert answer.json()["retry_after"] > 0


def test_the_key_is_never_shown(services, post, monkeypatch, caplog):
    def fail(url, params=None, timeout=None):
        raise httpx.ConnectError(f"could not reach {url}?key={params['key']}")

    monkeypatch.setattr(httpx, "get", fail)
    answer = post()
    assert answer.status_code == 503
    assert "secret-test-key" not in answer.content.decode() + caplog.text


def test_corridor(services, post):
    plan = post().json()
    lines = [[[lat, lon] for s in r["stretches"] for lon, lat in s["line"]] for r in plan["routes"]]
    services.weather_at = lambda *_: (40, 50, 0, 0)
    cache.clear()
    trip = {"lines": lines, "departs_unix": plan["departs_unix"]}
    grid = APIClient().post("/api/corridor", trip | {"load_lb": 45_000}, format="json").json()
    assert len(grid["cells"]) <= 200
    assert all(
        len(cell[k]) == 49 for cell in grid["cells"] for k in ("wind", "rain", "snow", "risk")
    )
    assert grid["level_starts"]["wind"] == [25, 35, 35, 45]
    assert {r for cell in grid["cells"] for r in cell["risk"]} == {3}, (
        "the load rules apply here too"
    )


def test_health():
    assert APIClient().get("/api/health").json() == {"ok": True}
