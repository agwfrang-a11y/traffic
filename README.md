# Traffic

Andrew's Cardiff and Newport traffic app: speed cameras and mobile van sites, live accidents and congestion,
and push alerts with sound for problems on the daily route. A plain web app (no build step) that works on iPhone from the home screen, styled like Fulltime.

- **Now**: live accidents, closures and heavy traffic, with planned roadworks underneath.
- **Cameras**: GoSafe fixed, average-speed, red-light and mobile van sites. Filter by type, search, or sort by nearest.
- **Map**: everything on one map.
- **Settings**: choose Apple Maps, Google Maps or Waze for directions, and see how alerts are set up.

## How it updates (free)
- `.github/workflows/cameras.yml` refreshes `data/cameras.json` from the GoSafe camera map twice a day.
- `.github/workflows/traffic.yml` refreshes `data/incidents.json` hourly on weekdays (Traffic Wales feeds, plus TomTom when a key is set),
  then sends ntfy push alerts for anything new on the route or work area, and a morning check just after 6am.

## Private settings (repository secrets, never in the code)
- `ROUTE_CONFIG`: the route legs, time windows and work-area postcode sectors, as JSON.
- `NTFY_TOPIC`: the private ntfy topic the alerts go to.
- `TOMTOM_KEY`: optional free TomTom key for local-road incidents.
- Variable `APP_URL`: the GitHub Pages address, so tapping an alert opens the app.

## Add more areas
Add an entry to `config/areas.json` with the GoSafe region name(s) and a bounding box.
