# Flood AI Lab activation

Status: implemented routes; live acceptance pending. Navigation exposure does not imply service availability.

## Staging only

- Verify the staging Worker binds the staging D1 database, not production, and apply approved pending migrations before testing.
- Keep FLOOD_LAB_ENABLED disabled until provider rights and staging configuration are confirmed.
- Set FLOOD_WEATHER_MODE=commercial with OPEN_METEO_API_KEY stored as a Worker secret when commercial rights are required. Use noncommercial only when the actual use qualifies under provider terms.
- Set FLOOD_LAB_ENABLED=true in staging only after these checks. Verify the configured Flood model and provider credentials; do not commit secrets.

## Acceptance checklist

- Confirm menu navigation and responsive layout.
- Verify unauthenticated requests are rejected and disabled feature returns 503.
- Exercise authenticated POST /api/flood/weather, /api/flood/hydrology, /api/flood/live-data, /api/flood/analyze and /api/flood/follow-up with staging test accounts.
- Check quota, ownership isolation, audit persistence, error handling and provider failure behavior.
- Confirm hydrology sample coverage is clearly labeled, satellite links do not imply downloaded imagery, and AI analysis is not an official warning.
- Record actual results and failures. No production activation, migration or deployment without owner approval.
