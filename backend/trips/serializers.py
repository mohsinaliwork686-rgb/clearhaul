from django.utils import timezone
from rest_framework import serializers

# Lower 48 states, with a little room. The rules are in miles, pounds and inches, and the
# address search only covers the US.
SOUTH, NORTH, WEST, EAST = 24.0, 50.0, -125.5, -66.0
MAX_LOAD_LB = 80_000
STEPS = [10, 25, 50]  # miles between checkpoints


class PlaceField(serializers.Serializer):
    lat = serializers.FloatField(min_value=SOUTH, max_value=NORTH)
    lon = serializers.FloatField(min_value=WEST, max_value=EAST)

    default_error_messages = {"invalid": "Pick a place from the list."}


class LocalTimeField(serializers.DateTimeField):
    """The time on the clock at the origin. A zone or offset would make it ambiguous."""

    default_error_messages = {"zone": "Send the origin's local time, without a time zone."}

    def enforce_timezone(self, value):
        if timezone.is_aware(value):
            self.fail("zone")
        return value


class PlanRequest(serializers.Serializer):
    origin = PlaceField()
    destination = PlaceField()
    departs = LocalTimeField()
    load_lb = serializers.FloatField(min_value=0, max_value=MAX_LOAD_LB)
    every = serializers.ChoiceField(choices=STEPS, default=25)

    def validate(self, data):
        if data["origin"] == data["destination"]:
            raise serializers.ValidationError("The origin and the destination are the same place.")
        return data


class CorridorRequest(serializers.Serializer):
    """The lines of a plan's routes, as the page already has them."""

    lines = serializers.ListField(
        child=serializers.ListField(
            child=serializers.ListField(child=serializers.FloatField(), min_length=2, max_length=2),
            min_length=2,
            max_length=2000,
        ),
        min_length=1,
        max_length=3,
    )
    departs_unix = serializers.IntegerField(min_value=0)
    load_lb = serializers.FloatField(min_value=0, max_value=MAX_LOAD_LB)

    def validate_lines(self, lines):
        for lat, lon in (point for line in lines for point in line):
            if not (SOUTH - 1 <= lat <= NORTH + 5 and WEST - 1 <= lon <= EAST + 1):
                raise serializers.ValidationError("The route leaves the area this app covers.")
        return [[(lat, lon) for lat, lon in line] for line in lines]
