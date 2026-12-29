import httpx
import pytest

from trips import places

TOWNS = [
    ("Springfield", "Illinois", 114_000, "PPLA"),
    ("Springfield", "Missouri", 169_000, "PPLA2"),
    ("Springfield Airport", "Missouri", None, "AIRP"),
]


@pytest.fixture
def asked(monkeypatch):
    urls = []

    def get(url, params=None, timeout=None):
        urls.append(url)
        if "tomtom" in url:
            hit = {
                "address": {"freeformAddress": "1 Main St, Denver, CO"},
                "position": {"lat": 39.7, "lon": -105.0},
                "info": {"timeZone": {"ianaId": "America/Denver"}},
            }
            body = {"results": [hit]}
        else:
            body = {
                "results": [
                    {
                        "name": name,
                        "admin1": state,
                        "population": people,
                        "feature_code": kind,
                        "latitude": 37.2,
                        "longitude": -93.3,
                        "timezone": "America/Chicago",
                    }
                    for name, state, people, kind in TOWNS
                ]
            }
        return httpx.Response(200, json=body, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx, "get", get)
    return urls


def labels(text):
    return [p["label"] for p in places.search(text)]


def test_the_biggest_town_comes_first_and_airports_are_left_out(asked):
    assert labels("Springfield") == ["Springfield, MO", "Springfield, IL"]


@pytest.mark.parametrize("text", ["Springfield, IL", "springfield, il", "Springfield,Illinois"])
def test_the_state_narrows_it_down(asked, text):
    assert labels(text) == ["Springfield, IL"]


def test_numbers_mean_an_address(asked):
    assert labels("1 Main St Denver") == ["1 Main St, Denver, CO"]
    assert len(asked) == 1 and "tomtom" in asked[0]


def test_answers_are_kept(asked):
    labels("Springfield")
    labels("  springfield ")
    assert len(asked) == 1


def test_one_letter_asks_nothing(asked):
    assert places.search("S") == []
    assert asked == []
