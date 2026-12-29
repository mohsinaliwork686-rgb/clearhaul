"""A route as a line: where is mile 120, and when does the truck get there?"""

import math
from bisect import bisect_left, bisect_right
from collections.abc import Sequence
from dataclasses import dataclass

EARTH_RADIUS_MILES = 3958.8
METERS_PER_MILE = 1609.344

Point = tuple[float, float]  # latitude, longitude


def miles_between(a: Point, b: Point) -> float:
    lat1, lat2 = math.radians(a[0]), math.radians(b[0])
    half_lat = (lat2 - lat1) / 2
    half_lon = math.radians(b[1] - a[1]) / 2
    h = math.sin(half_lat) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(half_lon) ** 2
    return 2 * EARTH_RADIUS_MILES * math.asin(min(1.0, math.sqrt(h)))


def interpolate(x: float, xs: Sequence[float], ys: Sequence[float]) -> float:
    """Straight line between the two known values around x; the end values outside the range."""
    if x <= xs[0]:
        return ys[0]
    if x >= xs[-1]:
        return ys[-1]
    i = bisect_right(xs, x)
    x0, x1 = xs[i - 1], xs[i]
    share = (x - x0) / (x1 - x0)
    return ys[i - 1] + share * (ys[i] - ys[i - 1])


@dataclass(frozen=True)
class Track:
    points: list[Point]
    miles: list[float]  # distance from the start to each point
    clock_miles: list[float]  # where the driving time is known...
    clock_seconds: list[float]  # ...and how long it takes to get there

    @classmethod
    def build(
        cls, points: list[Point], clock_miles: list[float], clock_seconds: list[float]
    ) -> "Track":
        miles = [0.0]
        for a, b in zip(points, points[1:], strict=False):
            miles.append(miles[-1] + miles_between(a, b))
        # Straight lines between points come out a little shorter than the road, so stretch them
        # to the length the routing service gives.
        stretch = clock_miles[-1] / miles[-1] if miles[-1] else 1.0
        return cls(points, [m * stretch for m in miles], clock_miles, clock_seconds)

    @property
    def length(self) -> float:
        return self.miles[-1]

    @property
    def duration(self) -> float:
        return self.clock_seconds[-1]

    def position(self, mile: float) -> Point:
        i = min(max(bisect_right(self.miles, mile), 1), len(self.points) - 1)
        m0, m1 = self.miles[i - 1], self.miles[i]
        share = 0.0 if m1 == m0 else min(max((mile - m0) / (m1 - m0), 0.0), 1.0)
        (lat0, lon0), (lat1, lon1) = self.points[i - 1], self.points[i]
        return lat0 + share * (lat1 - lat0), lon0 + share * (lon1 - lon0)

    def seconds_at(self, mile: float) -> float:
        return interpolate(mile, self.clock_miles, self.clock_seconds)

    def checkpoints(self, every: float) -> list[float]:
        """Miles to sample: the start, every step, and the destination."""
        marks = [n * every for n in range(int(self.length // every) + 1)]
        # A last step just before the destination would sample nearly the same place twice.
        if len(marks) > 1 and self.length - marks[-1] < every * 0.1:
            marks.pop()
        return [*marks, self.length]

    def slice(self, start: float, end: float) -> list[Point]:
        first, last = bisect_right(self.miles, start), bisect_left(self.miles, end)
        return [self.position(start), *self.points[first:last], self.position(end)]


def simplify(points: list[Point], tolerance: float) -> list[Point]:
    """Douglas-Peucker: drop points that change the shape by less than the tolerance, in degrees."""
    if len(points) < 3:
        return points
    keep = {0, len(points) - 1}
    stack = [(0, len(points) - 1)]
    while stack:
        first, last = stack.pop()
        (y0, x0), (y1, x1) = points[first], points[last]
        squeeze = math.cos(math.radians(y0))  # a degree of longitude is shorter up north
        dx, dy = (x1 - x0) * squeeze, y1 - y0
        length = math.hypot(dx, dy)
        worst, at = 0.0, first
        for i in range(first + 1, last):
            px, py = (points[i][1] - x0) * squeeze, points[i][0] - y0
            away = abs(px * dy - py * dx) / length if length else math.hypot(px, py)
            if away > worst:
                worst, at = away, i
        if worst > tolerance:
            keep.add(at)
            stack += [(first, at), (at, last)]
    return [points[i] for i in sorted(keep)]
