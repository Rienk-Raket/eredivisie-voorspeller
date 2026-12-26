# Eredivisie-voorspeller met FC Groningen-widget

Elke ochtend rekent GitHub gratis de kansen voor alle Eredivisie-duels uit. De widget op je iPhone laat FC Groningen zien. De webapp toont alle clubs en duels: https://rienk-raket.github.io/eredivisie-voorspeller/

```
Python (dagelijks op GitHub)  ->  voorspellingen.json  ->  widget op je iPhone
                                                   ->  webapp in je browser
```

## Installeren

Je hebt twee gratis sleutels nodig. Een sleutel is een soort wachtwoord voor een databron. **Zet sleutels nooit in de code, in een chat of in een openbaar bestand.**

### Stap 1: sleutel voor programma en stand
1. Ga naar https://www.football-data.org/client/register en maak een gratis account.
2. Je krijgt de sleutel per e-mail ("API token").

### Stap 2: sleutel voor odds
1. Ga naar https://the-odds-api.com, klik op **Get API key** en kies het gratis pakket.
2. Je krijgt de sleutel per e-mail. De taak gebruikt hooguit 1 aanroep per dag.

### Stap 3: sleutels in GitHub zetten
1. Open deze repository op github.com terwijl je bent ingelogd.
2. Klik op **Settings** > **Secrets and variables** > **Actions** > **New repository secret**.
3. Maak deze twee, met precies deze namen:

| Name | Secret |
|---|---|
| `FOOTBALL_DATA_ORG_KEY` | de sleutel van football-data.org |
| `ODDS_API_KEY` | de sleutel van The Odds API |

### Stap 4: de taak een keer zelf starten
1. Klik op **Actions** > **Dagelijkse voorspelling** > **Run workflow** > **Run workflow**.
2. Wacht op het groene vinkje. Daarna draait de taak elke ochtend vanzelf (rond 6 of 7 uur, soms later).

Een rood kruis? Klik erop en lees de laatste regels. Bij "Onbekende clubnaam" zet je die naam in de tabel in `motor/clubs.py`. De oude voorspellingen blijven dan gewoon online staan.

### Stap 5: de widget op je iPhone
1. Installeer **Scriptable** uit de App Store (gratis, versie 1.8 of nieuwer).
2. Open op je iPhone het bestand `widget/fc-groningen.js` in deze repository en kopieer alle tekst.
3. Open Scriptable, tik op **+**, plak de tekst en noem het script `FC Groningen`.
4. Tik op de startknop. Je ziet nu een voorbeeld van de widget.
5. Ga naar je beginscherm, houd een lege plek ingedrukt, tik op **Wijzig** > **Voeg widget toe** en zoek **Scriptable**.
6. Kies het **grote** formaat en voeg de widget toe.
7. Houd de widget ingedrukt, tik op **Wijzig widget** en stel in:
   - **Script**: `FC Groningen`
   - **When Interacting**: `Run Script` (anders werkt de knop niet)
   - **Parameter**: laat leeg voor FC Groningen

**Andere clubs bekijken?** Voeg nog een grote Scriptable-widget toe met hetzelfde script en vul bij **Parameter** in:

| Parameter | Wat je krijgt |
|---|---|
| `wissel` | knoppen **‹ Club** en **Club ›** om door alle 18 clubs te bladeren (op alfabet) |
| een clubnaam, zoals `Ajax` | een widget die altijd die club toont |

Elke soort widget onthoudt zijn eigen weergave. Vul je twee keer hetzelfde in, dan bladeren die twee samen.

## De webapp

Open https://rienk-raket.github.io/eredivisie-voorspeller/ in Safari of een andere browser. Je hoeft niets te installeren. Kies bovenin een club of **Alle clubs**; die keuze wordt onthouden. De achtergrond krijgt de kleur van de club.

| Weergave | Wat je ziet |
|---|---|
| Duels | komende duels met kansen, verwachte goals, top 3 scores en zekerheid |
| Stand | de volledige stand, met de plekken voor Europa, play-offs en degradatie |
| Seizoen | kans op titel, Europa, nacompetitie en degradatie, verwachte plek en punten |
| Trackrecord | echte voorspellingen, en apart daaronder de terugtest |
| Weetjes | moeilijkste en makkelijkste tegenstander, onderlinge duels, records en reeksen sinds 1993/94 |
| Model | hoe goed het model was op oude seizoenen |

**Zo werkt het:**
- Tik op een kaart om hem open of dicht te vouwen.
- Tik op een titel of een stapel om de kaarten uit te waaieren of weer op een stapel te leggen.
- Met de ronde knoppen filter en sorteer je. De kaarten schuiven dan naar hun nieuwe plek.
- De clubkiezer sluit je met het kruisje, naast het venster tikken of omlaag vegen.
- Staat op je iPhone **Verminder beweging** aan (Instellingen > Toegankelijkheid > Beweging), dan verandert alles direct, zonder animatie.

**Als app op je beginscherm:** tik in Safari op de deelknop en kies **Zet op beginscherm**.

Na het eerste bezoek opent de webapp ook zonder internet. Je ziet dan de laatste data met **oud** erbij.

Zelf iets aanpassen? Bekijk het resultaat op je computer met `python -m http.server -d docs` en open http://localhost:8000. Dubbelklikken op `index.html` werkt niet, want dan mag de browser de voorspellingen niet lezen.

## Wat betekent wat?

- **Zekerheid**: de hoogste van de drie kansen. Laag is onder 45%, midden 45-65%, hoog vanaf 65%.
- **Kans op Europa**: plek 1 t/m 3, of de play-offs winnen vanaf plek 4 t/m 7. Het Europese ticket voor de bekerwinnaar telt niet mee. Bij gelijke punten, doelsaldo en goals wordt geloot.
- **Trackrecord**: echte voorspellingen, vastgelegd voor de aftrap. Tot 15 minuten voor de aftrap wordt een voorspelling elke dag ververst, daarna verandert hij niet meer.
- **Terugtest**: achteraf nagerekend met alleen data van voor de wedstrijddag. De widget toont dit tot de eerste echte voorspelling is afgelopen.
- **oud**: laden lukte niet, of de data is ouder dan 36 uur.

## Hoe goed is het model?

Gekozen op 2020/21 t/m 2022/23 (918 duels), getest op 2023/24 t/m 20 december 2026 (1069 duels). Log loss: lager is beter.

| | Log loss | Goed |
|---|---|---|
| Vaste gemiddelden | 1,077 | 43,0% |
| Mix zonder odds (70% Elo, 30% doelpunten) | 0,962 | 53,7% |
| Mix met odds, startwaarde 65/25/10 | 0,953 | 53,9% |
| Alleen odds | 0,952 | 54,7% |

**De mix met odds is niet beter dan alleen odds.** Op de keuzeseizoenen was 100% odds het beste gewicht, dus dat gebruikt het systeem zodra er odds zijn. Zonder odds geldt de mix van Elo en doelpunten. De scores komen altijd uit het doelpuntenmodel.

## Elke zomer controleren

Het aantal Europese plekken kan veranderen. Pas dan `REGELS` in `motor/seizoen.py` aan, met het nieuwe jaar bij `geldig_voor`. Tot die tijd geeft de taak een waarschuwing.

**Clubkleuren** staan in `motor/kleuren.py`. Pas je er een aan, dan krijgen de widget en de webapp hem bij de volgende dagelijkse taak.

## Bestanden

| Map | Inhoud |
|---|---|
| `motor/` | rekenmodel, databronnen en dagelijkse taak |
| `widget/` | het script voor Scriptable |
| `docs/` | wat online komt: de webapp (`index.html`, `stijl.css`, `app.js`, `veer.js` voor de beweging, `sw.js`), voorspellingen, weetjes en testresultaten |
| `data/` | archief met voorspellingen, de odds van vandaag en oude uitslagen (1993-2017) |
| `tests/` | controles: `python -m pytest tests` en `node tests/test_widget.mjs` |

Zelf de test op oude seizoenen draaien: `pip install -r requirements.txt` en daarna `python -m motor.terugtest`.

Bronnen: football-data.co.uk, football-data.org en The Odds API. FotMob weigert automatische toegang en wordt daarom niet gebruikt; clublogo's komen van football-data.org. Dit is een hobbyproject en geen gokadvies.
