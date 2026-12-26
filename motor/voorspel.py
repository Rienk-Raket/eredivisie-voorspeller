"""Dagelijkse taak: maakt docs/voorspellingen.json.

Starten:  python -m motor.voorspel
Sleutels komen uit de omgeving: FOOTBALL_DATA_ORG_KEY en ODDS_API_KEY.
Zonder sleutels werkt het script ook, maar dan ontbreken speeldata en odds.
"""
import datetime as dt
import json
import os
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np

from . import archief as arch
from . import bronnen, model, seizoen, terugtest, weetjes
from .kleuren import kleuren

WORTEL = Path(__file__).resolve().parent.parent
NL = ZoneInfo("Europe/Amsterdam")
UITSLAGEN = ("thuis", "gelijk", "uit")


def lees_json(pad, anders):
    return json.loads(pad.read_text(encoding="utf-8")) if pad.exists() else anders


def schrijf_json(pad, inhoud, compact=False):
    """Schrijf eerst naast het bestand en wissel dan om, zodat er nooit een half bestand staat."""
    pad.parent.mkdir(parents=True, exist_ok=True)
    tijdelijk = pad.with_suffix(".tmp")
    vorm = {"separators": (",", ":")} if compact else {"indent": 1}
    tijdelijk.write_text(json.dumps(inhoud, ensure_ascii=False, allow_nan=False, **vorm), encoding="utf-8")
    tijdelijk.replace(pad)


def procenten(p):
    """Rond af op hele procenten die samen altijd 100 zijn."""
    p = np.asarray(p) * 100
    heel = np.floor(p).astype(int)
    for i in np.argsort(-(p - heel))[:100 - heel.sum()]:
        heel[i] += 1
    return [int(x) for x in heel]


def zekerheid(p):
    hoogste = max(p)
    return "laag" if hoogste < 0.45 else "midden" if hoogste < 0.65 else "hoog"


def voorspelling(v, met_odds):
    """Maak van de uitkomst van het model de velden voor het bestand."""
    k = [round(float(x), 4) for x in v["kansen"]]
    k[1] = round(1 - k[0] - k[2], 4)          # samen precies 1
    top = np.argsort(-v["tabel"], axis=None)[:3]
    b = v["tabel"].shape[1]
    return {
        "kansen": dict(zip(UITSLAGEN, k)), "procent": dict(zip(UITSLAGEN, procenten(v["kansen"]))),
        "verwachte_goals": {"thuis": round(v["xg"][0], 2), "uit": round(v["xg"][1], 2)},
        "top_scores": [{"score": f"{i // b}-{i % b}", "kans": round(float(v["tabel"].flat[i]), 4)} for i in top],
        "zekerheid": zekerheid(v["kansen"]), "met_odds": met_odds,
    }


def maak_stand(duels, clubs):
    s = {c: dict.fromkeys(("gespeeld", "winst", "gelijk", "verlies", "voor", "tegen", "saldo", "punten"), 0)
         for c in clubs}
    for w in duels:
        for c, voor, tegen in ((w["thuis"], w["dg"], w["ug"]), (w["uit"], w["ug"], w["dg"])):
            r = s[c]
            r["gespeeld"] += 1
            r["winst" if voor > tegen else "gelijk" if voor == tegen else "verlies"] += 1
            r["voor"] += voor
            r["tegen"] += tegen
            r["saldo"] += voor - tegen
            r["punten"] += 3 if voor > tegen else int(voor == tegen)
    rijen = sorted(s.items(), key=lambda x: (-x[1]["punten"], -x[1]["saldo"], -x[1]["voor"], x[0]))
    return [{"plek": i, "club": c, **r} for i, (c, r) in enumerate(rijen, 1)]


def odds_van_vandaag(sleutel, vandaag, pad, melding):
    """Hooguit één aanroep per dag, ook als je de taak nog eens start."""
    bewaard = lees_json(pad, {"laatste_poging": None, "opgehaald": None, "duels": []})
    if sleutel and bewaard["laatste_poging"] != vandaag.isoformat():
        bewaard["laatste_poging"] = vandaag.isoformat()
        schrijf_json(pad, bewaard)            # eerst noteren, dan pas aanroepen
        try:
            bewaard["duels"] = bronnen.kort_odds(bronnen.haal_odds(sleutel))
            bewaard["opgehaald"] = vandaag.isoformat()
            schrijf_json(pad, bewaard)
        except bronnen.BronFout as fout:
            print("Let op:", fout)
    oud = (vandaag - dt.date.fromisoformat(bewaard["opgehaald"])).days if bewaard["opgehaald"] else 99
    if oud > 2:
        melding["The Odds API"] = "geen sleutel" if not sleutel else "niet beschikbaar"
        return {}
    melding["The Odds API"] = f"gebruikt, opgehaald op {bewaard['opgehaald']}"
    return bronnen.lees_odds(bewaard["duels"])


def programma_zonder_sleutel(historie, vandaag):
    """Reserve: alle duels die nog niet gespeeld zijn, meestal zonder datum."""
    s = bronnen.seizoen_van(vandaag)
    gespeeld = [w for w in historie if w["seizoen"] == s]
    clubs = sorted({c for w in gespeeld for c in (w["thuis"], w["uit"])})
    klaar = {(w["thuis"], w["uit"]) for w in gespeeld}
    data = bronnen.haal_speeldata()
    duels = [{"thuis": t, "uit": u, "aftrap": data.get((t, u)), "status": "TIMED" if (t, u) in data else "SCHEDULED",
              "ronde": None, "dg": None, "ug": None}
             for t in clubs for u in clubs if t != u and (t, u) not in klaar]
    return {"seizoen": s, "duels": duels, "stand": [], "logos": {}}


def met_verse_uitslagen(historie, prog):
    """Voeg uitslagen van football-data.org toe die nog niet in de historie staan."""
    s = prog["seizoen"]
    bekend = {(w["seizoen"], w["thuis"], w["uit"]) for w in historie}
    return historie + [
        {"datum": d["aftrap"].astimezone(NL).date(), "seizoen": s, "thuis": d["thuis"], "uit": d["uit"],
         "dg": d["dg"], "ug": d["ug"], "odds": [], "rust": d.get("rust")}
        for d in prog["duels"] if d["dg"] is not None and (s, d["thuis"], d["uit"]) not in bekend]


def bouw(historie, prog, odds, archief, nu, melding, modeltest):
    """Reken alles uit. Haalt zelf niets op, zodat dit deel goed te testen is."""
    s, vandaag = prog["seizoen"], nu.astimezone(NL).date()
    clubs = sorted({c for d in prog["duels"] for c in (d["thuis"], d["uit"])}
                   | {c for w in historie if w["seizoen"] == s for c in (w["thuis"], w["uit"])})

    alles = met_verse_uitslagen(historie, prog)
    gespeeld = {(w["thuis"], w["uit"]): w for w in alles if w["seizoen"] == s}
    motor = model.Motor(alles, vandaag + dt.timedelta(days=1), s, clubs)

    # Alle duels van dit seizoen langs
    duels, komend, resterend = [], [], []
    for d in prog["duels"]:
        t, u = d["thuis"], d["uit"]
        w = gespeeld.get((t, u))
        regel = {
            "id": f"{s}-{t}-{u}".replace(" ", "_"), "ronde": d["ronde"],
            "aftrap": d["aftrap"].isoformat() if d["aftrap"] else None,
            "tijd_bekend": d["status"] == "TIMED", "uitgesteld": d["status"] == "POSTPONED",
            "status": d["status"], "thuis": t, "uit": u,
            "dg": w["dg"] if w else None, "ug": w["ug"] if w else None,
        }
        if not w and d["status"] != "CANCELLED":
            o = odds.get((t, u))
            v = motor.voorspel(t, u, np.array(o) if o else None)
            resterend.append((t, u, v["kansen"], v["tabel"]))
            begonnen = d["aftrap"] and d["aftrap"] <= nu and not regel["uitgesteld"]
            if not begonnen and d["status"] in ("SCHEDULED", "TIMED", "POSTPONED"):
                regel.update(voorspelling(v, bool(o)))
                komend.append(regel)
        duels.append(regel)
    komend.sort(key=lambda d: (d["uitgesteld"], d["aftrap"] or "9999", d["thuis"]))

    # Stand uit de uitslagen; punten in mindering nemen we over van de officiële stand
    stand = maak_stand(gespeeld.values(), clubs)
    officieel = {r["club"]: r for r in prog["stand"]}
    for r in stand:
        o = officieel.get(r["club"])
        r["aftrek"] = 3 * o["winst"] + o["gelijk"] - o["punten"] if o else 0
        r["punten"] -= r["aftrek"]
    stand.sort(key=lambda r: (-r["punten"], -r["saldo"], -r["voor"], r["club"]))
    for i, r in enumerate(stand, 1):
        r["plek"] = i

    namen = [r["club"] for r in stand]
    winst = [[0.5 if a == b else seizoen.winst_na_gelijk(motor.voorspel(a, b)["kansen"]) for b in namen] for a in namen]
    kansen = seizoen.simuleer(stand, resterend, winst)

    arch.werk_bij(archief, duels, nu)
    vast = sorted((r for r in archief.values() if "goed" in r), key=lambda r: r["aftrap"], reverse=True)
    terug = []
    for r in terugtest.loop_seizoen(alles, s) if gespeeld else []:
        w = r["duel"]
        v = voorspelling({"kansen": model.eindmix(r["elo"], r["goals"], r["odds"]), "tabel": r["tabel"],
                          "xg": (0, 0)}, r["odds"] is not None)
        terug.append({"thuis": w["thuis"], "uit": w["uit"], "aftrap": w["datum"].isoformat(),
                      "uitslag": f"{w['dg']}-{w['ug']}", "procent": v["procent"], "top_scores": v["top_scores"],
                      "met_odds": v["met_odds"], "goed": arch.is_goed(v["kansen"], w["dg"], w["ug"])})
    terug.reverse()

    return {
        "versie": 1, "bijgewerkt": nu.isoformat(timespec="seconds"), "seizoen": bronnen.seizoen_tekst(s),
        "bronnen": [{"naam": n, "status": t} for n, t in melding.items()],
        "clubs": [{"naam": c, "elo": round(motor.elo.rating[c]), "logo": prog["logos"].get(c), "kleuren": kleuren(c)} for c in clubs],
        "komende_duels": [{k: v for k, v in d.items() if k not in ("dg", "ug", "status")} for d in komend],
        "stand": stand, "seizoenskansen": kansen,
        "regels": {**seizoen.REGELS, "gecontroleerd_voor_dit_seizoen": s == seizoen.REGELS["geldig_voor"],
                   "uitleg": "Europa = plek 1 t/m 3 of winst van de play-offs (plek 4 t/m 7). "
                             "Het ticket voor de bekerwinnaar telt niet mee."},
        "trackrecord": {
            "uitleg": "Echte voorspellingen, vastgelegd voor de aftrap.",
            "alle_clubs": arch.samenvatting(vast),
            "per_club": {c: arch.samenvatting(vast, c) for c in clubs}, "duels": vast,
        },
        "terugtest": {
            "uitleg": "Achteraf nagerekend met alleen data van voor de wedstrijddag. Geen echte voorspellingen.",
            "alle_clubs": arch.samenvatting(terug),
            "per_club": {c: arch.samenvatting(terug, c) for c in clubs}, "duels": terug,
        },
        "modeltest": modeltest,
    }


def controleer(uit):
    """Stop liever dan een fout bestand publiceren."""
    for d in uit["komende_duels"]:
        assert abs(sum(d["kansen"].values()) - 1) < 1e-6 and sum(d["procent"].values()) == 100, d["id"]
        assert min(d["kansen"].values()) >= 0, d["id"]
    n = len(uit["stand"])
    assert n == 18, f"Er horen 18 clubs in de stand, gevonden: {n}"
    for r in uit["seizoenskansen"]:
        assert abs(sum(r["kans_per_plek"]) - 1) < 0.01, r["club"]
    assert abs(sum(r["titel"] for r in uit["seizoenskansen"]) - 1) < 0.01


def main():
    nu = dt.datetime.now(dt.timezone.utc)
    vandaag = nu.astimezone(NL).date()
    sleutel_org = os.environ.get("FOOTBALL_DATA_ORG_KEY", "").strip()
    sleutel_odds = os.environ.get("ODDS_API_KEY", "").strip()
    melding = {"football-data.co.uk": "gebruikt"}

    historie = bronnen.haal_historie(bronnen.seizoen_van(vandaag), os.environ.get("CACHE_MAP"))
    if sleutel_org:
        prog = bronnen.haal_programma(sleutel_org)
        melding["football-data.org"] = "gebruikt"
    else:
        prog = programma_zonder_sleutel(historie, vandaag)
        melding["football-data.org"] = "geen sleutel: speeldata kunnen ontbreken"
        print("Let op: FOOTBALL_DATA_ORG_KEY ontbreekt, speeldata kunnen ontbreken")
    odds = odds_van_vandaag(sleutel_odds, vandaag, WORTEL / "data" / "odds.json", melding)
    melding["FotMob"] = "niet gebruikt (weigert automatische toegang)"

    pad_archief = WORTEL / "data" / "archief.json"
    archief = lees_json(pad_archief, {})
    modeltest = lees_json(WORTEL / "docs" / "testresultaten.json", {})
    modeltest = {k: v for k, v in modeltest.items() if k not in ("per_seizoen", "eerste_980_testduels")}
    uit = bouw(historie, prog, odds, archief, nu, melding, modeltest)
    controleer(uit)
    if not uit["regels"]["gecontroleerd_voor_dit_seizoen"]:
        print("::warning::Nieuw seizoen: controleer REGELS in motor/seizoen.py (Europese plekken en degradatie)")
    schrijf_json(pad_archief, archief)
    schrijf_json(WORTEL / "docs" / "voorspellingen.json", uit, compact=True)
    feiten = weetjes.maak(weetjes.lees_oud() + met_verse_uitslagen(historie, prog), [c["naam"] for c in uit["clubs"]],
                          prog["seizoen"], uit["bijgewerkt"])
    schrijf_json(WORTEL / "docs" / "weetjes.json", feiten, compact=True)
    print(f"Klaar: {len(uit['komende_duels'])} komende duels, {len(archief)} voorspellingen in het archief")


if __name__ == "__main__":
    main()
