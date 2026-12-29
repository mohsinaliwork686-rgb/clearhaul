"""Stand-ins for TomTom and Open-Meteo, so the tests need no network and no key."""

import time
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from django.core.cache import cache

HOUR = 3600


@pytest.fixture(autouse=True)
def fresh(settings):
    settings.TOMTOM_API_KEY = "secret-test-key"
    cache.clear()


@pytest.fixture
def departs():
    """Tomorrow at 08:00 in Denver, as the form sends it: local time without a zone."""
    return (datetime.now(UTC) + timedelta(days=1)).replace(
        hour=8, minute=0, second=0, microsecond=0, tzinfo=None
    )


def tomtom_route(departs, points, hours, miles, road="I-80"):
    seconds = round(hours * HOUR)
    leaves = departs.replace(tzinfo=None)
    return {
        "summary": {
            "lengthInMeters": miles * 1609.344,
            "travelTimeInSeconds": seconds,
            "departureTime": f"{leaves.isoformat()}-07:00",
            "arrivalTime": f"{(leaves + timedelta(seconds=seconds)).isoformat()}-07:00",
        },
        "legs": [{"points": [{"latitude": lat, "longitude": lon} for lat, lon in points]}],
        "progress": [
            {"pointIndex": 0, "distanceInMeters": 0},  # TomTom leaves the time out at the start
            {
                "pointIndex": len(points) - 1,
                "travelTimeInSeconds": seconds,
                "distanceInMeters": miles * 1609.344,
            },
        ],
        "sections": [
            {
                "sectionType": "IMPORTANT_ROAD_STRETCH",
                "importantRoadStretchIndex": 0,
                "startPointIndex": 0,
                "roadNumbers": [{"text": road}],
            }
        ],
    }


class FakeServices:
    """Answers httpx.get. Tests change `routes` and `weather_at` to set the scene."""

    def __init__(self, departs):
        self.calls = []
        self.weather_status = 200
        self.weather_headers = {}
        self.routes = [
            tomtom_route(departs, [(41.0, -105.0), (41.0, -109.0)], 4, 210, "I-80"),
            tomtom_route(
                departs, [(41.0, -105.0), (40.0, -107.0), (41.0, -109.0)], 5, 250, "US-40"
            ),
            tomtom_route(
                departs, [(41.0, -105.0), (42.5, -107.0), (41.0, -109.0)], 6, 290, "US-26"
            ),
        ]

    def weather_at(self, lat, lon, unix):
        """wind mph, gust mph, rain in/hr, snow in/hr"""
        return 5, 9, 0, 0

    def get(self, url, params=None, timeout=None):
        self.calls.append((url, params))
        request = httpx.Request("GET", url)
        if "tomtom" in url:
            return httpx.Response(200, json={"routes": self.routes}, request=request)
        if self.weather_status != 200:
            return httpx.Response(
                self.weather_status, headers=self.weather_headers, json={}, request=request
            )
        return httpx.Response(200, json=self._forecasts(params), request=request)

    def _forecasts(self, params):
        start = int(time.time()) // HOUR * HOUR - 6 * HOUR
        times = [start + n * HOUR for n in range(24 * params["forecast_days"])]
        places = zip(params["latitude"].split(","), params["longitude"].split(","), strict=True)
        answer = []
        for lat, lon in places:
            rows = [self.weather_at(float(lat), float(lon), t) for t in times]
            wind, gust, rain, snow = (list(column) for column in zip(*rows, strict=True))
            answer.append(
                {
                    "utc_offset_seconds": -7 * HOUR,
                    "hourly": {
                        "time": times,
                        "wind_speed_10m": wind,
                        "wind_gusts_10m": gust,
                        "rain": rain,
                        "snowfall": snow,
                    },
                }
            )
        return answer


@pytest.fixture
def services(monkeypatch, departs):
    fake = FakeServices(departs)
    monkeypatch.setattr(httpx, "get", fake.get)
    return fake
