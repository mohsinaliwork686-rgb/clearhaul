"""Finding places by name: cities from Open-Meteo, street addresses from TomTom."""

import logging
from urllib.parse import quote

import httpx
from django.conf import settings
from django.core.cache import cache

from .errors import ServiceUnavailable

log = logging.getLogger(__name__)

CITIES = "https://geocoding-api.open-meteo.com/v1/search"
ADDRESSES = "https://api.tomtom.com/search/2/geocode/{query}.json"
DAY = 24 * 3600

# fmt: off
STATES = {
    "AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California",
    "CO": "Colorado", "CT": "Connecticut", "DE": "Delaware", "DC": "District of Columbia",
    "FL": "Florida", "GA": "Georgia", "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois",
    "IN": "Indiana", "IA": "Iowa", "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana",
    "ME": "Maine", "MD": "Maryland", "MA": "Massachusetts", "MI": "Michigan", "MN": "Minnesota",
    "MS": "Mississippi", "MO": "Missouri", "MT": "Montana", "NE": "Nebraska", "NV": "Nevada",
    "NH": "New Hampshire", "NJ": "New Jersey", "NM": "New Mexico", "NY": "New York",
    "NC": "North Carolina", "ND": "North Dakota", "OH": "Ohio", "OK": "Oklahoma", "OR": "Oregon",
    "PA": "Pennsylvania", "RI": "Rhode Island", "SC": "South Carolina", "SD": "South Dakota",
    "TN": "Tennessee", "TX": "Texas", "UT": "Utah", "VT": "Vermont", "VA": "Virginia",
    "WA": "Washington", "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming",
}
# fmt: on
SHORT = {name: short for short, name in STATES.items()}


def search(text: str) -> list[dict]:
    query = " ".join(text.split())
    if len(query) < 2:
        return []
    key = "places:" + quote(query.lower())
    if (kept := cache.get(key)) is not None:
        return kept
    try:
        # A number means a street address or a ZIP code.
        found = [] if any(ch.isdigit() for ch in query) else _cities(query)
        found = found or _addresses(query)
    except httpx.HTTPError as error:
        log.warning("Place search failed: %s", type(error).__name__)
        raise ServiceUnavailable("The place search isn't available right now.") from None
    cache.set(key, found, DAY)
    return found


def _cities(query: str) -> list[dict]:
    name, _, state = (part.strip() for part in query.partition(","))
    answer = httpx.get(CITIES, params={"name": name, "count": 20, "countryCode": "US"}, timeout=10)
    answer.raise_for_status()
    towns = [
        t
        for t in answer.json().get("results", [])
        if t.get("feature_code", "").startswith("PPL") and t.get("admin1") in SHORT
    ]
    if state:
        towns = [
            t
            for t in towns
            if SHORT[t["admin1"]] == state.upper() or t["admin1"].lower().startswith(state.lower())
        ]
    towns.sort(key=lambda t: -(t.get("population") or 0))
    return [
        {
            "label": f"{t['name']}, {SHORT[t['admin1']]}",
            "lat": round(t["latitude"], 5),
            "lon": round(t["longitude"], 5),
            "timezone": t["timezone"],
        }
        for t in towns[:6]
    ]


def _addresses(query: str) -> list[dict]:
    params = {"key": settings.TOMTOM_API_KEY, "countrySet": "US", "limit": 6, "timeZone": "iana"}
    answer = httpx.get(ADDRESSES.format(query=quote(query, safe="")), params=params, timeout=10)
    answer.raise_for_status()
    return [
        {
            "label": hit["address"]["freeformAddress"],
            "lat": round(hit["position"]["lat"], 5),
            "lon": round(hit["position"]["lon"], 5),
            "timezone": hit.get("info", {}).get("timeZone", {}).get("ianaId"),
        }
        for hit in answer.json().get("results", [])
    ]
