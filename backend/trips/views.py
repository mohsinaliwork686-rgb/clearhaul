from rest_framework.decorators import api_view, throttle_classes
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import exception_handler as default_handler

from . import places
from .corridor import corridor_weather
from .errors import TripError
from .planner import plan_trip
from .serializers import CorridorRequest, PlanRequest


class PlanLimit(AnonRateThrottle):
    scope = "plan"


class SearchLimit(AnonRateThrottle):
    scope = "search"


@api_view(["GET"])
@throttle_classes([])
def health(request):
    return Response({"ok": True})


@api_view(["GET"])
@throttle_classes([SearchLimit])
def search_places(request):
    return Response({"places": places.search(request.query_params.get("q", "")[:120])})


@api_view(["POST"])
@throttle_classes([PlanLimit])
def plan(request):
    trip = _checked(PlanRequest, request.data)
    return Response(
        plan_trip(
            origin=(trip["origin"]["lat"], trip["origin"]["lon"]),
            destination=(trip["destination"]["lat"], trip["destination"]["lon"]),
            departs=trip["departs"],
            load_lb=trip["load_lb"],
            every=int(trip["every"]),
        )
    )


@api_view(["POST"])
@throttle_classes([PlanLimit])
def corridor(request):
    asked = _checked(CorridorRequest, request.data)
    return Response(corridor_weather(**asked))


def _checked(serializer_class, data) -> dict:
    serializer = serializer_class(data=data)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data


def exception_handler(error, context):
    """Every error leaves as {"message": ..., "fields": ...}, so the page has one shape to read."""
    if isinstance(error, TripError):
        wait = getattr(error, "retry_after", None)
        return Response({"message": str(error), "retry_after": wait}, status=error.status)
    response = default_handler(error, context)
    if response is None:
        return None
    if response.status_code == 400 and isinstance(response.data, dict):
        general = response.data.get("non_field_errors") or response.data.get("detail")
        message = general[0] if isinstance(general, list) else general
        response.data = {
            "message": message or "Some of the trip details need another look.",
            "fields": sorted(k for k in response.data if k not in {"non_field_errors", "detail"}),
        }
    elif response.status_code == 429:
        response.data = {"message": "Too many requests. Please wait a moment and try again."}
    else:
        response.data = {"message": str(response.data.get("detail", "Something went wrong."))}
    return response
