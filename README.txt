WHERE WOULD YOU LAND? - a map experiment from a Nils Explains video
=====================================================================

The idea: move every person on Earth, at the same moment, to their exact opposite point on the planet (the
antipode): the place where a straight line from their home through the centre of the Earth comes out. Only people
move; houses and cities stay. This page lets anyone tap or search a place and see:

  - where they land: land or sea, the country or the sea's name;
  - at sea: how far it is to the nearest land, and whose land it is;
  - on land: the nearest town of 15,000+ people (up to 250 km);
  - who moves into their home: the people who lived around their opposite point in 2020;
  - their country (and city) drawn at the opposite point, mirrored north-south.

It is a model, not a census.

HOW IT IS WORKED OUT
- Opposite point: latitude -> -latitude, longitude -> longitude + 180 (on a sphere; the film used the same rule).
- Land, country, lake or sea: a grid of 0.05-degree squares (7200 x 3600; about 5.6 km at the equator). A square is
  land if its centre is inside a Natural Earth 1:10m country (minus large lakes); tiny islands smaller than four
  squares are kept as at least one square. Sea squares take the name of the IHO 1953 sea area they are in. Within a
  few km of a coast the answer can be wrong.
- Distance to land: great-circle distance to the nearest point on a Natural Earth country outline (coasts and land
  borders), with points about every 0.1 degree (~10 km) and at least one point on every island. A few km off at most.
- Who moves in: GHSL GHS-POP 2020 people per 0.25-degree square (1440 x 720; about 28 km by 28 km at the equator,
  narrower east-west towards the poles), the same grid the film's numbers come from. The page shows the people of the
  square around your opposite point; after the flip they all land in the square around your home.
- City outlines: GHSL Urban Centre Database R2024A, centres of 100,000+ people (2025), simplified 0.02 degree.
- Lights on the map: the same 0.25-degree grid as density, today or after the flip.

FILES (data/)
- meta.json         country and sea names, grid sizes, the people scale
- land.json         country outlines for drawing (simplified 0.02 deg; [x0, y0, dx, dy, ...] in 0.01 deg)
- where.bin.gz      the 0.05-degree grid; per row: uint16 run count, then (uint16 code, uint16 length) pairs;
                    code 1..N = country N (meta.countries), 1000+k = sea k (meta.seas), 2000 = lake
- coast.bin.gz      edge points: int16 lon*100 (all), int16 lat*100 (all), uint16 country code (all)
- people.bin.gz     uint16 per 0.25-degree cell, row 0 = 90 N, column 0 = 180 W:
                    people landing in the cell = 10^(v / 65535 * meta.people.lmax) - 1
- towns.json        GeoNames towns whose opposite point is near land
- cities.json       urban centre outlines
- lights-*.png      Web Mercator light layers

SOURCES AND LICENCES
- GHSL GHS-POP E2020 R2023A and Urban Centre Database R2024A: European Commission, Joint Research Centre, CC BY 4.0.
- Natural Earth 1:10m countries and lakes: public domain.
- IHO "Limits of Oceans and Seas" (1953) sea areas, via the European Environment Agency (Maratlas).
- GeoNames cities15000: CC BY 4.0.
- Leaflet 1.9.4: BSD-2-Clause (viewer/leaflet/LICENSE).
Country names follow Natural Earth and take no position on any border dispute.

PRIVACY
"Where I am" asks the browser for the location only when pressed. Everything is computed inside the page; nothing is
sent anywhere. The page loads nothing from other sites and sets no cookies.
