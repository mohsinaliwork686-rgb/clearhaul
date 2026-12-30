# Clearhaul

Clearhaul helps a truck driver pick the safest route. It compares three truck routes by the weather
each stretch will have **when the truck gets there**, using the load weight and the risk rules from
the brief, and recommends one with the reason.

**Live: [clearhaul-psi.vercel.app](https://clearhaul-psi.vercel.app)**

![A trip from Sacramento to Salt Lake City that avoids the snow on Donner Pass](docs/screenshot.png)

## What it does

- Finds three clearly different truck routes with TomTom, for the weight of the loaded truck.
- Checks wind, rain and snow every 10, 25 or 50 miles at the truck's arrival time there.
- Rates each checkpoint from Low to No travel and ranks the routes in the order the brief gives.
- Shows routes, checkpoints, arrival times, risk levels and summaries on the map.
- Shows the weather around the routes for the 48 hours after departure, with a slider and a play
  button. You can switch between overall risk, wind, rain and snow.

## Run it on your computer

You need Python 3.12, Node 22 and a free [TomTom key](https://developer.tomtom.com/) (no card).
Open-Meteo and OpenFreeMap need no key.

```bash
cp .env.example .env            # put the TomTom key in it
python3.12 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/python backend/manage.py runserver
```

```bash
cd web && npm install && npm run dev   # in a second terminal, then open http://localhost:5173
```

Tests need no key and no network:

```bash
.venv/bin/pytest
cd web && npm test
```

## How it works

```
form ── POST /api/plan ──────► routes (TomTom) ► checkpoints ► arrival times
                               ► forecast at those times (Open-Meteo) ► risk ► ranking
map  ── POST /api/corridor ──► 48 hourly forecasts on a grid around the routes
```

| File | Job |
| --- | --- |
| [`backend/trips/risk.py`](backend/trips/risk.py) | The threshold table and the load rules |
| [`backend/trips/ranking.py`](backend/trips/ranking.py) | Miles per risk level, the ranking and the reason |
| [`backend/trips/track.py`](backend/trips/track.py) | Where the truck is at a mile, and when |
| [`backend/trips/routing.py`](backend/trips/routing.py) | TomTom, and what counts as a different route |
| [`backend/trips/weather.py`](backend/trips/weather.py) | Open-Meteo, and which forecast hour counts |
| [`backend/trips/planner.py`](backend/trips/planner.py) | Puts a plan together |
| [`backend/trips/corridor.py`](backend/trips/corridor.py) | The grid for the heatmap |
| [`web/src/map/heat.ts`](web/src/map/heat.ts) | Draws the heatmap for any moment between two hours |

There is no database: a plan is worked out from live data and nothing about the user is stored.

**The heatmap.** A map library's own heatmap layer shows how many points are close together, not how
strong the wind is. So the page draws the picture itself: every pixel blends the four grid places
around it, and the hour before with the hour after. All 48 hours load once, so moving the slider
needs no request, and one frame takes about 5 ms on an ordinary laptop.

## Decisions where the brief leaves room

| Question | Decision |
| --- | --- |
| The table has gaps (34 to 35 mph) and shared limits (0.25 in/hr is in two columns) | A level runs until the next one starts, and a shared limit counts as the higher level. 34.9 mph is Moderate, 0.25 in/hr is High. The page shows the same number that was rated. |
| Wind or gusts? | The rules use the steady wind. Gusts are shown next to it but don't change the risk. |
| Several kinds of weather at once | The worst one decides. |
| How many miles does a checkpoint stand for? | The road that is closer to it than to any other checkpoint. |
| Average risk | Low 0, Moderate 1, High 2, Severe 3, No travel 4, weighted by miles. |
| No travel isn't in the ranking list | A route with No travel miles always comes after one without. If every route has some, the app recommends none and suggests another departure. |
| Balance of risk and time | The brief's order is followed as it is, so time only decides when the risk is equal. When the safest route is much slower, the reason says by how much. |
| Arrival times | TomTom's truck travel time for that departure. Breaks and rest periods are not added. |
| Weight sent to TomTom | The load plus 35,000 lb for the tractor and an empty trailer. |
| Three routes that are nearly the same | Two routes that share 85% of the road count as one. If fewer than three are left, the app asks for a route by way of a place to each side. When a trip really has fewer, it says so. |

## Limits

- It covers the lower 48 states, and departures up to 14 days ahead.
- Open-Meteo's free service allows 600 places a minute and 5,000 an hour, which is about 15 trips an
  hour. Very long trips share forecasts
  between neighbouring checkpoints and get a wider heatmap grid, so one trip always fits. After several trips in the same
  minute the page counts down and tries again by itself; for a longer wait it says how long.
- TomTom plans for a general truck by weight. Height, length and hazardous cargo aren't asked for.
- The heatmap is the wide picture: 17 to 100 miles between its places, depending on the trip. The risk
  of a route always comes from the forecast at the checkpoint itself.
- It is a planning aid. It doesn't know about closed roads or chain rules.

## Hosting

Both parts run on Vercel from one repository: [`vercel.json`](vercel.json) sends `/api` to Django and
everything else to the page. The only setting is the environment variable `TOMTOM_API_KEY`.

## Credits

Routes and addresses by [TomTom](https://developer.tomtom.com/), weather and city search by
[Open-Meteo](https://open-meteo.com/) (CC BY 4.0), map by [OpenFreeMap](https://openfreemap.org/) with
data from OpenStreetMap.
