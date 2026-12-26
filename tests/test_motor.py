"""Starten: python -m pytest tests"""
import copy
import datetime as dt
import itertools
import json

import numpy as np
import pytest

from motor import archief, bronnen, model, seizoen, voorspel
from motor.clubs import OnbekendeClub, club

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
