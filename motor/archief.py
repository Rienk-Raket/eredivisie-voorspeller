"""Bewaart elke voorspelling vóór de aftrap. Na de aftrap verandert er niets meer aan."""
import datetime as dt

MARGE = dt.timedelta(minutes=15)      # zo kort voor de aftrap wijzigen we al niets meer
VELDEN = ("kansen", "procent", "verwachte_goals", "top_scores", "zekerheid", "met_odds")


def tijd(tekst):
    return dt.datetime.fromisoformat(tekst)


def werk_bij(archief, duels, nu):
    """duels: alle duels van dit seizoen; komende duels hebben ook de voorspelling erbij."""
    for d in duels:
        if not d.get("aftrap"):
            continue
        oud = archief.get(d["id"])
        if oud and d["status"] == "POSTPONED":
            oud["uitgesteld"] = True          # niet begonnen, dus later opnieuw voorspellen mag
            continue
        open_ = nu + MARGE < tijd(d["aftrap"]) and (
            not oud or oud.get("uitgesteld") or nu + MARGE < tijd(oud["aftrap"]))
        if open_ and "kansen" in d and d["status"] in ("SCHEDULED", "TIMED"):
            archief[d["id"]] = {
                "id": d["id"], "thuis": d["thuis"], "uit": d["uit"], "aftrap": d["aftrap"],
                "voorspeld_op": nu.isoformat(timespec="seconds"), **{v: d[v] for v in VELDEN},
            }
        elif oud and d.get("dg") is not None and "uitslag" not in oud:
            # Alleen de uitslag komt erbij; de voorspelling zelf blijft staan.
            if tijd(oud["voorspeld_op"]) < tijd(d["aftrap"]):
                oud["uitslag"] = f"{d['dg']}-{d['ug']}"
                oud["goed"] = is_goed(oud["kansen"], d["dg"], d["ug"])
    return archief


def is_goed(kansen, dg, ug):
    echt = "thuis" if dg > ug else "gelijk" if dg == ug else "uit"
    return max(kansen, key=kansen.get) == echt


def samenvatting(regels, club=None):
    """Telling voor alle duels, of alleen voor één club."""
    klaar = [r for r in regels if "goed" in r and (club is None or club in (r["thuis"], r["uit"]))]
    goed = sum(r["goed"] for r in klaar)
    return {"aantal": len(klaar), "goed": goed,
            "procent_goed": round(100 * goed / len(klaar)) if klaar else None}
