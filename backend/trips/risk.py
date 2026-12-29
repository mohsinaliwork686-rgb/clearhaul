"""Weather risk for a truck, from the thresholds and load rules in the brief.

Nothing here knows about Django, the map or the weather service, so every rule can be tested on
its own.
"""

from dataclasses import dataclass
from enum import IntEnum


class Risk(IntEnum):
    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    NO_TRAVEL = 4

    @property
    def label(self) -> str:
        return self.name.replace("_", " ").capitalize()


@dataclass(frozen=True)
class Weather:
    wind_mph: float
    gust_mph: float
    rain_in_hr: float
    snow_in_hr: float


@dataclass(frozen=True)
class Assessment:
    risk: Risk
    cause: str  # "wind", "rain", "snow" or "" when everything is low
    load_rule: bool  # True when the load made the wind risk worse


# Where Moderate, High and Severe start. The table leaves gaps (34 to 35 mph), so a level runs
# until the next one starts: 34.9 mph is still Moderate.
WIND_STARTS = (25, 35, 45)
RAIN_STARTS = (0.10, 0.25, 0.50)
SNOW_STARTS = (0.5, 1.0, 2.0)

WIND_NO_TRAVEL = 55  # at or above
RAIN_NO_TRAVEL = 1.00  # above
SNOW_NO_TRAVEL = 3.0  # above

HEAVY_LOAD_LB = 40_000  # above this, 35-44 mph is Severe
LOADED_LB = 30_000  # above this, 45-54 mph is No Travel


def _level(value: float, starts: tuple[float, float, float]) -> Risk:
    return Risk(sum(value >= start for start in starts))


def wind_risk(mph: float, load_lb: float = 0) -> Risk:
    if mph >= WIND_NO_TRAVEL:
        return Risk.NO_TRAVEL
    level = _level(mph, WIND_STARTS)
    if level == Risk.SEVERE and load_lb > LOADED_LB:
        return Risk.NO_TRAVEL
    if level == Risk.HIGH and load_lb > HEAVY_LOAD_LB:
        return Risk.SEVERE
    return level


def rain_risk(inches_per_hour: float) -> Risk:
    if inches_per_hour > RAIN_NO_TRAVEL:
        return Risk.NO_TRAVEL
    return _level(inches_per_hour, RAIN_STARTS)


def snow_risk(inches_per_hour: float) -> Risk:
    if inches_per_hour > SNOW_NO_TRAVEL:
        return Risk.NO_TRAVEL
    return _level(inches_per_hour, SNOW_STARTS)


def level_starts(load_lb: float) -> dict[str, tuple[float, ...]]:
    """Where Moderate, High, Severe and No Travel start, for the map's colours and legend.

    With a heavy load a level can end up empty: above 40,000 lb, High and Severe both start at 35.
    """
    moderate, high, severe = WIND_STARTS
    wind = (
        moderate,
        high,
        high if load_lb > HEAVY_LOAD_LB else severe,
        severe if load_lb > LOADED_LB else WIND_NO_TRAVEL,
    )
    return {
        "wind": wind,
        "rain": (*RAIN_STARTS, RAIN_NO_TRAVEL),
        "snow": (*SNOW_STARTS, SNOW_NO_TRAVEL),
    }


def assess(weather: Weather, load_lb: float) -> Assessment:
    """The worst of wind, rain and snow decides."""
    levels = {
        "wind": wind_risk(weather.wind_mph, load_lb),
        "rain": rain_risk(weather.rain_in_hr),
        "snow": snow_risk(weather.snow_in_hr),
    }
    cause = max(levels, key=levels.__getitem__)
    risk = levels[cause]
    return Assessment(
        risk=risk,
        cause=cause if risk > Risk.LOW else "",
        load_rule=cause == "wind" and risk > wind_risk(weather.wind_mph),
    )
