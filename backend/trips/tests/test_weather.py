import time

import pytest

from trips.errors import ServiceUnavailable, TripError
from trips.weather import Forecast, get_forecasts

HOUR = 3600


def forecast():
    return Forecast(
        times=[0, HOUR, 2 * HOUR],
        wind=[10, 20, 40],
        gust=[15, 30, 60],
        rain=[0.0, 0.1, 0.6],
        snow=[0.0, 1.0, 2.0],
        utc_offset=0,
    )


def test_wind_is_read_between_the_hours():
    assert forecast().at(0.5 * HOUR).wind_mph == 15
    assert forecast().at(HOUR).wind_mph == 20


def test_rain_and_snow_come_from_the_hour_that_is_under_way():
    """The value stamped 02:00 is what fell from 01:00 to 02:00, so 01:20 belongs to it."""
    assert forecast().at(1.33 * HOUR).rain_in_hr == 0.6
    assert forecast().at(0.99 * HOUR).snow_in_hr == 1.0


def test_no_guessing_past_the_end():
    with pytest.raises(TripError, match="doesn't reach"):
        forecast().at(2 * HOUR + 1)


def test_the_same_place_is_asked_for_once(services):
    until = time.time() + 5 * HOUR
    get_forecasts([(41.0, -105.0), (41.0, -105.0), (42.0, -105.0)], until)
    get_forecasts([(41.0, -105.0)], until)
    assert [params["latitude"] for _, params in services.calls] == ["41.0,42.0"]


def test_a_longer_trip_asks_again(services):
    get_forecasts([(41.0, -105.0)], time.time() + 5 * HOUR)
    get_forecasts([(41.0, -105.0)], time.time() + 100 * HOUR)
    assert len(services.calls) == 2


def test_the_limit_says_when_to_try_again(services):
    services.weather_status = 429
    with pytest.raises(ServiceUnavailable) as error:
        get_forecasts([(41.0, -105.0)], time.time() + HOUR)
    assert 1 <= error.value.retry_after <= 62


def test_too_far_ahead():
    with pytest.raises(TripError, match="doesn't reach"):
        get_forecasts([(41.0, -105.0)], time.time() + 20 * 24 * HOUR)
