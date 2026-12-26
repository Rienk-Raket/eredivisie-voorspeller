"""Kleuren per club voor de achtergrond van de widget en de webapp.

Eerste kleur: de hoofdkleur, zo donker dat witte tekst leesbaar blijft.
Tweede kleur: het lichte accent voor grote cijfers en stipjes.
Is de hoofdkleur geel of wit, dan is de achtergrond de andere clubkleur of een donkere tint.
"""
STANDAARD = ("#0B5D34", "#4ADE80")     # groen, ook voor "Alle clubs" en onbekende clubs

KLEUREN = {
    "ADO Den Haag": ("#0A5A2C", "#FDE047"),
    "Ajax": ("#94102A", "#FFC2C8"),
    "Almere City": ("#7D1220", "#FFC2C8"),
    "AZ": ("#A01420", "#FFD0D0"),
    "Cambuur": ("#123C8C", "#FDE047"),
    "De Graafschap": ("#0F4C99", "#BFDBFE"),
    "FC Dordrecht": ("#0A5A3A", "#86EFAC"),
    "FC Emmen": ("#96142A", "#FFC2C8"),
    "Excelsior": ("#4A0E16", "#FCA5A5"),
    "Feyenoord": ("#8A0F1C", "#FFD0D0"),
    "Fortuna Sittard": ("#0C5630", "#FDE047"),
    "Go Ahead Eagles": ("#94121F", "#FDE047"),
    "FC Groningen": STANDAARD,
    "Heerenveen": ("#164A9C", "#BFDBFE"),
    "Heracles": ("#33373D", "#E5E7EB"),
    "NAC Breda": ("#54450A", "#FDE047"),
    "NEC": ("#7E1420", "#86EFAC"),
    "PEC Zwolle": ("#0E4C94", "#BAE6FD"),
    "PSV": ("#A3121C", "#FFD0D0"),
    "RKC Waalwijk": ("#15408F", "#FDE047"),
    "Roda JC": ("#54450A", "#FDE047"),
    "Sparta": ("#90101E", "#FFC2C8"),
    "Telstar": ("#2B4058", "#E2E8F0"),
    "FC Twente": ("#9C0F22", "#FFC2C8"),
    "FC Utrecht": ("#981424", "#FFD0D0"),
    "Vitesse": ("#54450A", "#FDE047"),
    "FC Volendam": ("#8A3B06", "#FED7AA"),
    "VVV-Venlo": ("#54450A", "#FDE047"),
    "Willem II": ("#1C2F78", "#FCA5A5"),
}


def kleuren(club):
    """Kleuren voor het verloop van boven naar beneden (onderaan is het altijd zwart)."""
    boven, accent = KLEUREN.get(club, STANDAARD)
    midden = "#" + "".join(f"{round(int(boven[i:i + 2], 16) * 0.45):02X}" for i in (1, 3, 5))
    return {"boven": boven, "midden": midden, "accent": accent}
