"""Bloc membership, hand-maintained. ISO3 codes. Run via build_all.py or alone
(alone it does not filter to the model country set).

Convention: `members` includes suspended members; `suspended` is the subset
that is currently suspended. Members that are not in countries.json are
removed from `members`/`suspended` and listed in `notInModel`.
"""
from common import OUT, dump

AS_OF = "2026-11-22"

BLOCS = [
    {
        "id": "eu", "name": "European Union",
        "members": "AUT BEL BGR HRV CYP CZE DNK EST FIN FRA DEU GRC HUN IRL ITA LVA LTU LUX MLT NLD POL PRT ROU SVK SVN ESP SWE",
        "suspended": "",
        "source": "https://european-union.europa.eu/principles-countries-history/eu-countries_en",
    },
    {
        "id": "nato", "name": "NATO",
        "members": "ALB BEL BGR CAN HRV CZE DNK EST FIN FRA DEU GRC HUN ISL ITA LVA LTU LUX MNE NLD MKD NOR POL PRT ROU SVK SVN ESP SWE TUR GBR USA",
        "suspended": "",
        "source": "https://www.nato.int/cps/en/natohq/nato_countries.htm",
    },
    {
        "id": "asean", "name": "ASEAN",
        # Timor-Leste became the 11th member on 2025-10-26 (47th ASEAN Summit, Kuala Lumpur).
        "members": "BRN KHM IDN LAO MYS MMR PHL SGP THA VNM TLS",
        "suspended": "",
        "source": "https://asean.org/member-states/",
    },
    {
        "id": "brics", "name": "BRICS",
        # Ten full members (Indonesia joined January 2025). Saudi Arabia is listed
        # as a member on some BRICS pages but has not formally confirmed joining,
        # so it is left out. Partner countries are not members.
        "members": "BRA RUS IND CHN ZAF EGY ETH IRN ARE IDN",
        "suspended": "",
        "source": "https://infobrics.org/",
        "note": "Ten full members; Saudi Arabia (status disputed) and partner countries excluded.",
    },
    {
        "id": "au", "name": "African Union",
        # 55 member states including the Sahrawi Republic (ESH). Suspended as of the
        # AU summit of February 2026: Burkina Faso, Mali, Niger, Sudan, Madagascar,
        # Guinea-Bissau (Gabon and Guinea were readmitted in 2025).
        "members": ("DZA AGO BEN BWA BFA BDI CPV CMR CAF TCD COM COG COD CIV DJI EGY GNQ ERI SWZ ETH GAB GMB GHA GIN GNB "
                    "KEN LSO LBR LBY MDG MWI MLI MRT MUS MAR MOZ NAM NER NGA RWA ESH STP SEN SYC SLE SOM ZAF SSD SDN TZA "
                    "TGO TUN UGA ZMB ZWE"),
        "suspended": "BFA MLI NER SDN MDG GNB",
        "source": "https://au.int/en/member_states/countryprofiles2",
        "note": "Suspension list from ISS reporting on the February 2026 summit: https://issafrica.org/pscreport/psc-insights/au-summit-2026-security-realities-amid-reform-and-justice-pursuits",
    },
    {
        "id": "mercosur", "name": "Mercosur",
        # Full members. Venezuela suspended since 2016/2017; Bolivia full member since 2024-07.
        "members": "ARG BRA PRY URY BOL VEN",
        "suspended": "VEN",
        "source": "https://www.mercosur.int/en/about-mercosur/mercosur-countries/",
    },
    {
        "id": "gcc", "name": "Gulf Cooperation Council",
        "members": "BHR KWT OMN QAT SAU ARE",
        "suspended": "",
        "source": "https://www.gcc-sg.org/en/AboutUs/MemberStates/Pages/default.aspx",
    },
]

EXPECTED = {"eu": 27, "nato": 32, "asean": 11, "brics": 10, "au": 55, "mercosur": 6, "gcc": 6}


def build(model_ids=None):
    """Return the blocs.json structure, filtered to model_ids when given."""
    out = []
    for b in BLOCS:
        members, susp = b["members"].split(), b["suspended"].split()
        assert len(members) == len(set(members)) == EXPECTED[b["id"]], (b["id"], len(members))
        assert set(susp) <= set(members)
        entry = {"id": b["id"], "name": b["name"], "members": [], "suspended": [],
                 "asOf": AS_OF, "source": b["source"]}
        if "note" in b:
            entry["note"] = b["note"]
        missing = []
        for m in sorted(members):
            if model_ids is None or m in model_ids:
                entry["members"].append(m)
                if m in susp:
                    entry["suspended"].append(m)
            else:
                missing.append(m)
        entry["notInModel"] = missing
        entry["officialMemberCount"] = len(members)
        out.append(entry)
    return {"blocs": out}


if __name__ == "__main__":
    dump(OUT / "blocs.json", build(), compact=False)
