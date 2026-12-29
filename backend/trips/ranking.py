"""Which route is best, in the order the brief gives."""

from collections.abc import Sequence
from dataclasses import dataclass

from .risk import Risk


@dataclass(frozen=True)
class Exposure:
    """How much of a route is spent at each risk level."""

    miles: dict[Risk, float]
    average: float  # 0 (all Low) to 4 (all No Travel), weighted by miles
    worst: Risk
    hours: float


def measure(marks: Sequence[float], risks: Sequence[Risk], hours: float) -> Exposure:
    """Every checkpoint speaks for the road nearest to it, half the way to its neighbours."""
    miles = dict.fromkeys(Risk, 0.0)
    for start, end, risk in stretches(marks, risks):
        miles[risk] += end - start
    total = sum(miles.values()) or 1.0
    return Exposure(
        miles=miles,
        average=sum(risk * m for risk, m in miles.items()) / total,
        worst=max(risks),
        hours=hours,
    )


def stretches(marks: Sequence[float], risks: Sequence[Risk]) -> list[tuple[float, float, Risk]]:
    """Join neighbouring checkpoints with the same risk into (from mile, to mile, risk)."""
    joined: list[tuple[float, float, Risk]] = []
    for i, risk in enumerate(risks):
        start = marks[0] if i == 0 else (marks[i - 1] + marks[i]) / 2
        end = marks[-1] if i == len(marks) - 1 else (marks[i] + marks[i + 1]) / 2
        if joined and joined[-1][2] == risk:
            joined[-1] = (joined[-1][0], end, risk)
        else:
            joined.append((start, end, risk))
    return joined


def whole_miles(miles: float) -> int:
    """Rounded, but a short stretch never disappears: 0.3 miles is 1, not 0."""
    return max(round(miles), 1) if miles > 0 else 0


def rank(routes: Sequence[Exposure]) -> list[int]:
    """Best first: fewest Severe miles, fewest High miles, lowest average risk, shortest time.

    The brief doesn't rank No Travel miles, so they go in front of Severe. The values are the ones
    on the page, so the order can be checked by reading the cards.
    """

    def score(i: int) -> tuple:
        route = routes[i]
        return (
            whole_miles(route.miles[Risk.NO_TRAVEL]),
            whole_miles(route.miles[Risk.SEVERE]),
            whole_miles(route.miles[Risk.HIGH]),
            round(route.average, 2),
            route.hours,
        )

    return sorted(range(len(routes)), key=score)


def explain(best: Exposure, others: Sequence[Exposure]) -> str:
    """Name the first rule that separated the best route from the runner-up."""
    if not others:
        return "The only truck route found for this trip."
    second = others[0]
    fastest = min([best, *others], key=lambda r: r.hours)
    if best is fastest:
        time = "It is also the fastest."
    else:
        time = f"It takes {duration_text(best.hours - fastest.hours)} longer than the fastest."

    for risk in (Risk.NO_TRAVEL, Risk.SEVERE, Risk.HIGH):
        ours, theirs = whole_miles(best.miles[risk]), whole_miles(second.miles[risk])
        if ours != theirs:
            return f"Fewest {risk.label} miles: {ours}, and {theirs} on the next best. {time}"
    if round(best.average, 2) != round(second.average, 2):
        return (
            f"No route has fewer Severe or High miles, and this one has the lowest average risk: "
            f"{best.average:.2f}, and {second.average:.2f} on the next best. {time}"
        )
    return "The weather risk is the same as on the next best route, and this one is faster."


def duration_text(hours: float) -> str:
    h, m = divmod(round(hours * 60), 60)
    return " ".join(p for p in (f"{h} h" if h else "", f"{m} min" if m or not h else "") if p)
