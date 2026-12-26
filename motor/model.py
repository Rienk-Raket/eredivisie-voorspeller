"""Het rekenmodel: doelpunten, scores, Elo, odds en de eindmix.

Een wedstrijd is overal een dict met: datum, seizoen, thuis, uit, dg (goals thuis),
ug (goals uit) en odds (lijst van [thuis, gelijk, uit] per bookmaker).
Kansen staan altijd in de volgorde: winst thuis, gelijk, winst uit.
"""
import math

import numpy as np
from scipy.optimize import minimize, minimize_scalar

HALVERING_DAGEN = 365      # een duel van een jaar oud telt half mee
STRAF = 3.0                # trekt clubs met weinig duels naar het gemiddelde
MAX_GOALS = 10
ELO_START, ELO_NIEUW = 1500.0, 1420.0
ELO_THUIS, ELO_K = 50.0, 20.0
LOGIT_START = np.array([0.548, -0.621, 0.558])

GEWICHT_ZONDER_ODDS = {"elo": 0.70, "goals": 0.30}
# De startwaarde 65/25/10 was slechter dan alleen odds op 2020/21 t/m 2022/23.
# De beste keuze op die seizoenen was 100% odds (zie docs/testresultaten.json).
GEWICHT_MET_ODDS = {"odds": 1.0, "elo": 0.0, "goals": 0.0}

_k = np.arange(MAX_GOALS + 1)
_LOGFAC = np.array([math.lgamma(i + 1) for i in _k])


def sigmoid(z):
    return 1.0 / (1.0 + np.exp(-z))


# ---------- 1. Doelpunten ----------
class DoelpuntenModel:
    def __init__(self, duels, peildatum):
        """Leer aanval (a) en verdediging (d) per club, alleen van duels vóór peildatum."""
        duels = [w for w in duels if w["datum"] < peildatum]
        self.clubs = sorted({w["thuis"] for w in duels} | {w["uit"] for w in duels})
        self.nr = {c: i for i, c in enumerate(self.clubs)}
        n = len(self.clubs)
        h = np.array([self.nr[w["thuis"]] for w in duels])
        u = np.array([self.nr[w["uit"]] for w in duels])
        x = np.array([w["dg"] for w in duels], float)
        y = np.array([w["ug"] for w in duels], float)
        dagen = np.array([(peildatum - w["datum"]).days for w in duels], float)
        g = 0.5 ** (dagen / HALVERING_DAGEN)

        def verlies(p):
            mu, gamma, a, d = p[0], p[1], p[2:2 + n], p[2 + n:]
            ll, ln = mu + gamma + a[h] + d[u], mu + a[u] + d[h]
            lam, nu = np.exp(ll), np.exp(ln)
            waarde = np.sum(g * (lam - x * ll + nu - y * ln)) + STRAF * (a @ a + d @ d)
            rl, rn = g * (lam - x), g * (nu - y)      # afgeleiden, maakt het zoeken snel
            grad = np.concatenate([
                [rl.sum() + rn.sum(), rl.sum()],
                np.bincount(h, rl, n) + np.bincount(u, rn, n) + 2 * STRAF * a,
                np.bincount(u, rl, n) + np.bincount(h, rn, n) + 2 * STRAF * d,
            ])
            return waarde, grad

        start = np.zeros(2 + 2 * n)
        start[:2] = 0.2, 0.2
        r = minimize(verlies, start, jac=True, method="L-BFGS-B")
        if not r.success:
            raise RuntimeError(f"Doelpuntenmodel vond geen oplossing: {r.message}")
        self.mu, self.gamma = r.x[0], r.x[1]
        self.a, self.d = r.x[2:2 + n], r.x[2 + n:]

        # rho: kleine correctie op 0-0, 0-1, 1-0 en 1-1, apart geschat
        lam = np.exp(self.mu + self.gamma + self.a[h] + self.d[u])
        nu = np.exp(self.mu + self.a[u] + self.d[h])
        laag = (x <= 1) & (y <= 1)
        c = np.where(x == 0, np.where(y == 0, -lam * nu, lam), np.where(y == 0, nu, -1.0))[laag]
        gl = g[laag]
        self.rho = float(minimize_scalar(
            lambda r: -np.sum(gl * np.log(np.maximum(1 + c * r, 1e-9))),
            bounds=(-0.3, 0.2), method="bounded").x)

    def verwacht(self, thuis, uit):
        """Verwachte goals. Een club zonder historie telt als gemiddeld (0)."""
        def sterkte(lijst, club):
            return lijst[self.nr[club]] if club in self.nr else 0.0
        lam = math.exp(self.mu + self.gamma + sterkte(self.a, thuis) + sterkte(self.d, uit))
        nu = math.exp(self.mu + sterkte(self.a, uit) + sterkte(self.d, thuis))
        return lam, nu

    # ---------- 2. Scores ----------
    def scores(self, thuis, uit):
        """Tabel met de kans op elke score: rij = goals thuis, kolom = goals uit."""
        return score_tabel(*self.verwacht(thuis, uit), self.rho)


def score_tabel(lam, nu, rho):
    px = np.exp(_k * math.log(lam) - lam - _LOGFAC)
    py = np.exp(_k * math.log(nu) - nu - _LOGFAC)
    p = np.outer(px, py)
    p[0, 0] *= 1 - lam * nu * rho
    p[0, 1] *= 1 + lam * rho
    p[1, 0] *= 1 + nu * rho
    p[1, 1] *= 1 - rho
    p = np.maximum(p, 0)
    return p / p.sum()


def uitslag_kansen(p):
    return np.array([np.tril(p, -1).sum(), np.trace(p), np.triu(p, 1).sum()])


# ---------- 3. Elo ----------
class Elo:
    """Houdt de sterkte van clubs bij. Voer duels in op volgorde van datum."""

    def __init__(self):
        self.rating, self.seizoen, self.clubs_nu, self.clubs_vorig = {}, None, set(), None

    def nieuw_seizoen(self, seizoen, clubs):
        """Wie vorig seizoen niet in de Eredivisie speelde, begint op 1420."""
        eerste = self.seizoen is None
        for c in clubs:
            if eerste:
                self.rating[c] = ELO_START
            elif c not in self.clubs_nu:
                self.rating[c] = ELO_NIEUW
        self.seizoen, self.clubs_nu = seizoen, set(clubs)

    def verschil(self, thuis, uit):
        return self.rating[thuis] + ELO_THUIS - self.rating[uit]

    def verwerk(self, w):
        e = 1 / (1 + 10 ** (-self.verschil(w["thuis"], w["uit"]) / 400))
        saldo = w["dg"] - w["ug"]
        s = 1.0 if saldo > 0 else 0.5 if saldo == 0 else 0.0
        v = abs(saldo)
        g = 1.0 if v <= 1 else 1.5 if v == 2 else (11 + v) / 8
        stap = ELO_K * g * (s - e)
        self.rating[w["thuis"]] += stap
        self.rating[w["uit"]] -= stap


def elo_kansen(verschil, logit):
    b, c1, c2 = logit
    thuis = sigmoid(b * verschil / 100 + c1)
    uit = 1 - sigmoid(b * verschil / 100 + c2)
    return np.array([thuis, 1 - thuis - uit, uit])


def schat_logit(verschillen, uitslagen):
    """Schat de drie getallen van de Elo-formule. uitslag: 0 thuis, 1 gelijk, 2 uit."""
    z, k = np.asarray(verschillen) / 100, np.asarray(uitslagen)

    def verlies(p):
        thuis, niet_uit = sigmoid(p[0] * z + p[1]), sigmoid(p[0] * z + p[2])
        kans = np.choose(k, [thuis, niet_uit - thuis, 1 - niet_uit])
        return -np.log(np.maximum(kans, 1e-9)).sum()
    r = minimize(verlies, LOGIT_START, method="L-BFGS-B")
    return r.x


# ---------- 4. Odds ----------
def odds_kansen(odds):
    """Van odds per bookmaker naar één setje kansen (zonder winstmarge)."""
    goed = [o for o in odds if len(o) == 3 and all(q and q > 1 for q in o)]
    if not goed:
        return None
    p = 1 / np.array(goed, float)
    p /= p.sum(axis=1, keepdims=True)
    m = np.median(p, axis=0)
    return m / m.sum()


# ---------- 5. Eindmix ----------
def eindmix(elo, goals, odds=None):
    if odds is None:
        g = GEWICHT_ZONDER_ODDS
        p = g["elo"] * elo + g["goals"] * goals
    else:
        g = GEWICHT_MET_ODDS
        p = g["odds"] * odds + g["elo"] * elo + g["goals"] * goals
    return p / p.sum()


# ---------- Alles samen ----------
class Motor:
    """Getraind op alles vóór peildatum; geeft daarna per duel alle kansen."""

    def __init__(self, duels, peildatum, seizoen=None, clubs=None):
        self.duels = sorted((w for w in duels if w["datum"] < peildatum), key=lambda w: w["datum"])
        self.goals = DoelpuntenModel(self.duels, peildatum)
        self.elo, verschillen, uitslagen = elo_historie(self.duels, duels, seizoen, clubs)
        self.logit = schat_logit(verschillen, uitslagen)
        if seizoen is not None and seizoen != self.elo.seizoen:
            self.elo.nieuw_seizoen(seizoen, clubs)

    def voorspel(self, thuis, uit, odds=None):
        """odds = kansen uit odds_kansen(), of None als er nog geen odds zijn."""
        tabel = self.goals.scores(thuis, uit)
        lam, nu = self.goals.verwacht(thuis, uit)
        delen = {
            "elo": elo_kansen(self.elo.verschil(thuis, uit), self.logit),
            "goals": uitslag_kansen(tabel),
            "odds": odds,
        }
        return {"kansen": eindmix(**delen), "delen": delen, "tabel": tabel, "xg": (lam, nu)}


def uitslag(w):
    return 0 if w["dg"] > w["ug"] else 1 if w["dg"] == w["ug"] else 2


def elo_historie(duels, alle_duels, seizoen=None, clubs=()):
    """Loop alle duels langs. Het eerste seizoen is inlooptijd en telt niet mee voor de schatting.

    alle_duels levert alleen de deelnemers per seizoen; die zijn vóór de start al bekend.
    """
    deelnemers = {}
    for w in alle_duels:
        deelnemers.setdefault(w["seizoen"], set()).update((w["thuis"], w["uit"]))
    if seizoen is not None:                   # ook clubs die nog niet gespeeld hebben
        deelnemers.setdefault(seizoen, set()).update(clubs)
    elo, verschillen, uitslagen, eerste = Elo(), [], [], None
    for w in duels:
        if w["seizoen"] != elo.seizoen:
            elo.nieuw_seizoen(w["seizoen"], deelnemers[w["seizoen"]])
            eerste = eerste or w["seizoen"]
        if w["seizoen"] != eerste:
            verschillen.append(elo.verschil(w["thuis"], w["uit"]))
            uitslagen.append(uitslag(w))
        elo.verwerk(w)
    return elo, verschillen, uitslagen
