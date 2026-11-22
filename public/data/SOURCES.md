# Data sources

Text for the site's credits page.

- Trade: CEPII BACI, release 202601 (HS 2017 nomenclature), year 2024. Gaulier, G. and Zignago, S. (2010), "BACI: International Trade Database at the Product-Level. The 1994-2007 Version", CEPII Working Paper N°2010-23. Original data from https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37, updated 22 January 2026. Licence: Etalab Open Licence 2.0. Values here are derived: exports in both directions summed per country pair, in thousand USD.
- GDP: World Bank, World Development Indicators, NY.GDP.MKTP.CD (GDP, current US$), 2024 where available, otherwise the latest earlier year (see `gdpYear`). Licence: CC BY 4.0. https://data.worldbank.org/indicator/NY.GDP.MKTP.CD
- Country shapes and land borders: Natural Earth, admin-0 countries, 1:50m for shapes (simplified further) and 1:10m for border pairs. Public domain. https://www.naturalearthdata.com/
- Blocs: membership lists compiled by hand from the official sites of each organisation (see `source` and `asOf` in blocs.json). Suspended members are listed in `suspended`.

Notes: Taiwan trade is BACI's "Other Asia, nes" (code 490). Kosovo and Western Sahara have no trade data and are drawn as background. Borders and names on the map follow Natural Earth and imply no political position.
