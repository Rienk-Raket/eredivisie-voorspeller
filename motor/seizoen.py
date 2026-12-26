"""Speelt de rest van het seizoen 10.000 keer na."""
import numpy as np


# Regels seizoen 2026/27 (gecontroleerd op 26-12-2026, bron: nl.wikipedia.org en en.wikipedia.org).
# Controleer dit elke zomer: het aantal Europese plekken kan veranderen.
REGELS = {
    "geldig_voor": 2026,
    "europa_direct": [1, 2, 3],        # 1 = Champions League, 2 = voorronde CL, 3 = voorronde Europa League
    "europa_playoffs": [4, 5, 6, 7],   # samen strijden zij om 1 ticket Conference League
    "nacompetitie": [16],
    "degradatie_direct": [17, 18],
}
AANTAL = 10_000


def simuleer(stand, resterend, playoff_winst, aantal=AANTAL, zaad=1):
    """stand: rijen met club, punten, saldo, voor. resterend: (thuis, uit, eindmix, scoretabel).

    playoff_winst[i][j] = kans dat club i thuis van club j wint in de play-offs.
    """
    rng = np.random.default_rng(zaad)
    clubs = [r["club"] for r in stand]
    nr = {c: i for i, c in enumerate(clubs)}
    n = len(clubs)
    punten, saldo, voor = (np.tile(np.array([r[k] for r in stand], float), (aantal, 1))
                           for k in ("punten", "saldo", "voor"))
    for thuis, uit, mix, tabel in resterend:
        h, u = nr[thuis], nr[uit]
        # Eerst de uitslag uit de eindmix...
        k = rng.choice(3, size=aantal, p=mix)
        x, y = np.zeros(aantal, int), np.zeros(aantal, int)
        # ...daarna een score die bij die uitslag past.
        for soort, deel in enumerate((np.tril(tabel, -1), np.diag(np.diag(tabel)), np.triu(tabel, 1))):
            hier = np.flatnonzero(k == soort)
            cel = rng.choice(deel.size, size=len(hier), p=deel.ravel() / deel.sum())
            x[hier], y[hier] = np.divmod(cel, deel.shape[1])
        punten[:, h] += np.where(k == 0, 3, np.where(k == 1, 1, 0))
        punten[:, u] += np.where(k == 2, 3, np.where(k == 1, 1, 0))
        saldo[:, h] += x - y
        saldo[:, u] += y - x
        voor[:, h] += x
        voor[:, u] += y

    # Volgorde: punten, doelsaldo, goals voor en daarna loten (onderling resultaat laten we weg)
    volgorde = np.lexsort((rng.random((aantal, n)), -voor, -saldo, -punten), axis=1)
    plek = np.empty_like(volgorde)
    np.put_along_axis(plek, volgorde, np.arange(1, n + 1), axis=1)

    # Play-offs om Europa: 4-7 en 5-6, hoogste club thuis, daarna een finale
    w = np.asarray(playoff_winst)
    p4, p5, p6, p7 = (volgorde[:, p - 1] for p in REGELS["europa_playoffs"])
    f1 = np.where(rng.random(aantal) < w[p4, p7], p4, p7)
    f2 = np.where(rng.random(aantal) < w[p5, p6], p5, p6)
    rij = np.arange(aantal)
    f1_hoger = plek[rij, f1] < plek[rij, f2]
    hoog, laag = np.where(f1_hoger, f1, f2), np.where(f1_hoger, f2, f1)
    ticket = np.where(rng.random(aantal) < w[hoog, laag], hoog, laag)
    ticket_kans = np.bincount(ticket, minlength=n) / aantal

    uit = []
    for i, c in enumerate(clubs):
        per_plek = np.bincount(plek[:, i], minlength=n + 1)[1:] / aantal

        def kans(plekken):
            return float(per_plek[[p - 1 for p in plekken]].sum())
        uit.append({
            "club": c,
            "titel": kans([1]),
            "europa": round(kans(REGELS["europa_direct"]) + float(ticket_kans[i]), 4),
            "europa_direct": round(kans(REGELS["europa_direct"]), 4),
            "playoffs_europa": round(kans(REGELS["europa_playoffs"]), 4),
            "nacompetitie": round(kans(REGELS["nacompetitie"]), 4),
            "degradatie_direct": round(kans(REGELS["degradatie_direct"]), 4),
            "verwachte_punten": round(float(punten[:, i].mean()), 1),
            "verwachte_plek": round(float(plek[:, i].mean()), 1),
            "kans_per_plek": [round(float(p), 4) for p in per_plek],
        })
    return uit


def winst_na_gelijk(mix):
    """Kans om door te gaan: winst, plus de helft van de gelijke spelen."""
    return float(mix[0] + mix[1] / 2)
