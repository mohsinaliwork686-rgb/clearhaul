import time

import pytest

from trips.errors import ServiceUnavailable, TripError
from trips.weather import Forecast, get_forecasts, share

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
    assert 1 <= error.value.retry_after <= 63


@pytest.mark.parametrize(
    ("header", "retry_after", "message"),
    [("20", 21, "this minute"), ("1108", None, "19 minutes"), ("40000", None, "12 hours")],
)
def test_a_long_wait_is_said_and_not_counted_down(services, header, retry_after, message):
    services.weather_status, services.weather_headers = 429, {"Retry-After": header}
    with pytest.raises(ServiceUnavailable, match=message) as error:
        get_forecasts([(41.0, -105.0)], time.time() + HOUR)
    assert error.value.retry_after == retry_after


def test_too_far_ahead():
    with pytest.raises(TripError, match="doesn't reach"):
        get_forecasts([(41.0, -105.0)], time.time() + 20 * 24 * HOUR)


def test_every_place_has_its_own_forecast_while_they_fit():
    places = [(41.0, -105.0), (41.001, -105.0), (42.0, -105.0)]
    assert share(places, limit=3) == {place: place for place in places}


def test_neighbours_share_when_there_are_too_many():
    near, beside, far = (41.0, -105.0), (41.001, -105.0), (42.0, -105.0)
    assert share([near, beside, far], limit=2) == {near: near, beside: near, far: far}


def test_a_coast_to_coast_trip_fits_the_limit():
    places = [(round(34 + n * 0.007, 4), round(-118 + n * 0.05, 4)) for n in range(860)]
    shared = share(places, limit=390)
    assert set(shared) == set(places)
    assert len(set(shared.values())) <= 390
