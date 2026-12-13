# Traffic

Andrew's Cardiff and Newport traffic app: speed cameras and mobile van sites, live accidents and congestion,
and push alerts with sound for problems on the daily route. A plain web app (no build step) that works on iPhone from the home screen, styled like Fulltime.

- **Now**: live accidents, closures and heavy traffic, with planned roadworks underneath.
- **Cameras**: GoSafe fixed, average-speed, red-light and mobile van sites. Filter by type, search, or sort by nearest.
- **Map**: everything on one map.
- **Settings**: choose Apple Maps, Google Maps or Waze for directions, and see how alerts are set up.

## How it updates (free)
- `.github/workflows/cameras.yml` refreshes `data/cameras.json` from the GoSafe camera map five times a day.
- `.github/workflows/traffic.yml` refreshes `data/incidents.json` every 30 minutes from 5am to 10pm (Traffic Wales feeds, plus TomTom when a key is set),
  Push alerts (ntfy) for the route and work area are sent by a separate private repository, so the route never appears here.
- Optional secret `TOMTOM_KEY`: a free TomTom key adds local-road incidents.

## Add more areas
Add an entry to `config/areas.json` with the GoSafe region name(s) and a bounding box.
