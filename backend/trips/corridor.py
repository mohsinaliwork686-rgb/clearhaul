"""The weather around the routes for the 48 hours after departure, for the heatmap."""

import math
from collections.abc import Iterator, Sequence

from .risk import assess, level_starts
from .track import Point
from .weather import get_forecasts

HOURS = 48
MAX_CELLS = 200  # with a plan's 390 places this stays under Open-Meteo's 600 a minute
FINEST = 0.25  # degrees, about 17 miles


def corridor_weather(lines: Sequence[Sequence[Point]], departs_unix: int, load_lb: float) -> dict:
    """Hourly weather on a regular grid that covers the roads and one cell to each side."""
    grid, cells = _cells(lines)
    places = {cell: (round(cell[0] * grid, 4), round(cell[1] * grid, 4)) for cell in cells}
    forecasts = get_forecasts(places.values(), departs_unix + HOURS * 3600)

    result = []
    for cell in cells:
        hourly = [forecasts[places[cell]].at(departs_unix + h * 3600) for h in range(HOURS + 1)]
        result.append(
            {
                "row": cell[0],
                "col": cell[1],
                "wind": [round(w.wind_mph, 1) for w in hourly],
                "rain": [round(w.rain_in_hr, 3) for w in hourly],
                "snow": [round(w.snow_in_hr, 2) for w in hourly],
                "risk": [assess(w, load_lb).risk for w in hourly],
            }
        )
    return {
        "grid": grid,
        "departs_unix": departs_unix,
        "hours": HOURS,
        "level_starts": level_starts(load_lb),
        "cells": result,
    }


def _cells(lines: Sequence[Sequence[Point]]) -> tuple[float, list[tuple[int, int]]]:
    """The finest grid that keeps the number of places within the limit."""
    grid = FINEST
    while True:
        on_road = {
            (round(lat / grid), round(lon / grid))
            for line in lines
            for lat, lon in _walk(line, grid / 2)
        }
        beside = ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1))
        cells = {(row + i, col + j) for row, col in on_road for i, j in beside}
        while holes := _holes(cells):
            cells |= holes
        if len(cells) <= MAX_CELLS:
            return grid, sorted(cells)
        grid = round(grid * 1.08, 4)


def _holes(cells: set[tuple[int, int]]) -> set[tuple[int, int]]:
    """Narrow gaps between two routes, which would look like missing weather on the map."""
    sides = ((1, 0), (-1, 0), (0, 1), (0, -1))
    beside = {(row + i, col + j) for row, col in cells for i, j in sides} - cells
    return {
        (row, col) for row, col in beside if sum((row + i, col + j) in cells for i, j in sides) >= 3
    }


def _walk(line: Sequence[Point], step: float) -> Iterator[Point]:
    """Points along the line that are never further apart than the step, in degrees."""
    for (lat0, lon0), (lat1, lon1) in _pairs(line):
        parts = max(math.ceil(max(abs(lat1 - lat0), abs(lon1 - lon0)) / step), 1)
        for n in range(parts + 1):
            yield lat0 + (lat1 - lat0) * n / parts, lon0 + (lon1 - lon0) * n / parts


def _pairs(line: Sequence[Point]) -> Iterator[tuple[Point, Point]]:
    return zip(line, line[1:], strict=False)
