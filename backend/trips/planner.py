"""Puts a trip together: routes, checkpoints, weather at arrival time, risk and the best route."""

import time
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from .errors import TripError
from .ranking import explain, measure, rank, stretches, whole_miles
from .risk import Assessment, Risk, Weather, assess
from .routing import Route, find_routes, sides
from .track import Point, simplify
from .weather import Forecast, get_forecasts, share

# Open-Meteo's free service allows 600 places a minute. A plan stays under this many, which leaves
# room for the heatmap. Only long trips at 10 miles come near it.
MAX_PLACES = 390
GRACE_SECONDS = 15 * 60  # leaving "now" shouldn't fail because the form was open for a while
MAX_DAYS_AHEAD = 14

PASSED = "The departure time has already passed. Pick a later one."


@dataclass(frozen=True)
class Checkpoint:
    mile: float
    place: Point
    arrives: float  # unix time
    utc_offset: int
    weather: Weather
    assessment: Assessment


def plan_trip(
    origin: Point, destination: Point, departs: datetime, load_lb: float, every: int
) -> dict:
    _check_departure(departs)
    routes = find_routes(origin, destination, departs, load_lb)
    if routes[0].departs.timestamp() < time.time() - GRACE_SECONDS:
        raise TripError(PASSED)
    last_arrival = max(r.departs.timestamp() + r.track.duration for r in routes)

    marks = [r.track.checkpoints(every) for r in routes]
    places = [[_spot(r, m) for m in ms] for r, ms in zip(routes, marks, strict=True)]
    shared = share([p for ps in places for p in ps], MAX_PLACES)
    found = get_forecasts(shared.values(), last_arrival)
    forecasts = {place: found[source] for place, source in shared.items()}

    checkpoints = [
        _checkpoints(route, ms, ps, forecasts, load_lb)
        for route, ms, ps in zip(routes, marks, places, strict=True)
    ]
    exposures = [
        measure(ms, [c.assessment.risk for c in cs], route.track.duration / 3600)
        for route, ms, cs in zip(routes, marks, checkpoints, strict=True)
    ]
    order = rank(exposures)
    side = sides(routes)
    best = order[0]
    safe = exposures[best].miles[Risk.NO_TRAVEL] == 0

    return {
        "departs": routes[0].departs.isoformat(),
        "departs_unix": int(routes[0].departs.timestamp()),
        "every": every,
        "load_lb": load_lb,
        "recommended": f"route-{best + 1}" if safe else None,
        "reason": explain(exposures[best], [exposures[i] for i in order[1:]])
        if safe
        else "Every route has a stretch where the rules say no travel at that hour. "
        "Try another departure time.",
        "routes": [
            _route(i, place, routes[i], side[i], marks[i], checkpoints[i], exposures[i])
            for place, i in enumerate(order, start=1)
        ],
    }


def _check_departure(departs: datetime) -> None:
    """Catch the obvious cases before asking for routes.

    The time is local and its zone isn't known yet, so read it as the last zone to reach it
    (Pacific) for "passed" and the first one (Eastern) for "too far ahead".
    """
    now = datetime.now(UTC).replace(tzinfo=None)
    if departs + timedelta(hours=8) < now - timedelta(seconds=GRACE_SECONDS):
        raise TripError(PASSED)
    if departs + timedelta(hours=4) > now + timedelta(days=MAX_DAYS_AHEAD):
        raise TripError(
            f"Pick a departure in the next {MAX_DAYS_AHEAD} days, where a forecast exists."
        )


def _spot(route: Route, mile: float) -> Point:
    lat, lon = route.track.position(mile)
    return round(lat, 4), round(lon, 4)  # about 30 feet


def _checkpoints(
    route: Route,
    marks: list[float],
    places: list[Point],
    forecasts: dict[Point, Forecast],
    load_lb: float,
) -> list[Checkpoint]:
    start = route.departs.timestamp()
    result = []
    for mile, place in zip(marks, places, strict=True):
        forecast = forecasts[place]
        arrives = start + route.track.seconds_at(mile)
        weather = forecast.at(arrives)
        result.append(
            Checkpoint(mile, place, arrives, forecast.utc_offset, weather, assess(weather, load_lb))
        )
    return result


def _route(i, place, route, side, marks, checkpoints, exposure) -> dict:
    track = route.track
    # About one screen pixel when the whole route is in view, so it looks the same and loads fast.
    tolerance = min(max(track.length / 69 / 4000, 0.0005), 0.004)
    return {
        "id": f"route-{i + 1}",
        "rank": place,
        "roads": route.roads or [f"Route {place}"],
        "side": side,
        "miles": round(track.length, 1),
        "seconds": round(track.duration),
        "arrives": route.arrives.isoformat(),
        "worst": exposure.worst,
        "average_risk": round(exposure.average, 2),
        "risk_miles": [whole_miles(exposure.miles[risk]) for risk in Risk],
        "stretches": [
            {
                "from_mile": round(start, 1),
                "to_mile": round(end, 1),
                "risk": risk,
                "line": [
                    [round(lon, 5), round(lat, 5)]
                    for lat, lon in simplify(track.slice(start, end), tolerance)
                ],
            }
            for start, end, risk in stretches(marks, [c.assessment.risk for c in checkpoints])
        ],
        "checkpoints": [
            {
                "mile": round(c.mile, 1),
                "lat": round(c.place[0], 5),
                "lon": round(c.place[1], 5),
                "arrives_unix": round(c.arrives),
                "utc_offset": c.utc_offset,
                "wind_mph": c.weather.wind_mph,
                "gust_mph": c.weather.gust_mph,
                "rain_in_hr": c.weather.rain_in_hr,
                "snow_in_hr": c.weather.snow_in_hr,
                "risk": c.assessment.risk,
                "cause": c.assessment.cause,
                "load_rule": c.assessment.load_rule,
            }
            for c in checkpoints
        ],
    }
