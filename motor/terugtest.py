"""Test het model op oude seizoenen, steeds met alleen data van vóór de wedstrijddag.

Starten:  python -m motor.terugtest
De uitkomst komt in docs/testresultaten.json.
"""
import argparse
import datetime as dt
import itertools
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

from . import bronnen, model

STARTMIX = {"odds": 0.65, "elo": 0.25, "goals": 0.10}   # ongeteste startwaarde, ter vergelijking

KIES = [2020, 2021, 2022]          # hierop kiezen we de gewichten
WORTEL = Path(__file__).resolve().parent.parent


def loop_seizoen(duels, seizoen):
    """Voorspel elk duel van een seizoen alsof het de ochtend van die dag is."""
    rijen = []
    for datum in sorted({w["datum"] for w in duels if w["seizoen"] == seizoen}):
        m = model.Motor(duels, datum, seizoen, {w["thuis"] for w in duels if w["seizoen"] == seizoen})
        eerder = [model.uitslag(w) for w in m.duels]
        vast = np.bincount(eerder, minlength=3) / len(eerder)
        for w in (w for w in duels if w["datum"] == datum):
            v = m.voorspel(w["thuis"], w["uit"], model.odds_kansen(w["odds"]))
            rijen.append({"duel": w, "k": model.uitslag(w), "vast": vast, **v["delen"],
                          "rho": m.goals.rho, "logit": m.logit, "tabel": v["tabel"]})
    return rijen


def maat(p, k):
    """Log loss (lager is beter) en percentage goed."""
    p, k = np.asarray(p), np.asarray(k)
    return -np.log(p[np.arange(len(k)), k]).mean(), (p.argmax(1) == k).mean() * 100


def kolom(rijen, naam):
    return np.array([r[naam] for r in rijen])


def kies_gewichten(rijen):
    """Probeer alle mengsels in stappen van 5% op de keuzeseizoenen."""
    k, e, g, o = (kolom(rijen, n) for n in ("k", "elo", "goals", "odds"))
    zonder = min((maat(w * e + (1 - w) * g, k)[0], w) for w in np.arange(21) / 20)
    met = min((maat((a * o + b * e + (20 - a - b) * g) / 20, k)[0], a / 20, b / 20)
              for a, b in itertools.product(range(21), repeat=2) if a + b <= 20)
    return zonder, met


def rapport(rijen):
    k, e, g, o = (kolom(rijen, n) for n in ("k", "elo", "goals", "odds"))
    zo, mo = model.GEWICHT_ZONDER_ODDS, model.GEWICHT_MET_ODDS
    soorten = {
        "vaste gemiddelden": kolom(rijen, "vast"), "alleen odds": o,
        "mix zonder odds": zo["elo"] * e + zo["goals"] * g,
        "mix met odds (startwaarde 65/25/10)": sum(w * d for w, d in zip(STARTMIX.values(), (o, e, g))),
        "mix met odds (gekozen)": mo["odds"] * o + mo["elo"] * e + mo["goals"] * g,
        "alleen Elo": e, "alleen doelpunten": g,
    }
    uit = {n: dict(zip(("log_loss", "procent_goed"), map(float, maat(p, k)))) for n, p in soorten.items()}
    # Verschil mix met odds (startwaarde) - alleen odds, met onzekerheid (95%)
    i = np.arange(len(k))
    v = np.log(o[i, k]) - np.log(soorten["mix met odds (startwaarde 65/25/10)"][i, k])
    fout = 1.96 * v.std(ddof=1) / len(v) ** 0.5
    uit["verschil_startmix_en_odds"] = {"gemiddeld": float(v.mean()), "laag": float(v.mean() - fout),
                                   "hoog": float(v.mean() + fout)}
    return uit


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--cache", default=str(WORTEL / "cache"))
    a = p.parse_args()
    nu = bronnen.seizoen_van(dt.date.today())
    duels = bronnen.haal_historie(nu, a.cache)
    seizoenen = range(KIES[0], nu + 1)
    with ProcessPoolExecutor(4) as pool:
        per = dict(zip(seizoenen, pool.map(loop_seizoen, [duels] * len(seizoenen), seizoenen)))
    kies = [r for s in KIES for r in per[s]]
    test = [r for s in seizoenen if s not in KIES for r in per[s]]
    for naam, rijen in (("kies", kies), ("test", test)):
        if any(r["odds"] is None for r in rijen):
            print(naam, "zonder odds:", sum(r["odds"] is None for r in rijen), "duels, tellen niet mee")
    kies, test = ([r for r in x if r["odds"] is not None] for x in (kies, test))
    zonder, met = kies_gewichten(kies)
    print(f"Beste gewichten op {len(kies)} keuzeduels: zonder odds elo={zonder[1]:.2f} (log loss {zonder[0]:.4f});"
          f" met odds odds={met[1]:.2f} elo={met[2]:.2f} goals={1 - met[1] - met[2]:.2f} ({met[0]:.4f})")
    uit = {"gemaakt": dt.date.today().isoformat(), "test_vanaf": bronnen.seizoen_tekst(KIES[-1] + 1),
           "test_tot_en_met": max(r["duel"]["datum"] for r in test).isoformat(),
           "aantal_keuzeduels": len(kies), "aantal_testduels": len(test),
           "gewichten": {"zonder_odds": model.GEWICHT_ZONDER_ODDS, "met_odds": model.GEWICHT_MET_ODDS},
           "keuze": rapport(kies), "test": rapport(test),
           # het richtpunt (0,954 en 54%) kwam uit een test op 980 duels
           "eerste_980_testduels": rapport(test[:980]),
           "per_seizoen": {bronnen.seizoen_tekst(s): rapport([r for r in x if r["odds"] is not None])
                           for s, x in per.items()}}
    for deel in ("keuze", "test", "eerste_980_testduels"):
        print(f"\n{deel}")
        for n, w in uit[deel].items():
            print(f"  {n:36}", {a: round(b, 4) for a, b in w.items()})
    print("\nlog loss per seizoen (odds | zonder | met)")
    for s, w in uit["per_seizoen"].items():
        print(" ", s, *(f"{w[n]['log_loss']:.4f}" for n in ("alleen odds", "mix zonder odds", "mix met odds (startwaarde 65/25/10)")))
    print("rho laatst:", round(test[-1]["rho"], 3), " Elo-getallen:", test[-1]["logit"].round(3))
    (WORTEL / "docs" / "testresultaten.json").write_text(
        json.dumps(uit, indent=1, ensure_ascii=False), encoding="utf-8")
    return per


if __name__ == "__main__":
    main()
