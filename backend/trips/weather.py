"""Hourly forecasts from Open-Meteo, for many places at once."""

import logging
import math
import time
from bisect import bisect_right
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

import httpx
from django.core.cache import cache

from .errors import ServiceUnavailable, TripError
from .risk import Weather
from .track import Point

log = logging.getLogger(__name__)

URL = "https://api.open-meteo.com/v1/forecast"
PER_REQUEST = 100
FORECAST_DAYS = 16
KEEP_SECONDS = 30 * 60
HOUR = 3600


@dataclass(frozen=True)
class Forecast:
    times: list[int]  # unix time of each hour
    wind: list[float]
    gust: list[float]
    rain: list[float]
    snow: list[float]
    utc_offset: int  # seconds, to show local time at the place

    def at(self, when: float) -> Weather:
        """The weather at a moment.

        Wind is given for the exact hour, so it is read between two hours. Rain and snow are the
        total of the hour that ends at the timestamp, so 14:20 belongs to the value stamped 15:00.
        """
        if not self.times[0] <= when <= self.times[-1]:
            raise TripError("The forecast doesn't reach that far ahead. Pick an earlier departure.")
        after = min(bisect_right(self.times, when), len(self.times) - 1)
        before = after - 1
        share = (when - self.times[before]) / HOUR
        return Weather(
            wind_mph=self.wind[before] + share * (self.wind[after] - self.wind[before]),
            gust_mph=self.gust[after],
            rain_in_hr=self.rain[after],
            snow_in_hr=self.snow[after],
        )


def snap(point: Point, grid: float) -> Point:
    return round(round(point[0] / grid) * grid, 4), round(round(point[1] / grid) * grid, 4)


def get_forecasts(places: Iterable[Point], until: float) -> dict[Point, Forecast]:
    """A forecast from today until the given time for every place."""
    days = math.ceil((until - time.time()) / 86400) + 2  # days are local, so leave room
    if days > FORECAST_DAYS + 1:
        raise TripError("The forecast doesn't reach that far ahead. Pick an earlier departure.")
    days = min(days, FORECAST_DAYS)

    unique = list(dict.fromkeys(places))
    keys = {place: f"forecast:{place[0]}:{place[1]}" for place in unique}
    kept = cache.get_many(keys.values())
    found = {p: f for p in unique if (f := kept.get(keys[p])) and f.times[-1] >= until}

    missing = [p for p in unique if p not in found]
    batches = [missing[i : i + PER_REQUEST] for i in range(0, len(missing), PER_REQUEST)]
    with ThreadPoolExecutor(max_workers=4) as pool:
        for batch, forecasts in zip(
            batches, pool.map(lambda b: _ask(b, days), batches), strict=True
        ):
            new = dict(zip(batch, forecasts, strict=True))
            cache.set_many({keys[p]: f for p, f in new.items()}, KEEP_SECONDS)
            found |= new
    return found


def _ask(places: list[Point], days: int) -> list[Forecast]:
    params = {
        "latitude": ",".join(str(lat) for lat, _ in places),
        "longitude": ",".join(str(lon) for _, lon in places),
        "hourly": "wind_speed_10m,wind_gusts_10m,rain,snowfall",
        "wind_speed_unit": "mph",
        "precipitation_unit": "inch",
        "timeformat": "unixtime",
        "timezone": "auto",
        "forecast_days": days,
    }
    for attempt in range(2):
        try:
            answer = httpx.get(URL, params=params, timeout=25)
        except httpx.HTTPError as error:
            log.warning("Open-Meteo didn't answer: %s", type(error).__name__)
            continue
        if answer.status_code == 429:
            log.warning("Open-Meteo limit reached")
            # The free limit is counted per clock minute.
            raise ServiceUnavailable(
                "The free weather service is at its limit for this minute.",
                retry_after=62 - int(time.time()) % 60,
            )
        if answer.is_success:
            body = answer.json()
            return [_read(place) for place in (body if isinstance(body, list) else [body])]
        log.warning("Open-Meteo answered %s on try %s", answer.status_code, attempt + 1)
    raise ServiceUnavailable("The weather service didn't answer. Please try again.")


def _read(place: dict) -> Forecast:
    hourly = place["hourly"]
    columns = [hourly[k] for k in ("wind_speed_10m", "wind_gusts_10m", "rain", "snowfall")]
    # The last hours of a long forecast can be empty. Stop there instead of calling them calm.
    end = next(
        (i for i, row in enumerate(zip(*columns, strict=True)) if None in row), len(hourly["time"])
    )
    if end < 2:
        raise ServiceUnavailable("The weather service has no forecast for part of this trip.")
    wind, gust, rain, snow = (column[:end] for column in columns)
    return Forecast(hourly["time"][:end], wind, gust, rain, snow, place["utc_offset_seconds"])
