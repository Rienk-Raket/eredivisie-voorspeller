"""Eén tabel met clubnamen. Elke bron schrijft namen anders; hier worden ze gelijk gemaakt.

Nieuwe naam? Zet hem in de lijst achter de juiste club. Hoofdletters, punten,
streepjes en accenten maken niet uit.
"""
import re
import unicodedata

# "naam in ons bestand": [alle andere schrijfwijzen]
CLUBS = {
    "ADO Den Haag": ["Den Haag", "ADO"],
    "Ajax": ["AFC Ajax", "Ajax Amsterdam"],
    "Almere City": ["Almere City FC"],
    "AZ": ["AZ Alkmaar"],
    "Cambuur": ["SC Cambuur", "SC Cambuur-Leeuwarden", "SC Cambuur Leeuwarden", "Cambuur Leeuwarden"],
    "De Graafschap": ["Graafschap", "BV De Graafschap"],
    "FC Dordrecht": ["Dordrecht"],
    "FC Emmen": ["Emmen"],
    "Excelsior": ["SBV Excelsior", "Excelsior Rotterdam"],
    "Feyenoord": ["Feyenoord Rotterdam"],
    "Fortuna Sittard": ["For Sittard", "Fortuna"],
    "Go Ahead Eagles": ["GA Eagles"],
    "FC Groningen": ["Groningen"],
    "Heerenveen": ["SC Heerenveen"],
    "Heracles": ["Heracles Almelo"],
    "FC Den Bosch": ["Den Bosch"],
    "MVV": ["MVV Maastricht"],
    "NAC Breda": ["NAC"],
    "RBC Roosendaal": ["Roosendaal", "RBC"],
    "NEC": ["Nijmegen", "NEC Nijmegen", "N.E.C."],
    "PEC Zwolle": ["Zwolle", "FC Zwolle"],
    "PSV": ["PSV Eindhoven"],
    "RKC Waalwijk": ["Waalwijk", "RKC"],
    "Roda JC": ["Roda", "Roda JC Kerkrade"],
    "Sparta": ["Sparta Rotterdam"],
    "Telstar": ["SC Telstar", "Telstar 1963"],
    "FC Twente": ["Twente", "FC Twente '65", "FC Twente Enschede", "Twente Enschede"],
    "FC Utrecht": ["Utrecht"],
    "Vitesse": ["Vitesse Arnhem", "SBV Vitesse"],
    "FC Volendam": ["Volendam"],
    "VVV-Venlo": ["VVV Venlo", "VVV"],
    "Willem II": ["Willem II Tilburg"],
}


class OnbekendeClub(Exception):
    """Een bron gebruikt een clubnaam die niet in de tabel staat."""


def _kaal(naam):
    zonder_accent = unicodedata.normalize("NFKD", naam).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]", "", zonder_accent.lower())


_ZOEK = {}
for _club, _namen in CLUBS.items():
    for _naam in [_club, *_namen]:
        if _ZOEK.setdefault(_kaal(_naam), _club) != _club:
            raise ValueError(f"Schrijfwijze '{_naam}' staat bij twee clubs in motor/clubs.py")


def club(naam, bron):
    """Geef de vaste clubnaam, of stop met een duidelijke fout."""
    gevonden = _ZOEK.get(_kaal(naam or ""))
    if not gevonden:
        raise OnbekendeClub(
            f"Onbekende clubnaam '{naam}' van bron {bron}. "
            "Voeg deze schrijfwijze toe aan de tabel CLUBS in motor/clubs.py."
        )
    return gevonden
