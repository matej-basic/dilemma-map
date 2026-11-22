# Data pipeline

Builds the static JSON in `public/data/` from BACI, World Bank and Natural Earth.

## Run

```
uv venv .venv && uv pip install --python .venv/bin/python -r scripts/requirements.txt
cd scripts && ../.venv/bin/python build_all.py     # everything
../.venv/bin/python validate_data.py               # contract checks, exit 1 on failure
```

Needs `node`/`npx` (mapshaper 0.6.103 is fetched by npx for the TopoJSON step). Downloads are cached in
`data/raw/` (gitignored): BACI zip about 800 MB, Natural Earth zips about 6 MB. The first run takes a few
minutes (BACI download plus streaming 11 million rows); later runs only re-stream the CSV (about a minute).
Individual stages run alone: `build_trade.py`, `build_gdp.py`, `build_geo.py`, `build_blocs.py`.
Year, release and nomenclature are constants in `common.py` (BACI HS17, release V202601, year 2024).

Outputs: `countries.json`, `trade.json`, `borders.json`, `blocs.json`, `world.json`, `SOURCES.md` in
`public/data/`, and `scripts/dropped_countries.md`.

`world.json` contains all Natural Earth shapes except Antarctica and Siachen; the property `inModel`
marks the ones in `countries.json`, the rest are meant as grey background.

## Licences

- CEPII BACI: Etalab Open Licence 2.0 (page states "Etalab 2.0", linking
  https://www.etalab.gouv.fr/wp-content/uploads/2018/11/open-licence.pdf). Source page:
  https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37. The licence text
  (https://github.com/etalab/licence-ouverte/blob/master/open-licence.md) grants the right "to share,
  disseminate, redistribute, publish" and to "adapt, modify ... in order to create derived information",
  commercial or not, subject to acknowledging the source and the date of the last update. So publishing country-pair aggregates
  is allowed with attribution: CEPII, BACI release 202601 (22 January 2026), plus the Gaulier and Zignago (2010)
  reference. The credit must not suggest endorsement by CEPII. Text is in `public/data/SOURCES.md`.
  Caveat: the BACI page itself says nothing more than "Etalab 2.0"; a CEPII terms-of-use page was not found.
- World Bank WDI: CC BY 4.0 (https://datacatalog.worldbank.org/public-licenses: datasets are licensed under
  "Creative Commons Attribution 4.0 International"; users must "give appropriate credit" and indicate changes).
- Natural Earth: public domain (https://www.naturalearthdata.com/about/terms-of-use/: "in the public domain",
  crediting "unnecessary"). Credited anyway.
