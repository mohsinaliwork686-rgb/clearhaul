"""Truck routes from TomTom."""

import logging
import math
from dataclasses import dataclass
from datetime import datetime

import httpx
from django.conf import settings
from django.core.cache import cache

from .errors import NoRoute, ServiceUnavailable, TripError
from .track import METERS_PER_MILE, Point, Track, miles_between

log = logging.getLogger(__name__)

URL = "https://api.tomtom.com/routing/1/calculateRoute/{places}/json"
WANTED = 3
EMPTY_TRUCK_LB = 35_000  # tractor and empty trailer; TomTom wants the weight of the whole truck
KG_PER_LB = 0.45359237
KEEP_SECONDS = 10 * 60
SAME_ROAD = 0.85  # two routes sharing more than this much road are one option, not two


@dataclass(frozen=True)
class Route:
    track: Track
    departs: datetime
    arrives: datetime
    roads: tuple[str, ...]  # the main road numbers, to tell the routes apart by name


def find_routes(
    origin: Point, destination: Point, departs: datetime, load_lb: float
) -> list[Route]:
    """Up to three clearly different routes, the fastest first.

    `departs` is the local time at the origin; TomTom works out the time zone.
    """
    # Changing the sampling distance, or trying again after a busy minute, needs no new routes.
    key = f"routes:{origin}:{destination}:{departs.isoformat()}:{load_lb}".replace(" ", "")
    if kept := cache.get(key):
        return kept
    # Just enough alternatives: each extra one makes TomTom take a second or two longer.
    found = _ask([origin, destination], departs, load_lb, alternatives=WANTED - 1)
    if not found:
        raise NoRoute("No truck route was found between these places.")

    chosen = different_routes(found)
    if len(chosen) < WANTED:
        # Not enough real alternatives: ask again by way of a place off to each side.
        for side in _side_points(found[0].track):
            try:
                found += _ask([origin, side, destination], departs, load_lb, alternatives=0)
            except (TripError, httpx.HTTPError):
                continue
        chosen = different_routes(found)
    cache.set(key, chosen, KEEP_SECONDS)
    return chosen


def different_routes(routes: list[Route], wanted: int = WANTED) -> list[Route]:
    ordered = sorted(routes, key=lambda r: r.track.duration)
    chosen: list[Route] = []
    for route in ordered:
        if len(chosen) == wanted:
            break
        if all(shared_road(route.track, other.track) < SAME_ROAD for other in chosen):
            chosen.append(route)
    return chosen


def shared_road(a: Track, b: Track) -> float:
    """How much of the shorter route runs along the other one, from 0 to 1."""

    def cells(track: Track) -> set[tuple[int, int]]:
        steps = max(int(track.length), 1)
        places = (track.position(track.length * n / steps) for n in range(steps + 1))
        return {(round(lat * 20), round(lon * 20)) for lat, lon in places}

    first, second = cells(a), cells(b)
    return len(first & second) / min(len(first), len(second))


def sides(routes: list[Route]) -> list[str]:
    """Tells routes on the same main roads apart: "northern", "southern" and so on, or ""."""
    result = []
    for route in routes:
        same = [r for r in routes if r is not route and r.roads == route.roads]
        result.append(_side_of(route.track, [r.track for r in same]) if same else "")
    return result


def _side_of(track: Track, others: list[Track]) -> str:
    """Which way the track lies from the others, at the point where they are furthest apart."""

    def places(t: Track) -> list[Point]:
        return [t.position(t.length * n / 60) for n in range(61)]

    ours, theirs = places(track), [p for other in others for p in places(other)]
    pairs = [(p, min(theirs, key=lambda q: miles_between(p, q))) for p in ours]
    pairs += [(min(ours, key=lambda q: miles_between(p, q)), p) for p in theirs]
    here, there = max(pairs, key=lambda pair: miles_between(*pair))
    north = here[0] - there[0]
    east = (here[1] - there[1]) * math.cos(math.radians(here[0]))
    if abs(north) >= abs(east):
        return "northern" if north > 0 else "southern"
    return "eastern" if east > 0 else "western"


def _side_points(track: Track) -> list[Point]:
    start, end = track.points[0], track.points[-1]
    lat, lon = track.position(track.length / 2)
    direct = miles_between(start, end)
    squeeze = math.cos(math.radians(lat))
    dy, dx = end[0] - start[0], (end[1] - start[1]) * squeeze
    size = math.hypot(dx, dy) or 1.0
    away = max(direct * 0.12, 5) / 69  # miles to degrees
    return [
        (lat + sign * away * dx / size, lon - sign * away * dy / size / squeeze) for sign in (1, -1)
    ]


def _ask(places: list[Point], departs: datetime, load_lb: float, alternatives: int) -> list[Route]:
    if not settings.TOMTOM_API_KEY:
        raise ServiceUnavailable("Routing isn't set up on this server: the TomTom key is missing.")
    path = ":".join(f"{lat:.5f},{lon:.5f}" for lat, lon in places)
    params = {
        "key": settings.TOMTOM_API_KEY,
        "travelMode": "truck",
        "vehicleCommercial": "true",
        "vehicleWeight": round((load_lb + EMPTY_TRUCK_LB) * KG_PER_LB),
        "departAt": departs.isoformat(timespec="seconds"),
        "maxAlternatives": alternatives,
        "extendedRouteRepresentation": ["distance", "travelTime"],
        "sectionType": "importantRoadStretch",
    }
    try:
        answer = httpx.get(URL.format(places=path), params=params, timeout=30)
    except httpx.HTTPError as error:
        log.warning("TomTom didn't answer: %s", type(error).__name__)
        raise ServiceUnavailable("The routing service didn't answer. Please try again.") from None
    if answer.status_code == 400:
        raise _bad_request(answer)
    if answer.status_code == 429:
        raise ServiceUnavailable("The routing service is busy. Please try again in a few seconds.")
    if answer.is_error:
        log.warning("TomTom answered %s", answer.status_code)
        raise ServiceUnavailable("The routing service isn't available right now.")
    return [_read(route) for route in answer.json()["routes"]]


def _bad_request(answer: httpx.Response) -> TripError:
    try:
        code = answer.json()["detailedError"]["code"]
    except (ValueError, KeyError):
        code = ""
    log.info("TomTom refused the trip: %s", code)
    if code in {"NO_ROUTE_FOUND", "MAP_MATCHING_FAILURE", "CANNOT_RESTORE_BASEROUTE"}:
        return NoRoute("No truck route was found between these places.")
    return TripError("The routing service couldn't use this trip. Check the places and the time.")


def _read(route: dict) -> Route:
    points: list[Point] = []
    for leg in route["legs"]:
        for p in leg["points"]:
            point = (p["latitude"], p["longitude"])
            if not points or points[-1] != point:
                points.append(point)
    clock_miles, clock_seconds = [0.0], [0.0]
    for step in route["progress"]:
        mile = step["distanceInMeters"] / METERS_PER_MILE
        if mile > clock_miles[-1]:
            clock_miles.append(mile)
            clock_seconds.append(float(step["travelTimeInSeconds"]))
    summary = route["summary"]
    return Route(
        track=Track.build(points, clock_miles, clock_seconds),
        departs=datetime.fromisoformat(summary["departureTime"]),
        arrives=datetime.fromisoformat(summary["arrivalTime"]),
        roads=_main_roads(route.get("sections", [])),
    )


def _main_roads(sections: list[dict]) -> tuple[str, ...]:
    """The route's important stretches come numbered by importance. Keep two, in driving order."""
    stretches = [s for s in sections if s.get("sectionType") == "IMPORTANT_ROAD_STRETCH"]
    best: dict[str, int] = {}
    for stretch in sorted(stretches, key=lambda s: s.get("importantRoadStretchIndex", 99)):
        numbers = [n["text"] for n in stretch.get("roadNumbers", [])]
        name = numbers[0] if numbers else stretch.get("streetName", {}).get("text", "")
        name = name.replace("Interstate Highway ", "I-").replace("US Highway ", "US-")
        if name and name not in best and len(best) < 2:
            best[name] = stretch["startPointIndex"]
    return tuple(sorted(best, key=best.__getitem__))
