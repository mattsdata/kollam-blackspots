# Kollam black spot dashboard

Open `index.html` in a browser (double-click it). It needs internet only for the Leaflet map library and the optional street map tiles; the crash data and road network are in the folder.

## Files
- `index.html`, `app.js`: the dashboard.
- `crashes.js`: 18,786 Kollam crashes (2021–2025), one row per Crash ID, built from `Dedup_2021_2025.xlsx` (40,978 person rows, 18,866 crashes; 80 with GPS outside Kollam left out). No names or licence numbers are included.
- `roads.js`: trunk, primary, secondary and tertiary roads from Overture Maps release 2026-11-18 (OpenStreetMap, ODbL), and the Kollam district boundary (Census 2011).
- `data/kollam_crash_density_2021_2025.tif`: GeoTIFF for QGIS, EPSG:4326, about 100 m pixels. Band 1 CSI density (7 × fatal + 3 × grievous, ~150 m kernel), band 2 fatal + grievous crashes per pixel, band 3 people killed per pixel.

## Method in short
- Stretch: a 500 m stretch is approximated by a 250 m radius around crashes (no reliable chainage). Greedy: take the highest-scoring neighbourhood, remove its crashes, repeat.
- MoRTH: ≥ 5 fatal or grievous crashes, or ≥ 10 killed, in the last 3 calendar years (2023–2025). Applied to all roads by default; tick "National highways only" for the strict version.
- NATPAC CSI = 7 × fatal crashes + 3 × grievous crashes. Default priority cut-off CSI ≥ 60 (adjustable).
- Roadar index = CSI + weight × fatal/grievous crashes with each of Matts's factors (dark hours, over-speeding, wrong side/drunk/red light/phone, two-wheeler, pedestrian, head-on, no divider, single lane). Default cut-off 120.
- Risk outlook: Empirical Bayes smoothing of fatal + grievous crashes on 500 m road cells, with a backtest (fit 2021–2023, test 2024–2025). A method sketch, not a forecast.

The full write-up is in the Method tab of the dashboard. Built 24 Nov 2026.
