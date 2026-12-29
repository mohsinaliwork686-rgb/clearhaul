import pytest

from trips.track import Track, miles_between, simplify


def straight(length=100.0, hours=2.0):
    """A road straight north, with the first half driven twice as fast as the second."""
    points = [(40.0, -100.0), (40.5, -100.0), (41.0, -100.0)]
    seconds = hours * 3600
    return Track.build(points, [0, length / 2, length], [0, seconds / 3, seconds])


def test_miles_between_chicago_and_denver():
    assert miles_between((41.88, -87.63), (39.74, -104.99)) == pytest.approx(919, abs=3)


def test_the_track_is_as_long_as_the_routing_service_says():
    assert straight(length=80).length == pytest.approx(80)


def test_position_is_measured_along_the_road():
    assert straight().position(25) == pytest.approx((40.25, -100.0), abs=1e-6)
    assert straight().position(0) == (40.0, -100.0)
    assert straight().position(100) == (41.0, -100.0)


def test_arrival_time_follows_the_road_speeds_not_an_average():
    track = straight()
    assert track.seconds_at(50) == pytest.approx(2400)  # an average speed would say 3600
    assert track.seconds_at(75) == pytest.approx(4800)
    assert track.seconds_at(100) == track.duration == 7200


@pytest.mark.parametrize(
    ("length", "every", "marks"),
    [
        (100, 25, [0, 25, 50, 75, 100]),
        (110, 25, [0, 25, 50, 75, 100, 110]),
        (101, 25, [0, 25, 50, 75, 101]),  # 100 and 101 would be the same place twice
        (8, 10, [0, 8]),
        (60, 50, [0, 50, 60]),
    ],
)
def test_checkpoints_cover_the_whole_trip(length, every, marks):
    assert straight(length=length).checkpoints(every) == pytest.approx(marks)


def test_slices_join_up():
    track = straight()
    first, second = track.slice(0, 40), track.slice(40, 100)
    assert first[-1] == second[0]
    assert (40.5, -100.0) in second


def test_simplify_keeps_the_corner_and_drops_the_rest():
    line = [(40, -100), (40.5, -100), (41, -100), (41, -99.5), (41, -99)]
    assert simplify(line, 0.001) == [(40, -100), (41, -100), (41, -99)]
