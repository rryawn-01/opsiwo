# OpSiWo

OpSiWo (opposite side of the world) finds the point on Earth directly opposite your current location, or opposite any place, address, or coordinates you type. Two linked maps show both points, with the nearest town, the local time, and the weather for each.

It is a static page with no server, build step, or API key.

- `geo.js`: geometry, coordinate reading, and wording.
- `app.js`: maps, data loading, and display.
- `towns.js` and `towns/`: coastal towns, and all towns in 5 degree cells loaded when needed, built by `tools/build_towns.py`.
- `tests/`: run with `node --test tests/*.test.js`.

Data: OpenStreetMap (maps) and Nominatim (place names), Open-Meteo (weather and time zones), GeoNames (towns, CC BY 4.0), Natural Earth (coastline used to build the town list). Leaflet 1.9.4 is included under its BSD 2-Clause licence.
