import pytest

from trips.corridor import FINEST, MAX_CELLS, _cells

SHORT = [[(41.0, -105.0), (41.0, -106.5)]]
COAST_TO_COAST = [
    [(34.0, -118.2), (35.2, -101.8), (40.7, -74.0)],
    [(34.0, -118.2), (39.7, -105.0), (41.9, -87.6), (40.7, -74.0)],
    [(34.0, -118.2), (32.8, -96.8), (33.7, -84.4), (40.7, -74.0)],
]


def test_a_short_trip_gets_the_finest_grid():
    grid, cells = _cells(SHORT)
    assert grid == FINEST
    assert {row for row, _ in cells} == {163, 164, 165}, "the road and one cell on each side"


@pytest.mark.parametrize("lines", [SHORT, COAST_TO_COAST])
def test_the_grid_fits_the_limit_and_covers_every_road(lines):
    grid, cells = _cells(lines)
    assert len(cells) <= MAX_CELLS
    for line in lines:
        for lat, lon in line:
            assert (round(lat / grid), round(lon / grid)) in set(cells)


def test_a_long_trip_uses_most_of_what_is_allowed():
    _, cells = _cells(COAST_TO_COAST)
    assert len(cells) > MAX_CELLS * 0.8
