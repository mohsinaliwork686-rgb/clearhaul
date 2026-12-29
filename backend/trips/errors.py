class TripError(Exception):
    """Something the person can act on. The message is shown to them as it is."""

    status = 400


class NoRoute(TripError):
    status = 422


class ServiceUnavailable(TripError):
    status = 503

    def __init__(self, message: str, retry_after: int | None = None):
        super().__init__(message)
        self.retry_after = retry_after  # seconds; the page counts down and tries again
