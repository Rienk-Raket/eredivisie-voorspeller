"""Haalt gegevens op bij de gratis bronnen en maakt clubnamen gelijk."""
import csv
import datetime as dt
import io
import re
import time
from pathlib import Path
from zoneinfo import ZoneInfo

import requests

from .clubs import club
from .model import odds_kansen

EERSTE_SEIZOEN = 2017      # 2017 = seizoen 2017/18
CO_UK = "https://www.football-data.co.uk"
ORG = "https://api.football-data.org/v4/competitions/DED"
ODDS = "https://api.the-odds-api.com/v4/sports/soccer_netherlands_eredivisie/odds"

# Kolommen die geen bookmaker zijn: hoogste, gemiddelde en de beurs van Betfair
GEEN_BOOKMAKER = {"Max", "Avg", "BbMx", "BbAv", "BFE"}


class BronFout(Exception):
    pass


def seizoen_van(datum):
    """Een seizoen heet naar het jaar waarin het begint; de grens is 1 juli."""
    return datum.year if datum.month >= 7 else datum.year - 1


def seizoen_tekst(jaar):
    return f"{jaar}/{(jaar + 1) % 100:02d}"


def haal(url, kop=None, params=None, pogingen=3):
    """Download met een paar pogingen. In fouten staat nooit een sleutel."""
    for poging in range(pogingen):
        try:
            r = requests.get(url, headers=kop, params=params, timeout=30)
        except requests.RequestException as fout:
            reden = type(fout).__name__
        else:
            if r.status_code == 200:
                return r
            reden = f"status {r.status_code}"
            if r.status_code in (401, 403, 404, 422):
                break                         # opnieuw proberen helpt hier niet
        if poging + 1 < pogingen:
            time.sleep(5 * (poging + 1))
    raise BronFout(f"Ophalen mislukt ({reden}): {url}")


def _datum(tekst):
    for vorm in ("%d/%m/%Y", "%d/%m/%y"):
        try:
            return dt.datetime.strptime(tekst, vorm).date()
        except ValueError:
            pass
    raise BronFout(f"Onleesbare datum '{tekst}' bij football-data.co.uk")


def lees_csv(tekst, seizoen):
    """Zet een bestand van football-data.co.uk om naar onze wedstrijden."""
    rijen = csv.DictReader(io.StringIO(tekst.lstrip("\ufeff")))
    kolommen = rijen.fieldnames or []
    # Openings-odds van losse bookmakers: B365H/B365D/B365A enzovoort.
    # Slot-odds (B365CH) laten we weg: die bestaan pas vlak voor de aftrap.
    merken = [k[:-1] for k in kolommen if re.fullmatch(r"[A-Za-z0-9]+H", k)
              and k[:-1] + "D" in kolommen and k[:-1] + "A" in kolommen]
    merken = [m for m in merken if m not in GEEN_BOOKMAKER and m not in ("FT", "HT")
              and not (m.endswith("C") and m[:-1] in merken)]
    duels = []
    for r in rijen:
        if not r.get("HomeTeam") or r.get("FTHG") in (None, ""):
            continue
        odds = []
        for m in merken:
            try:
                odds.append([float(r[m + s]) for s in "HDA"])
            except (TypeError, ValueError):
                pass
        duels.append({
            "datum": _datum(r["Date"]), "seizoen": seizoen,
            "thuis": club(r["HomeTeam"], "football-data.co.uk"),
            "uit": club(r["AwayTeam"], "football-data.co.uk"),
            "dg": int(r["FTHG"]), "ug": int(r["FTAG"]), "odds": odds,
            "rust": (int(r["HTHG"]), int(r["HTAG"])) if r.get("HTHG") and r.get("HTAG") else None,
        })
    return duels


def haal_historie(tot_seizoen, map_cache=None):
    """Alle uitslagen vanaf EERSTE_SEIZOEN. Oude seizoenen komen zo mogelijk uit map_cache."""
    duels = []
    for s in range(EERSTE_SEIZOEN, tot_seizoen + 1):
        code = f"{s % 100:02d}{(s + 1) % 100:02d}"
        bestand = Path(map_cache) / f"{code}.csv" if map_cache else None
        if bestand and bestand.exists() and s < tot_seizoen:
            tekst = bestand.read_text(encoding="utf-8")
        else:
            try:
                r = haal(f"{CO_UK}/mmz4281/{code}/N1.csv")
            except BronFout:
                if s == tot_seizoen:          # nieuw seizoen staat er soms nog niet
                    print(f"Let op: seizoen {seizoen_tekst(s)} staat nog niet bij football-data.co.uk")
                    continue
                raise
            tekst = r.content.decode("utf-8-sig", errors="replace")
            if bestand:
                bestand.parent.mkdir(parents=True, exist_ok=True)
                bestand.write_text(tekst, encoding="utf-8", newline="")
        duels += lees_csv(tekst, s)
    return duels


def _tijd(tekst):
    return dt.datetime.fromisoformat(tekst.replace("Z", "+00:00"))


def haal_programma(sleutel):
    """Programma, uitslagen en stand van football-data.org."""
    kop = {"X-Auth-Token": sleutel}
    return lees_programma(haal(f"{ORG}/matches", kop).json(), haal(f"{ORG}/standings", kop).json())


def lees_programma(wedstrijden, standen):
    duels, logos = [], {}
    for m in wedstrijden["matches"]:
        if m.get("stage") not in (None, "REGULAR_SEASON"):
            continue                          # play-offs horen niet bij de competitie
        t, u = (club(m[k]["name"], "football-data.org") for k in ("homeTeam", "awayTeam"))
        eind = m["score"]["fullTime"] if m["status"] in ("FINISHED", "AWARDED") else {}
        rust = m["score"].get("halfTime") or {}
        duels.append({
            "rust": (rust["home"], rust["away"]) if eind and None not in (rust.get("home"), rust.get("away")) else None,
            "thuis": t, "uit": u, "aftrap": _tijd(m["utcDate"]), "status": m["status"],
            "ronde": m.get("matchday"), "dg": eind.get("home"), "ug": eind.get("away"),
        })
        for naam, k in ((t, "homeTeam"), (u, "awayTeam")):
            logos[naam] = m[k].get("crest")
    if not duels:
        raise BronFout("football-data.org gaf geen wedstrijden")
    tabel = next((s["table"] for s in standen["standings"] if s["type"] == "TOTAL"), [])
    stand = [{
        "plek": r["position"], "club": club(r["team"]["name"], "football-data.org"),
        "gespeeld": r["playedGames"], "winst": r["won"], "gelijk": r["draw"], "verlies": r["lost"],
        "voor": r["goalsFor"], "tegen": r["goalsAgainst"], "saldo": r["goalDifference"],
        "punten": r["points"],
    } for r in tabel]
    seizoen = seizoen_van(min(d["aftrap"] for d in duels).date())
    return {"seizoen": seizoen, "duels": duels, "stand": stand, "logos": logos}


def haal_odds(sleutel):
    """Precies één aanroep (geen herhaling, want elke aanroep kost tegoed)."""
    r = haal(ODDS, {"x-api-key": sleutel},
             {"regions": "eu", "markets": "h2h", "oddsFormat": "decimal"}, pogingen=1)
    print("The Odds API: nog", r.headers.get("x-requests-remaining", "?"), "aanroepen over deze maand")
    return r.json()


def kort_odds(antwoord):
    """Bewaar per duel alleen de namen, de aftrap en de kansen (mediaan van de bookmakers)."""
    kort = []
    for e in antwoord:
        setjes = []
        for b in e.get("bookmakers", []):
            for m in b.get("markets", []):
                if m["key"] == "h2h":
                    prijs = {o["name"]: o["price"] for o in m["outcomes"]}
                    setjes.append([prijs.get(n) for n in (e["home_team"], "Draw", e["away_team"])])
        p = odds_kansen(setjes)
        if p is not None:
            kort.append({"thuis": e["home_team"], "uit": e["away_team"],
                         "aftrap": e["commence_time"], "kansen": [round(float(x), 5) for x in p]})
    return kort


def lees_odds(kort):
    """Geeft {(thuis, uit): kansen} met onze eigen clubnamen."""
    return {(club(e["thuis"], "The Odds API"), club(e["uit"], "The Odds API")): e["kansen"] for e in kort}


def haal_speeldata():
    """Reserve zonder sleutel: football-data.co.uk noemt soms de eerstvolgende speelronde."""
    tekst = haal(f"{CO_UK}/fixtures.csv").content.decode("utf-8-sig", errors="replace")
    data = {}
    for r in csv.DictReader(io.StringIO(tekst)):
        if r.get("Div") == "N1":
            tijd = dt.datetime.combine(_datum(r["Date"]), dt.time.fromisoformat(r.get("Time") or "12:00"),
                                       ZoneInfo("Europe/London")).astimezone(dt.timezone.utc)
            data[(club(r["HomeTeam"], "football-data.co.uk"), club(r["AwayTeam"], "football-data.co.uk"))] = tijd
    return data
