"""Weetjes per club: onderlinge duels, records en reeksen sinds 1993/94.

Dit is alleen voor de lol. Het rekenmodel gebruikt deze cijfers niet, want onderlinge
duels verbeterden de voorspelling in de test niet.
"""
import csv
import datetime as dt
from collections import Counter, defaultdict
from pathlib import Path

from .bronnen import seizoen_tekst

OUD_BESTAND = Path(__file__).resolve().parent.parent / "data" / "uitslagen_1993_2017.csv"
MIN_DUELS = 10                      # minder duels zegt weinig over een tegenstander


def lees_oud(pad=OUD_BESTAND):
    """Uitslagen van 1993/94 t/m 2016/17. Die veranderen niet meer en staan daarom vast in data/."""
    with open(pad, encoding="utf-8") as f:
        return [{"datum": dt.date.fromisoformat(r["datum"]), "seizoen": int(r["seizoen"]), "thuis": r["thuis"],
                 "uit": r["uit"], "dg": int(r["dg"]), "ug": int(r["ug"]),
                 "rust": (int(r["rust_dg"]), int(r["rust_ug"])) if r["rust_dg"] else None}
                for r in csv.DictReader(f)]


def getal(x, cijfers=2):
    return f"{x:.{cijfers}f}".replace(".", ",")


MAANDEN = "jan feb mrt apr mei jun jul aug sep okt nov dec".split()


def dag(d):
    return f"{d.day} {MAANDEN[d.month - 1]} {d.year}"


def duel(w):
    return f"{w['thuis']} {w['dg']}-{w['ug']} {w['uit']}"


def aantal(n, een, meer):
    return f"{n} {een if n == 1 else meer}"


def vanuit(w, club):
    """Hetzelfde duel, gezien vanuit één club."""
    thuis = w["thuis"] == club
    voor, tegen = (w["dg"], w["ug"]) if thuis else (w["ug"], w["dg"])
    rust = None
    if w.get("rust"):
        rust = w["rust"] if thuis else w["rust"][::-1]
    return {"w": w, "thuis": thuis, "ander": w["uit"] if thuis else w["thuis"], "voor": voor, "tegen": tegen,
            "rust": rust, "soort": "W" if voor > tegen else "G" if voor == tegen else "V"}


def telling(rij):
    c = Counter(d["soort"] for d in rij)
    n = len(rij)
    return {"duels": n, "winst": c["W"], "gelijk": c["G"], "verlies": c["V"],
            "voor": sum(d["voor"] for d in rij), "tegen": sum(d["tegen"] for d in rij),
            "punten_per_duel": round((3 * c["W"] + c["G"]) / n, 2) if n else None}


def balans(t):
    return f"{t['winst']} gewonnen, {t['gelijk']} gelijk, {t['verlies']} verloren"


def grootste(rij, soort):
    """Grootste zege (W) of nederlaag (V). Bij gelijk verschil: meeste goals, daarna de nieuwste."""
    passend = [d for d in rij if d["soort"] == soort]
    return max(passend, key=lambda d: (abs(d["voor"] - d["tegen"]), max(d["voor"], d["tegen"]), d["w"]["datum"]),
               default=None)


def langste_reeks(rij, soorten):
    """Langste reeks duels op rij. Een seizoen buiten de Eredivisie breekt de reeks af."""
    beste, nu = [], []
    for d in rij:
        gat = nu and d["w"]["seizoen"] - nu[-1]["w"]["seizoen"] > 1
        if d["soort"] not in soorten:
            nu = []
        else:
            nu = [d] if gat else nu + [d]
        if len(nu) >= len(beste):       # bij gelijke lengte telt de nieuwste
            beste = nu
    return beste


def huidige_reeks(rij):
    def lengte(soorten):
        n = 0
        for d in reversed(rij):
            if d["soort"] not in soorten or d["w"]["seizoen"] != rij[-1]["w"]["seizoen"]:
                break
            n += 1
        return n
    winst, verlies, ongeslagen, zonder = lengte("W"), lengte("V"), lengte("WG"), lengte("GV")
    if winst >= 2:
        return f"{winst} keer op rij gewonnen"
    if verlies >= 2:
        return f"{verlies} keer op rij verloren"
    if ongeslagen >= zonder:
        return f"{aantal(ongeslagen, 'duel', 'duels')} ongeslagen"
    return f"{aantal(zonder, 'duel', 'duels')} zonder zege"


def weetje(titel, waarde, tekst):
    return {"titel": titel, "waarde": waarde, "tekst": tekst}


def van_tot(reeks):
    return f"Van {dag(reeks[0]['w']['datum'])} tot en met {dag(reeks[-1]['w']['datum'])}."


def club_weetjes(club, rij, dit_seizoen):
    """rij: alle duels van de club op datum, gezien vanuit de club."""
    per_club, per_seizoen = defaultdict(list), defaultdict(list)
    for d in rij:
        per_club[d["ander"]].append(d)
        per_seizoen[d["w"]["seizoen"]].append(d)

    tegen = []
    for ander, duels in per_club.items():
        w, v = grootste(duels, "W"), grootste(duels, "V")
        tegen.append({"club": ander, **telling(duels),
                      "grootste_zege": f"{duel(w['w'])} ({dag(w['w']['datum'])})" if w else None,
                      "grootste_nederlaag": f"{duel(v['w'])} ({dag(v['w']['datum'])})" if v else None,
                      "laatste": [{"datum": d["w"]["datum"].isoformat(), "duel": duel(d["w"]), "soort": d["soort"]}
                                  for d in duels[:-6:-1]]})
    tegen.sort(key=lambda t: (t["punten_per_duel"], -t["duels"], t["club"]))      # moeilijkste eerst

    uit = []
    # Clubs die er kort bij zijn, hebben tegen niemand 10 duels; dan volstaan er 3
    grens = MIN_DUELS if sum(t["duels"] >= MIN_DUELS for t in tegen) >= 5 else 3
    genoeg = [t for t in tegen if t["duels"] >= grens]
    if len(genoeg) >= 2:
        for titel, t in (("Moeilijkste tegenstander", genoeg[0]), ("Makkelijkste tegenstander", genoeg[-1])):
            uit.append(weetje(titel, t["club"], f"{getal(t['punten_per_duel'])} punt per duel: {balans(t)}. "
                                                f"Alleen clubs met minstens {grens} onderlinge duels tellen mee."))
        g = max(genoeg, key=lambda t: (t["gelijk"] / t["duels"], t["duels"]))
        uit.append(weetje("Vaakst gelijk tegen", g["club"], f"{g['gelijk']} van de {g['duels']} duels eindigden gelijk."))
    for titel, soort in (("Grootste zege", "W"), ("Grootste nederlaag", "V")):
        d = grootste(rij, soort)
        if d:
            uit.append(weetje(titel, f"{d['w']['dg']}-{d['w']['ug']}", f"{duel(d['w'])}, {dag(d['w']['datum'])}."))
    d = max(rij, key=lambda d: (d["voor"] + d["tegen"], d["w"]["datum"]))
    uit.append(weetje("Doelpuntrijkste duel", f"{d['voor'] + d['tegen']} goals", f"{duel(d['w'])}, {dag(d['w']['datum'])}."))
    uit.append(weetje("Nu", huidige_reeks(rij), f"Laatste duel: {duel(rij[-1]['w'])}, {dag(rij[-1]['w']['datum'])}."))
    for titel, soorten in (("Langste winstreeks", "W"), ("Langst ongeslagen", "WG"), ("Langst zonder zege", "GV")):
        r = langste_reeks(rij, soorten)
        if r:
            uit.append(weetje(titel, aantal(len(r), "duel", "duels"), van_tot(r)))

    thuis, weg = (telling([d for d in rij if d["thuis"] is x]) for x in (True, False))
    if thuis["duels"] and weg["duels"]:
        uit.append(weetje("Thuis en uit", f"{getal(thuis['punten_per_duel'])} en {getal(weg['punten_per_duel'])}",
                          f"Punten per duel. Thuis wint {club} {round(100 * thuis['winst'] / thuis['duels'])}% "
                          f"en uit {round(100 * weg['winst'] / weg['duels'])}% van de duels."))
    score, n = Counter((d["voor"], d["tegen"]) for d in rij).most_common(1)[0]
    uit.append(weetje("Vaakste uitslag", f"{score[0]}-{score[1]}",
                      f"{n} keer, dat is {round(100 * n / len(rij))}% van de duels. De goals van {club} staan voorop."))
    nul = sum(d["tegen"] == 0 for d in rij)
    uit.append(weetje("De nul gehouden", f"{round(100 * nul / len(rij))}%", f"In {nul} van de {len(rij)} duels."))
    met_rust = [d for d in rij if d["rust"]]
    if met_rust:
        achter = [d for d in met_rust if d["rust"][0] < d["rust"][1]]
        om = sum(d["soort"] == "W" for d in achter)
        uit.append(weetje("Comebacks", aantal(om, "keer", "keer"),
                          f"Bij rust achter en toch gewonnen, uit {len(achter)} duels. "
                          f"Ruststanden zijn bekend vanaf {seizoen_tekst(met_rust[0]['w']['seizoen'])}."))
    klaar = {s: telling(r) for s, r in per_seizoen.items() if s != dit_seizoen}
    if len(klaar) >= 2:
        for titel, kies in (("Beste seizoen", max), ("Slechtste seizoen", min)):
            s = kies(klaar, key=lambda s: (klaar[s]["punten_per_duel"], s))
            uit.append(weetje(titel, seizoen_tekst(s), f"{getal(klaar[s]['punten_per_duel'])} punt per duel: "
                                                      f"{balans(klaar[s])}. Gerekend met 3 punten per zege."))
    return {"seizoenen": len(per_seizoen), **telling(rij), "weetjes": uit, "tegenstanders": tegen}


def eredivisie_weetjes(duels, per_club, dit_seizoen):
    uit = []
    score, n = Counter((w["dg"], w["ug"]) for w in duels).most_common(1)[0]
    uit.append(weetje("Vaakste uitslag", f"{score[0]}-{score[1]}", f"{n} keer, dat is {round(100 * n / len(duels))}% van alle duels."))
    deel = [round(100 * sum(f(w) for w in duels) / len(duels)) for f in
            (lambda w: w["dg"] > w["ug"], lambda w: w["dg"] == w["ug"], lambda w: w["dg"] < w["ug"])]
    uit.append(weetje("Thuisvoordeel", f"{deel[0]}%", f"Zo vaak wint de thuisclub. {deel[1]}% eindigt gelijk en {deel[2]}% wint de uitclub."))
    nul = sum(w["dg"] == w["ug"] == 0 for w in duels)
    uit.append(weetje("Saaiste uitslag", f"{nul} keer 0-0", f"Dat is {round(100 * nul / len(duels))}% van alle duels."))
    goals = defaultdict(list)
    for w in duels:
        goals[w["seizoen"]].append(w["dg"] + w["ug"])
    gem = {s: sum(g) / len(g) for s, g in goals.items() if s != dit_seizoen}
    for titel, kies in (("Seizoen met de meeste goals", max), ("Seizoen met de minste goals", min)) if gem else ():
        s = kies(gem, key=gem.get)
        uit.append(weetje(titel, seizoen_tekst(s), f"Gemiddeld {getal(gem[s])} goals per duel."))
    for titel, soorten in (("Langste winstreeks", "W"), ("Langst ongeslagen", "WG"), ("Langst zonder zege", "GV")):
        c, r = max(((c, langste_reeks(rij, soorten)) for c, rij in per_club.items()),
                   key=lambda x: (len(x[1]), x[1][-1]["w"]["datum"] if x[1] else dt.date.min))
        uit.append(weetje(titel, c, f"{len(r)} duels. {van_tot(r)}"))
    terug = [d for rij in per_club.values() for d in rij if d["rust"] and d["soort"] == "W" and d["rust"][0] < d["rust"][1]]
    if terug:
        d = max(terug, key=lambda d: (d["rust"][1] - d["rust"][0], d["w"]["datum"]))
        r = d["w"]["rust"]
        uit.append(weetje("Grootste comeback", d["w"]["thuis"] if d["thuis"] else d["w"]["uit"],
                          f"{duel(d['w'])}, {dag(d['w']['datum'])}. Bij rust was het nog {r[0]}-{r[1]}."))

    def top(sleutel):
        return [{"duel": duel(w), "datum": w["datum"].isoformat()} for w in
                sorted(duels, key=lambda w: (*sleutel(w), w["datum"]), reverse=True)[:5]]
    return {"weetjes": uit,
            "grootste_zeges": top(lambda w: (abs(w["dg"] - w["ug"]), max(w["dg"], w["ug"]))),
            "meeste_goals": top(lambda w: (w["dg"] + w["ug"],))}


def maak(duels, clubs, dit_seizoen, bijgewerkt):
    """duels: alle uitslagen; clubs: de clubs die nu in de Eredivisie spelen."""
    duels = sorted(duels, key=lambda w: w["datum"])
    per_club = defaultdict(list)
    for w in duels:
        for c in (w["thuis"], w["uit"]):
            per_club[c].append(vanuit(w, c))
    return {
        "versie": 1, "bijgewerkt": bijgewerkt, "vanaf": seizoen_tekst(duels[0]["seizoen"]), "aantal_duels": len(duels),
        "uitleg": f"Alleen duels in de Eredivisie sinds {seizoen_tekst(duels[0]['seizoen'])}, dus geen beker, "
                  "play-offs of Europa. Het rekenmodel gebruikt deze weetjes niet.",
        "eredivisie": eredivisie_weetjes(duels, per_club, dit_seizoen),
        "clubs": {c: club_weetjes(c, per_club[c], dit_seizoen) for c in clubs if per_club[c]},
    }
