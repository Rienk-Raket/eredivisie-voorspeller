"""Starten: python -m pytest tests"""
import copy
import datetime as dt
import itertools
import json

import numpy as np
import pytest

from motor import archief, bronnen, model, seizoen, voorspel, weetjes
from motor.clubs import CLUBS as ALLE_CLUBS
from motor.clubs import OnbekendeClub, club
from motor.kleuren import KLEUREN, kleuren

NU = dt.datetime(2026, 12, 26, 6, tzinfo=dt.timezone.utc)
CLUBS = ["PSV", "Ajax", "Heerenveen", "FC Twente", "AZ", "Feyenoord", "Fortuna Sittard", "NEC", "FC Groningen",
         "Go Ahead Eagles", "Excelsior", "Cambuur", "FC Utrecht", "PEC Zwolle", "Sparta", "Telstar",
         "ADO Den Haag", "Willem II"]


def maak_historie(rng, jaren=(2024, 2025)):
    uit = []
    for s in jaren:
        for i, (t, u) in enumerate(itertools.permutations(CLUBS, 2)):
            uit.append({"datum": dt.date(s, 8, 1) + dt.timedelta(days=i % 280), "seizoen": s, "thuis": t, "uit": u,
                        "dg": int(rng.poisson(1.7)), "ug": int(rng.poisson(1.3)), "odds": []})
    return uit


def org_antwoord(gespeeld=150):
    """Zelfde vorm als football-data.org, met hun schrijfwijzen."""
    namen = {"PSV": "PSV", "Ajax": "AFC Ajax", "FC Twente": "FC Twente '65", "Telstar": "Telstar 1963",
             "Cambuur": "SC Cambuur-Leeuwarden", "Willem II": "Willem II Tilburg", "Feyenoord": "Feyenoord Rotterdam"}
    ms = []
    for i, (t, u) in enumerate(itertools.permutations(CLUBS, 2)):
        klaar = i < gespeeld
        d = dt.datetime(2026, 8, 7, 18, tzinfo=dt.timezone.utc) + dt.timedelta(days=i % 130) if klaar else \
            NU + dt.timedelta(days=2 + i - gespeeld)
        ms.append({"utcDate": d.isoformat().replace("+00:00", "Z"), "status": "FINISHED" if klaar else "TIMED",
                   "matchday": 1, "stage": "REGULAR_SEASON", "homeTeam": {"name": namen.get(t, t), "crest": "x"},
                   "awayTeam": {"name": namen.get(u, u), "crest": "x"},
                   "score": {"fullTime": {"home": 2 if klaar else None, "away": i % 4 if klaar else None}}})
    return {"matches": ms}, {"standings": [{"type": "TOTAL", "table": []}]}


@pytest.fixture(scope="module")
def situatie():
    hist = maak_historie(np.random.default_rng(3))
    prog = bronnen.lees_programma(*org_antwoord())
    volgende = next(d for d in prog["duels"] if d["dg"] is None)
    arch = {}
    uit = voorspel.bouw(hist, prog, {(volgende["thuis"], volgende["uit"]): [0.5, 0.3, 0.2]}, arch, NU, {}, {})
    return hist, prog, arch, uit, volgende


def test_onbekende_club_stopt_met_duidelijke_fout():
    with pytest.raises(OnbekendeClub, match="FC Onzin.*The Odds API.*clubs.py|FC Onzin"):
        club("FC Onzin", "The Odds API")
    assert club("N.E.C.", "x") == "NEC" and club("FC Twente '65", "x") == "FC Twente"


def test_tau_en_som():
    lam, nu, rho = 1.6, 1.1, -0.08
    p = model.score_tabel(lam, nu, rho)
    assert p.sum() == pytest.approx(1) and p.shape == (11, 11)
    kaal = model.score_tabel(lam, nu, 0)
    f = (p / kaal) / (p[3, 3] / kaal[3, 3])
    assert f[0, 0] == pytest.approx(1 - lam * nu * rho) and f[0, 1] == pytest.approx(1 + lam * rho)
    assert f[1, 0] == pytest.approx(1 + nu * rho) and f[1, 1] == pytest.approx(1 - rho)


def test_doelpuntenmodel_is_optimum():
    """In het gevonden punt moet de helling van de formule uit de opdracht nul zijn."""
    hist = maak_historie(np.random.default_rng(1), (2025,))
    peil = dt.date(2026, 7, 1)
    m = model.DoelpuntenModel(hist, peil)

    def verlies(p):
        n, tot = len(m.clubs), 0.0
        a, d = p[2:2 + n], p[2 + n:]
        for w in hist:
            g = 0.5 ** ((peil - w["datum"]).days / 365)
            h, u = m.nr[w["thuis"]], m.nr[w["uit"]]
            for ln, k in ((p[0] + p[1] + a[h] + d[u], w["dg"]), (p[0] + a[u] + d[h], w["ug"])):
                tot += g * (np.exp(ln) - k * ln)
        return tot + 3 * (a @ a + d @ d)
    x = np.concatenate([[m.mu, m.gamma], m.a, m.d])
    for i in (0, 1, 2, 25):
        e = np.zeros_like(x)
        e[i] = 1e-4
        assert abs(verlies(x + e) - verlies(x - e)) / 2e-4 < 0.05


def test_elo_stap():
    e = model.Elo()
    e.nieuw_seizoen(2024, ["A", "B"])
    e.verwerk({"thuis": "A", "uit": "B", "dg": 3, "ug": 0})
    verwacht = 1 / (1 + 10 ** (-50 / 400))
    assert e.rating["A"] == pytest.approx(1500 + 20 * 14 / 8 * (1 - verwacht))
    assert e.rating["A"] + e.rating["B"] == pytest.approx(3000)
    e.nieuw_seizoen(2025, ["A", "C"])
    assert e.rating["C"] == 1420


def test_elo_kansen_volgen_de_formule():
    p = model.elo_kansen(100, model.LOGIT_START)
    assert p[0] == pytest.approx(model.sigmoid(0.548 - 0.621)) and p.sum() == pytest.approx(1)


def test_odds_mediaan():
    p = model.odds_kansen([[2, 4, 4], [2, 4, 4], [1.01, 50, 100], [None, 3, 3]])
    assert p == pytest.approx([0.5, 0.25, 0.25])
    assert model.odds_kansen([]) is None


def test_model_kijkt_niet_vooruit():
    hist = maak_historie(np.random.default_rng(2))
    peil = dt.date(2025, 12, 1)
    anders = [dict(w, dg=9, ug=0) if w["datum"] >= peil else w for w in hist]
    a, b = (model.Motor(h, peil, 2025, CLUBS).voorspel("PSV", "Ajax")["kansen"] for h in (hist, anders))
    assert a == pytest.approx(b, abs=1e-12)


def test_bestand_is_compleet(situatie):
    uit = situatie[3]
    voorspel.controleer(uit)
    json.dumps(uit, allow_nan=False)
    assert len(uit["komende_duels"]) == 306 - 150 and len(uit["clubs"]) == 18
    assert uit["komende_duels"][0]["met_odds"] and not uit["komende_duels"][1]["met_odds"]
    for d in uit["komende_duels"]:
        assert len(d["top_scores"]) == 3 and sum(d["procent"].values()) == 100
    assert sum(r["europa"] for r in uit["seizoenskansen"]) == pytest.approx(4, abs=0.01)
    assert sum(r["degradatie_direct"] for r in uit["seizoenskansen"]) == pytest.approx(2, abs=0.01)


def test_voorspelling_blijft_na_aftrap_gelijk(situatie):
    hist, prog, arch, _, volgende = situatie
    prog, arch = copy.deepcopy(prog), copy.deepcopy(arch)
    sleutel = next(k for k, v in arch.items() if (v["thuis"], v["uit"]) == (volgende["thuis"], volgende["uit"]))
    eerst = copy.deepcopy(arch[sleutel])
    d = next(d for d in prog["duels"] if (d["thuis"], d["uit"]) == (volgende["thuis"], volgende["uit"]))
    d.update(dg=0, ug=4, status="FINISHED")
    uit = voorspel.bouw(hist, prog, {}, arch, d["aftrap"] + dt.timedelta(hours=10), {}, {})
    assert {k: arch[sleutel][k] for k in eerst} == eerst
    assert arch[sleutel]["uitslag"] == "0-4" and arch[sleutel]["goed"] is False
    assert uit["trackrecord"]["alle_clubs"] == {"aantal": 1, "goed": 0, "procent_goed": 0}


def test_gestaakt_wijzigt_niet_en_uitgesteld_wel():
    basis = {"id": "x", "thuis": "A", "uit": "B", "aftrap": "2026-12-27T19:00:00+00:00", "status": "TIMED",
             "dg": None, "ug": None, **{v: 1 for v in archief.VELDEN}}
    na = dt.datetime(2026, 12, 28, tzinfo=dt.timezone.utc)
    later = {**basis, "aftrap": "2027-02-01T19:00:00+00:00", **{v: 2 for v in archief.VELDEN}}
    a = archief.werk_bij({}, [basis], NU)
    archief.werk_bij(a, [later], na)
    assert a["x"]["kansen"] == 1                       # gestaakt duel: oude voorspelling telt
    archief.werk_bij(a, [{**basis, "status": "POSTPONED"}], na)
    archief.werk_bij(a, [later], na)
    assert a["x"]["kansen"] == 2 and "uitgesteld" not in a["x"]


def test_odds_hooguit_een_keer_per_dag(tmp_path, monkeypatch):
    keren = []

    def nep(sleutel):
        keren.append(1)
        return [{"home_team": "FC Zwolle", "away_team": "SC Telstar", "commence_time": "2027-01-09T19:00:00Z",
                 "bookmakers": [{"markets": [{"key": "h2h", "outcomes": [
                     {"name": "SC Telstar", "price": 4}, {"name": "FC Zwolle", "price": 2}, {"name": "Draw", "price": 4}]}]}]}]
    monkeypatch.setattr(bronnen, "haal_odds", nep)
    for _ in range(3):
        o = voorspel.odds_van_vandaag("geheim", NU.date(), tmp_path / "o.json", {})
    assert len(keren) == 1 and o[("PEC Zwolle", "Telstar")] == [0.5, 0.25, 0.25]
    assert "geheim" not in (tmp_path / "o.json").read_text()

    def stuk(sleutel):
        keren.append(1)
        raise bronnen.BronFout("weg")
    monkeypatch.setattr(bronnen, "haal_odds", stuk)
    morgen = NU.date() + dt.timedelta(days=1)
    for _ in range(2):
        assert voorspel.odds_van_vandaag("geheim", morgen, tmp_path / "o.json", {})   # odds van gisteren
    assert len(keren) == 2
    assert voorspel.odds_van_vandaag("geheim", morgen + dt.timedelta(days=3), tmp_path / "o.json", {}) == {}


def test_simulatie_volgt_de_eindmix():
    stand = [{"club": c, "punten": 0, "saldo": 0, "voor": 0} for c in CLUBS]
    tabel = model.score_tabel(1.5, 1.2, -0.08)
    r = seizoen.simuleer(stand, [("PSV", "Ajax", np.array([0.6, 0.3, 0.1]), tabel)], np.full((18, 18), 0.5), 40000)
    assert r[0]["verwachte_punten"] == pytest.approx(3 * 0.6 + 0.3, abs=0.06)
    assert r[1]["verwachte_punten"] == pytest.approx(3 * 0.1 + 0.3, abs=0.06)


def test_nieuw_seizoen_zonder_uitslagen():
    hist = maak_historie(np.random.default_rng(4))
    prog = bronnen.lees_programma(*org_antwoord(0))
    uit = voorspel.bouw(hist, prog, {}, {}, NU, {}, {})
    voorspel.controleer(uit)
    assert uit["terugtest"]["duels"] == [] and uit["stand"][0]["gespeeld"] == 0


def test_procenten_en_zekerheid():
    assert sum(voorspel.procenten([1 / 3, 1 / 3, 1 / 3])) == 100
    assert [voorspel.zekerheid([x, 0]) for x in (.449, .45, .649, .65)] == ["laag", "midden", "midden", "hoog"]


def test_kleuren_zijn_leesbaar():
    """Alle tekst haalt een contrast van minstens 4,5 (de WCAG-norm voor gewone tekst)."""
    def licht(hexkleur):
        c = [int(hexkleur[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        c = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

    def meng(voor, achter, deel):
        return "#" + "".join(f"{round(int(voor[i:i+2], 16) * deel + int(achter[i:i+2], 16) * (1 - deel)):02X}"
                             for i in (1, 3, 5))
    assert set(KLEUREN) <= set(ALLE_CLUBS)
    for c in KLEUREN:
        k = kleuren(c)
        vlak = meng("#FFFFFF", k["boven"], 0.09)              # tegels zijn iets lichter
        paren = [("#FFFFFF", vlak), ("#D6DEDA", vlak), (k["accent"], k["boven"]),
                 (meng(k["accent"], "#FFFFFF", 0.5), vlak)]   # op een tegel is het accent lichter
        for tekst, achter in paren:
            contrast = (licht(tekst) + 0.05) / (licht(achter) + 0.05)
            assert contrast >= 4.5, f"{c}: {tekst} op {achter} = {contrast:.2f}"


def test_oude_uitslagen_zijn_compleet():
    oud = weetjes.lees_oud()
    assert len(oud) == 24 * 306 and {w["seizoen"] for w in oud} == set(range(1993, 2017))
    assert {w["thuis"] for w in oud} <= set(ALLE_CLUBS)
    assert [w for w in oud if (w["dg"], w["ug"]) == (10, 0) and w["uit"] == "Feyenoord"][0]["thuis"] == "PSV"


def test_weetjes_kloppen_met_een_handmatig_voorbeeld():
    def w(dag, t, u, dg, ug, s=2025, rust=None):
        return {"datum": dt.date(2025, 9, dag), "seizoen": s, "thuis": t, "uit": u, "dg": dg, "ug": ug, "rust": rust}
    duels = [w(1, "A", "B", 1, 0), w(2, "B", "A", 2, 3, rust=(2, 0)), w(3, "A", "B", 0, 4), w(4, "A", "C", 2, 2),
             w(5, "C", "A", 5, 0), w(6, "C", "A", 1, 1), w(7, "B", "A", 0, 2)]
    f = weetjes.maak(duels, ["A", "B", "C"], 2025, "nu")
    a = f["clubs"]["A"]
    assert (a["winst"], a["gelijk"], a["verlies"], a["voor"], a["tegen"]) == (3, 2, 2, 9, 14)
    assert [t["club"] for t in a["tegenstanders"]] == ["C", "B"]           # moeilijkste eerst
    b = a["tegenstanders"][1]
    assert (b["winst"], b["verlies"], b["voor"], b["tegen"], b["punten_per_duel"]) == (3, 1, 6, 6, 2.25)
    assert b["laatste"][0]["duel"] == "B 0-2 A" and b["laatste"][0]["soort"] == "W"
    wat = {x["titel"]: x for x in a["weetjes"]}
    assert wat["Moeilijkste tegenstander"]["waarde"] == "C" and wat["Makkelijkste tegenstander"]["waarde"] == "B"
    assert wat["Grootste zege"]["tekst"].startswith("B 0-2 A") and wat["Grootste nederlaag"]["waarde"] == "5-0"
    assert wat["Langste winstreeks"]["waarde"] == "2 duels" and wat["Comebacks"]["waarde"] == "1 keer"
    assert wat["Nu"]["waarde"] == "2 duels ongeslagen"


def test_reeks_breekt_af_na_degradatie():
    rij = [{"soort": "W", "w": {"seizoen": s}} for s in (2020, 2020, 2022, 2022, 2022)]
    assert len(weetjes.langste_reeks(rij, "W")) == 3


def test_weetjes_van_echte_data_zijn_onderling_gelijk():
    f = weetjes.maak(weetjes.lees_oud(), CLUBS, 2026, "nu")
    json.dumps(f, allow_nan=False)
    for c, x in f["clubs"].items():
        assert sum(t["duels"] for t in x["tegenstanders"]) == x["duels"]
        for t in x["tegenstanders"]:
            if t["club"] in f["clubs"]:              # winst van de een is verlies van de ander
                terug = next(o for o in f["clubs"][t["club"]]["tegenstanders"] if o["club"] == c)
                assert (t["winst"], t["gelijk"], t["voor"]) == (terug["verlies"], terug["gelijk"], terug["tegen"])
