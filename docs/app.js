// Eredivisie-voorspeller: webapp zonder framework.
// De app rekent geen kansen uit: hij toont alleen wat in voorspellingen.json staat.

// ===== INSTELLINGEN =====
const BESTAND = "voorspellingen.json"
const WEETJES = "weetjes.json"  // los bestand, zodat de widget niet meer hoeft te downloaden
const STANDAARD_CLUB = "FC Groningen"
const ALLE = "alle"            // de keuze "Alle clubs"
const GROEN = { boven: "#0B5D34", midden: "#052A18", accent: "#4ADE80" }   // voor "Alle clubs"
const OUD_NA_UREN = 36         // daarna staat er "oud" bij, net als in de widget
const WEERGAVEN = { duels: toonDuels, stand: toonStand, seizoen: toonSeizoen, trackrecord: toonTrackrecord, weetjes: toonWeetjes, model: toonModel }
// ========================

const vind = id => document.getElementById(id)

// ---------- Opslag in de browser ----------
// try/catch: in een privévenster kan opslaan verboden zijn. De app werkt dan nog wel.
function lees(naam) {
  try { return JSON.parse(localStorage.getItem(naam)) } catch (e) { return null }
}
function bewaar(naam, inhoud) {
  try { localStorage.setItem(naam, JSON.stringify(inhoud)) } catch (e) { /* dan niet */ }
}

// ---------- 1. Beginnen met de data van de vorige keer ----------
let data = lees("data")
if (!isGoed(data)) data = null
let club = lees("club") || STANDAARD_CLUB
let weetjes = lees("weetjes")
let tegenstander = null         // gekozen club bij "Onderling" in het tabblad Weetjes
let mislukt = false
let bezig = false
let laatstGeprobeerd = 0

function isGoed(d) {
  return Boolean(d) && ["clubs", "komende_duels", "stand", "seizoenskansen"].every(k => Array.isArray(d[k]))
    && Boolean(d.trackrecord && d.terugtest)
}

// ---------- 2. Nieuwe data ophalen ----------
async function laad() {
  if (bezig) return
  bezig = true
  laatstGeprobeerd = Date.now()
  try {
    // "no-cache": vraag altijd of er een nieuwere versie is. Na 10 seconden stoppen we.
    const antwoord = await fetch(BESTAND, { cache: "no-cache", signal: AbortSignal.timeout(10000) })
    if (!antwoord.ok) throw new Error("status " + antwoord.status)
    const nieuw = await antwoord.json()
    if (!isGoed(nieuw)) throw new Error("onbekende inhoud")
    data = nieuw
    mislukt = false
    bewaar("data", data)
  } catch (fout) {
    console.warn("Laden mislukt:", fout)
    mislukt = true             // de oude data blijft gewoon staan
  }
  // De weetjes zijn extra: lukt dit niet, dan werkt de rest gewoon door
  try {
    const antwoord = await fetch(WEETJES, { cache: "no-cache", signal: AbortSignal.timeout(10000) })
    if (!antwoord.ok) throw new Error("status " + antwoord.status)
    const nieuw = await antwoord.json()
    if (!nieuw.clubs || !nieuw.eredivisie) throw new Error("onbekende inhoud")
    weetjes = nieuw
    bewaar("weetjes", weetjes)
  } catch (fout) {
    console.warn("Weetjes laden mislukt:", fout)
  }
  bezig = false
  teken()
}

// ---------- 3. Tekenen ----------
function teken() {
  const weergave = WEERGAVEN[location.hash.slice(1)] ? location.hash.slice(1) : "duels"
  document.querySelectorAll("#menu a").forEach(a => {
    if (a.hash === "#" + weergave) a.setAttribute("aria-current", "page")
    else a.removeAttribute("aria-current")
  })
  tekenKop()
  if (data) vind("inhoud").replaceChildren(...WEERGAVEN[weergave]().filter(Boolean))
}

function tekenKop() {
  const opnieuw = maak("button", { type: "button", onclick: () => { opnieuw.textContent = "Bezig…"; laad() } }, "Opnieuw proberen")
  if (!data) {
    vind("versheid").textContent = mislukt ? "Geen data" : "Laden…"
    vind("melding").replaceChildren(...(mislukt ? [maak("div", { class: "vlak waarschuwing" },
      maak("h2", {}, "Nog geen data"),
      maak("p", {}, "De voorspellingen konden niet worden geladen. Controleer je internet en probeer het opnieuw."),
      opnieuw)] : []))
    return
  }
  const uren = (Date.now() - new Date(data.bijgewerkt)) / 3600000
  const oud = mislukt || uren > OUD_NA_UREN
  vind("versheid").textContent = `${oud ? "oud · " : ""}Bijgewerkt ${datum(data.bijgewerkt, true)}`
  vind("melding").replaceChildren(...(oud ? [maak("div", { class: "vlak waarschuwing" },
    maak("p", {}, mislukt
      ? "Oud: laden lukte niet. Je ziet de laatst opgeslagen data."
      : "Oud: er is al meer dan 36 uur geen nieuwe voorspelling gemaakt."),
    opnieuw)] : []))

  // Keuzelijst met clubs. Staat de gekozen club niet meer in de Eredivisie, dan tonen we alle clubs.
  const namen = data.clubs.map(c => c.naam)
  if (club !== ALLE && !namen.includes(club)) club = namen.includes(STANDAARD_CLUB) ? STANDAARD_CLUB : ALLE
  vind("club").replaceChildren(maak("option", { value: ALLE }, "Alle clubs"), ...namen.map(n => maak("option", { value: n }, n)))
  vind("club").value = club
  kleur((data.clubs.find(c => c.naam === club) || {}).kleuren || GROEN)
  vind("keuze-logo").replaceChildren(...(club === ALLE ? [] : [logo(club)]))
  vind("bronnen").textContent = `Seizoen ${data.seizoen}. Bronnen: ${(data.bronnen || []).map(b => `${b.naam} (${b.status})`).join(", ")}.`
}

// Geef de pagina de kleuren van de gekozen club; stijl.css gebruikt deze drie waarden
function kleur(k) {
  for (const naam of ["boven", "midden", "accent"]) document.documentElement.style.setProperty("--" + naam, k[naam])
  document.querySelector("meta[name=theme-color]").content = k.boven
}

const vanClub = d => club === ALLE || d.thuis === club || d.uit === club

// ---------- Weergave 1: komende duels ----------
function toonDuels() {
  // Een duel dat al begonnen is, is niet meer "komend". Dat kan gebeuren bij oude data.
  const duels = data.komende_duels.filter(d => vanClub(d) && (d.uitgesteld || !d.aftrap || new Date(d.aftrap) > new Date()))
  const titel = maak("h2", {}, club === ALLE ? "Komende duels" : `Komende duels van ${club}`)
  if (!duels.length) {
    return [titel, leeg("Geen komende duels bekend", "Zodra het programma bekend is, staan de voorspellingen hier.")]
  }
  return [titel, lijst(duels, duelKaart, "kaarten", club === ALLE ? 9 : 6, "duels"), uitlegZekerheid()]
}

function duelKaart(d) {
  const p = d.procent
  return maak("li", { class: "vlak" },
    maak("p", { class: "zacht" }, [d.ronde ? `Speelronde ${d.ronde}` : "", wanneer(d)].filter(Boolean).join(" · ")),
    maak("h3", { class: "ploegen" }, 
      maak("span", {}, clubNaam(d.thuis), maak("small", {}, " thuis ")),
      maak("span", {}, clubNaam(d.uit), maak("small", {}, " uit "))),
    maak("div", { class: "kansen" },
      maak("div", {}, maak("b", {}, `${p.thuis}%`), maak("small", {}, `${kort(d.thuis)} wint`)),
      maak("div", {}, maak("b", {}, `${p.gelijk}%`), maak("small", {}, "Gelijk")),
      maak("div", {}, maak("b", {}, `${p.uit}%`), maak("small", {}, `${kort(d.uit)} wint`))),
    balk(p),
    maak("dl", { class: "feiten" },
      maak("dt", {}, "Verwachte goals"),
      maak("dd", {}, `${getal(d.verwachte_goals.thuis, 2)} – ${getal(d.verwachte_goals.uit, 2)}`),
      maak("dt", {}, "Top 3 scores"),
      maak("dd", {}, ...d.top_scores.map(s => maak("div", {}, `${s.score} (${procent(s.kans)})`))),
      maak("dt", {}, "Zekerheid"),
      maak("dd", {}, hoofdletter(d.zekerheid), maak("small", {}, d.met_odds ? "Op basis van odds" : "Nog zonder odds"))))
}

// De balk herhaalt de percentages erboven, in dezelfde volgorde. Een schermlezer slaat hem over.
function balk(p) {
  const b = maak("div", { class: "balk", "aria-hidden": "true" })
  for (const deel of [p.thuis, p.gelijk, p.uit]) {
    const i = maak("i")
    i.style.flex = `${deel} 1 0`
    b.append(i)
  }
  return b
}

function wanneer(d) {
  if (d.uitgesteld) return "Uitgesteld, nieuwe datum volgt"
  if (!d.aftrap) return "Datum volgt"
  return datum(d.aftrap, d.tijd_bekend) + (d.tijd_bekend ? "" : ", tijd volgt")
}

function uitlegZekerheid() {
  return maak("p", { class: "vlak zacht" }, "Zekerheid is de hoogste van de drie kansen: laag is onder 45%, midden is 45 tot 65%, hoog is vanaf 65%. Bij scores staat het thuisteam altijd eerst.")
}

// ---------- Weergave 2: stand ----------
function toonStand() {
  const titel = maak("h2", {}, `Stand ${data.seizoen}`)
  if (!data.stand.length) return [titel, leeg("Nog geen stand", "De stand verschijnt zodra het seizoen is begonnen.")]
  const regels = data.regels || {}
  const zones = [["europa_direct", "Europa"], ["europa_playoffs", "play-offs om Europa"], ["nacompetitie", "nacompetitie"], ["degradatie_direct", "directe degradatie"]]
  const zoneVan = plek => (zones.find(([k]) => (regels[k] || []).includes(plek)) || [null, "veilig"])

  // Bij elke nieuwe zone komt er een tussenkopje met woorden, dus niet alleen een kleur
  const rijen = []
  let vorige = null
  data.stand.forEach(r => {
    const [sleutel, naam] = zoneVan(r.plek)
    if (naam !== vorige) {
      const plekken = sleutel ? regels[sleutel] : data.stand.map(x => x.plek).filter(x => !zoneVan(x)[0])
      rijen.push(maak("tr", {}, maak("th", { class: "zone", colspan: 10, scope: "colgroup" }, `${bereik(plekken)}: ${naam}`)))
      vorige = naam
    }
    const eigen = r.club === club
    rijen.push(maak("tr", { class: eigen ? "gekozen" : "" },
      maak("td", { class: "links" }, r.plek),
      maak("th", { class: "links", scope: "row" }, clubNaam(r.club),
        maak("span", { class: "smal" }, `${r.winst}W ${r.gelijk}G ${r.verlies}V · ${r.voor}-${r.tegen}`)),
      maak("td", {}, r.gespeeld),
      ...[r.winst, r.gelijk, r.verlies, r.voor, r.tegen].map(x => maak("td", { class: "breed" }, x)),
      maak("td", {}, r.saldo > 0 ? `+${r.saldo}` : r.saldo),
      maak("td", { class: "punten" }, r.punten + (r.aftrek ? "*" : ""))))
  })
  const kop = [["#", "Plek", "links"], ["Club", "Club", "links"], ["Gsp", "Gespeeld"], ["W", "Winst", "breed"], ["G", "Gelijk", "breed"],
    ["V", "Verlies", "breed"], ["Voor", "Goals voor", "breed"], ["Tegen", "Goals tegen", "breed"], ["Saldo", "Doelsaldo"], ["Ptn", "Punten"]]
  const aftrek = data.stand.filter(r => r.aftrek)
  return [titel,
    maak("table", {},
      maak("thead", {}, maak("tr", {}, ...kop.map(([t, lang, c]) => maak("th", { class: c || "", scope: "col", "aria-label": lang }, t)))),
      maak("tbody", {}, ...rijen)),
    aftrek.length ? maak("p", { class: "vlak" }, `* Punten in mindering: ${aftrek.map(r => `${r.club} ${r.aftrek}`).join(", ")}.`) : null,
    uitlegRegels()]
}

const bereik = p => p.length === 1 ? `Plek ${p[0]}` : `Plek ${p[0]} t/m ${p[p.length - 1]}`

function uitlegRegels() {
  const r = data.regels
  if (!r) return null
  return maak("p", { class: "vlak zacht" }, r.uitleg + (r.gecontroleerd_voor_dit_seizoen ? "" : " Let op: deze regels zijn nog niet gecontroleerd voor dit seizoen."))
}

// ---------- Weergave 3: seizoenskansen ----------
function toonSeizoen() {
  if (!data.seizoenskansen.length) {
    return [maak("h2", {}, "Seizoenskansen"), leeg("Geen seizoenskansen bekend", "Ze verschijnen zodra het programma bekend is.")]
  }
  const uit = []
  const s = data.seizoenskansen.find(r => r.club === club)
  const nu = data.stand.find(r => r.club === club)
  if (s) {
    uit.push(maak("h2", {}, `Seizoenskansen van ${club}`), maak("div", { class: "tegels" },
      tegel("Titel", procent(s.titel)),
      tegel("Europa", procent(s.europa), `Kans op play-offs: ${procent(s.playoffs_europa)}`),
      tegel("Nacompetitie", procent(s.nacompetitie)),
      tegel("Directe degradatie", procent(s.degradatie_direct)),
      tegel("Verwachte plek", getal(s.verwachte_plek, 1), nu ? `Nu ${nu.plek}e` : ""),
      tegel("Verwachte punten", getal(s.verwachte_punten, 1), nu ? `Nu ${nu.punten}` : "")))
  }
  const kop = ["Titel", "Europa", "Nacomp.", "Degr.", "Plek", "Punten"]
  uit.push(maak("h2", {}, "Alle clubs"),
    maak("p", { class: "zacht" }, "Nacomp. = nacompetitie, Degr. = directe degradatie. Plek en Punten zijn de verwachting aan het einde van het seizoen. Op een smal scherm kun je de tabel opzij schuiven."),
    maak("div", { class: "schuif", tabindex: 0, role: "region", "aria-label": "Seizoenskansen van alle clubs" },
      maak("table", { class: "seizoentabel" },
        maak("thead", {}, maak("tr", {}, maak("th", { class: "links", scope: "col" }, "Club"), ...kop.map(k => maak("th", { scope: "col" }, k)))),
        maak("tbody", {}, ...data.seizoenskansen.map(r => maak("tr", { class: r.club === club ? "gekozen" : "" },
          maak("th", { class: "links", scope: "row" }, clubNaam(r.club)),
          ...[r.titel, r.europa, r.nacompetitie, r.degradatie_direct].map(k => maak("td", {}, procent(k))),
          maak("td", {}, getal(r.verwachte_plek, 1)),
          maak("td", {}, getal(r.verwachte_punten, 1))))))),
    uitlegRegels())
  return uit
}

// ---------- Weergave 4: trackrecord en terugtest ----------
function toonTrackrecord() {
  return [
    maak("section", { class: "vlak echt" }, maak("span", { class: "label groen" }, "Echt"),
      maak("h2", {}, "Trackrecord"),
      ...resultaten(data.trackrecord, "Nog geen echte voorspelling afgelopen", "Na het eerstvolgende gespeelde duel verschijnt hier of de voorspelling goed was.")),
    maak("section", { class: "vlak terugtest" }, maak("span", { class: "label" }, "Achteraf nagerekend"),
      maak("h2", {}, "Terugtest"),
      ...resultaten(data.terugtest, "Nog geen duels in de terugtest", "Dit vult zich zodra er dit seizoen duels zijn gespeeld.")),
  ]
}

function resultaten(deel, leegTitel, leegTekst) {
  const uit = [maak("p", { class: "zacht" }, deel.uitleg)]
  const alle = deel.alle_clubs
  const r = club === ALLE ? alle : deel.per_club[club]
  const duels = deel.duels.filter(vanClub)
  if (r && r.aantal) {
    uit.push(maak("div", { class: "tegels" },
      tegel(club === ALLE ? "Alle clubs" : club, `${r.procent_goed}%`, `goed: ${r.goed} van ${r.aantal} duels`),
      club === ALLE ? null : tegel("Alle clubs", `${alle.procent_goed}%`, `goed: ${alle.goed} van ${alle.aantal} duels`)))
  } else {
    uit.push(leeg(leegTitel, leegTekst))
    if (club !== ALLE && alle.aantal) uit.push(maak("p", {}, `Alle clubs samen: ${alle.procent_goed}% goed, ${alle.goed} van ${alle.aantal} duels.`))
  }
  if (duels.length) uit.push(lijst(duels, uitslagRij, "uitslagen", 5, "uitslagen"))
  return uit
}

function uitslagRij(d) {
  return maak("li", {},
    maak("div", {},
      maak("span", { class: "eigen" }, `${kort(d.thuis)} ${d.uitslag} ${kort(d.uit)}`),
      maak("small", { class: "zacht", style: "display:block" }, `${datum(d.aftrap, false)} · Voorspeld: ${tip(d)}`)),
    maak("b", { class: d.goed ? "groen" : "" }, d.goed ? "✓ Goed" : "✗ Fout"))
}

// De uitslag met de hoogste kans
function tip(d) {
  const p = d.procent
  if (p.gelijk >= p.thuis && p.gelijk >= p.uit) return `gelijk (${p.gelijk}%)`
  return p.thuis >= p.uit ? `winst ${kort(d.thuis)} (${p.thuis}%)` : `winst ${kort(d.uit)} (${p.uit}%)`
}

// ---------- Weergave 5: weetjes ----------
function toonWeetjes() {
  if (!weetjes) {
    return [maak("h2", {}, "Weetjes"), leeg(bezig ? "Weetjes laden…" : "Geen weetjes beschikbaar", "Ze verschijnen zodra het bestand is geladen.")]
  }
  const uitleg = maak("p", { class: "vlak zacht" }, weetjes.uitleg)
  const c = weetjes.clubs[club]
  if (!c) {
    const e = weetjes.eredivisie
    return [maak("h2", {}, "Weetjes over de Eredivisie"),
      maak("p", { class: "zacht" }, `Uit ${weetjes.aantal_duels.toLocaleString("nl-NL")} duels sinds ${weetjes.vanaf}. Kies bovenin een club voor clubweetjes en onderlinge duels.`),
      weetjesTegels(e.weetjes),
      maak("h2", {}, "Grootste uitslagen"), duelLijst(e.grootste_zeges),
      maak("h2", {}, "Duels met de meeste goals"), duelLijst(e.meeste_goals), uitleg]
  }

  const nu = c.tegenstanders.filter(t => weetjes.clubs[t.club])
  const vroeger = c.tegenstanders.filter(t => !weetjes.clubs[t.club])
  return [maak("h2", {}, `Weetjes over ${club}`),
    maak("p", { class: "zacht" }, `Uit ${c.duels} duels in ${c.seizoenen} seizoenen: ${c.winst} gewonnen, ${c.gelijk} gelijk, ${c.verlies} verloren. Doelpunten: ${c.voor} voor en ${c.tegen} tegen.`),
    weetjesTegels(c.weetjes),
    maak("h2", {}, "Onderling"), onderling(c.tegenstanders, nu, vroeger),
    maak("h2", {}, "Van moeilijk naar makkelijk"),
    maak("p", { class: "zacht" }, `Bovenaan staat de club waartegen ${club} de minste punten per duel haalt. Bij weinig duels zegt dat niet veel.`),
    tegenTabel(nu),
    vroeger.length ? maak("details", { class: "vlak" },
      maak("summary", {}, "Clubs die nu niet in de Eredivisie spelen"), tegenTabel(vroeger)) : null,
    uitleg]
}

function weetjesTegels(rij) {
  return maak("div", { class: "tegels weetjes" }, ...rij.map(w => tegel(w.titel, w.waarde, w.tekst)))
}

function duelLijst(duels) {
  return maak("ol", { class: "uitslagen" }, ...duels.map(d => maak("li", {},
    maak("span", {}, d.duel), maak("small", {}, datum(d.datum, false, true)))))
}

// Kies een tegenstander en zie alle onderlinge duels op een rij
function onderling(alle, nu, vroeger) {
  if (!alle.length) return leeg("Nog geen duels", "Deze club heeft nog niet gespeeld.")
  if (!alle.some(t => t.club === tegenstander)) {
    // Begin met de eerstvolgende tegenstander, want die is nu het interessantst
    const duel = data.komende_duels.find(d => vanClub(d) && new Date(d.aftrap) > new Date())
    const volgende = duel && (duel.thuis === club ? duel.uit : duel.thuis)
    tegenstander = (alle.find(t => t.club === volgende) || alle[0]).club
  }
  const opNaam = rij => rij.map(t => t.club).sort((a, b) => a.localeCompare(b, "nl")).map(n => maak("option", { value: n }, n))
  const keuze = maak("select", { id: "tegenstander" },
    maak("optgroup", { label: "Nu in de Eredivisie" }, ...opNaam(nu)),
    vroeger.length ? maak("optgroup", { label: "Eerder in de Eredivisie" }, ...opNaam(vroeger)) : null)
  keuze.value = tegenstander
  const vak = maak("div", { "aria-live": "polite" })
  const vul = () => vak.replaceChildren(...onderlingVak(alle.find(t => t.club === tegenstander)))
  keuze.addEventListener("change", () => { tegenstander = keuze.value; vul() })
  vul()
  return maak("div", { class: "vlak" },
    maak("div", { class: "keuze" }, maak("label", { for: "tegenstander" }, "Tegen"), keuze), vak)
}

function onderlingVak(t) {
  const soort = { W: "✓ Winst", G: "= Gelijk", V: "✗ Verlies" }
  return [
    maak("div", { class: "kansen" },
      maak("div", {}, maak("b", {}, t.winst), maak("small", {}, `${kort(club)} won`)),
      maak("div", {}, maak("b", {}, t.gelijk), maak("small", {}, "Gelijk")),
      maak("div", {}, maak("b", {}, t.verlies), maak("small", {}, `${kort(t.club)} won`))),
    balk({ thuis: t.winst, gelijk: t.gelijk, uit: t.verlies }),
    maak("dl", { class: "feiten" },
      maak("dt", {}, "Duels"), maak("dd", {}, t.duels),
      maak("dt", {}, "Doelpunten"), maak("dd", {}, `${t.voor} – ${t.tegen}`),
      maak("dt", {}, "Punten per duel"), maak("dd", {}, getal(t.punten_per_duel, 2)),
      maak("dt", {}, "Grootste zege"), maak("dd", {}, t.grootste_zege || "Nog nooit gewonnen"),
      maak("dt", {}, "Grootste nederlaag"), maak("dd", {}, t.grootste_nederlaag || "Nog nooit verloren")),
    maak("h3", {}, t.laatste.length === 1 ? "Laatste duel" : `Laatste ${t.laatste.length} duels`),
    maak("ul", { class: "uitslagen" }, ...t.laatste.map(d => maak("li", {},
      maak("div", {}, d.duel, maak("small", { style: "display:block" }, datum(d.datum, false, true))),
      maak("b", { class: d.soort === "W" ? "groen" : "" }, soort[d.soort]))))]
}

function tegenTabel(rij) {
  const kop = [["Club", "Club", "links"], ["Dls", "Duels"], ["W", "Winst"], ["G", "Gelijk"], ["V", "Verlies"], ["P/D", "Punten per duel"]]
  return maak("table", { class: "tegentabel" },
    maak("thead", {}, maak("tr", {}, ...kop.map(([t, lang, c]) => maak("th", { class: c || "", scope: "col", "aria-label": lang }, t)))),
    maak("tbody", {}, ...rij.map(t => maak("tr", {}, maak("th", { class: "links", scope: "row" }, clubNaam(t.club)),
      ...[t.duels, t.winst, t.gelijk, t.verlies].map(x => maak("td", {}, x)),
      maak("td", { class: "punten" }, getal(t.punten_per_duel, 2))))))
}

// ---------- Weergave 6: modeltest ----------
function toonModel() {
  const m = data.modeltest
  const titel = maak("h2", {}, "Hoe goed is het model?")
  if (!m || !m.test) return [titel, leeg("Geen modeltest beschikbaar", "De testresultaten staan nog niet in het bestand.")]
  const g = m.gewichten
  const v = m.test.verschil_startmix_en_odds
  return [titel,
    maak("p", {}, `Getest op ${m.aantal_testduels} duels, van seizoen ${m.test_vanaf} tot en met ${datum(m.test_tot_en_met, false, true)}. Dit gaat over alle clubs samen.`),
    testTabel(m.test),
    maak("div", { class: "vlak" },
      maak("p", {}, maak("b", {}, "Log loss"), " meet hoe goed de kansen zelf klopten. Lager is beter."),
      maak("p", {}, maak("b", {}, "Goed"), " is hoe vaak de uitslag met de hoogste kans ook echt gebeurde.")),
    g ? maak("div", { class: "vlak" },
      maak("h3", {}, "Wat gebruikt het model nu?"),
      maak("p", {}, `Met odds: ${gewichten(g.met_odds)}.`),
      maak("p", {}, `Zonder odds: ${gewichten(g.zonder_odds)}.`),
      maak("p", { class: "zacht" }, "De scores komen altijd uit het doelpuntenmodel.")) : null,
    v ? maak("div", { class: "vlak" },
      maak("h3", {}, "Helpt mixen met odds?"),
      maak("p", {}, `Het verschil in log loss tussen de startmix en alleen odds is ${getal(v.gemiddeld, 4)}. Boven 0 betekent dat alleen odds beter was.`),
      maak("p", { class: "zacht" }, `Onzekerheid (95%): van ${getal(v.laag, 4)} tot ${getal(v.hoog, 4)}. Ligt 0 daartussen, dan is het verschil niet duidelijk.`)) : null,
    m.keuze ? maak("details", { class: "vlak" },
      maak("summary", {}, "Resultaten op de keuzeseizoenen"),
      maak("p", { class: "zacht" }, `Op deze ${m.aantal_keuzeduels} oudere duels zijn de gewichten gekozen. Ze tellen niet mee in de test hierboven.`),
      testTabel(m.keuze)) : null]
}

function testTabel(deel) {
  const rijen = Object.entries(deel).filter(([, r]) => r.log_loss !== undefined)
  return maak("div", { class: "schuif" }, maak("table", {},
    maak("thead", {}, maak("tr", {}, maak("th", { class: "links", scope: "col" }, "Methode"), maak("th", { scope: "col" }, "Log loss"), maak("th", { scope: "col" }, "Goed"))),
    maak("tbody", {}, ...rijen.map(([naam, r]) => maak("tr", {},
      maak("th", { class: "links", scope: "row" }, hoofdletter(naam)),
      maak("td", {}, getal(r.log_loss, 3)), maak("td", {}, `${getal(r.procent_goed, 1)}%`))))))
}

function gewichten(g) {
  const namen = { odds: "odds", elo: "Elo", goals: "doelpuntenmodel" }
  return Object.entries(g).filter(([, w]) => w > 0).map(([k, w]) => `${procent(w)} ${namen[k] || k}`).join(" en ")
}

// ---------- Bouwstenen ----------
// Maakt een HTML-element. Tekst gaat er altijd als gewone tekst in, dus nooit als code.
function maak(soort, eigenschappen = {}, ...inhoud) {
  const el = document.createElement(soort)
  for (const [k, v] of Object.entries(eigenschappen)) {
    if (k === "onclick") el.addEventListener("click", v)
    else if (v !== "") el.setAttribute(k, v)
  }
  el.append(...inhoud.filter(x => x !== null && x !== undefined))
  return el
}

// Lijst die begint met een paar regels. De knop zet er steeds een paar bij.
function lijst(items, maakRegel, klasse, stap, woord) {
  const ul = maak("ul", { class: klasse })
  const knop = maak("button", { type: "button", onclick: () => meer(true) })
  let getoond = 0
  function meer(getikt) {
    const nieuw = items.slice(getoond, getoond + stap).map(maakRegel)
    ul.append(...nieuw)
    getoond += nieuw.length
    knop.textContent = `Toon meer ${woord} (nog ${items.length - getoond})`
    knop.hidden = getoond >= items.length
    if (getikt && knop.hidden) {         // de knop verdwijnt: ga verder bij de eerste nieuwe regel
      nieuw[0].tabIndex = -1
      nieuw[0].focus({ preventScroll: true })
    }
  }
  meer(false)
  return maak("div", {}, ul, knop)
}

function tegel(titel, waarde, onder) {
  return maak("div", { class: "vlak" }, maak("small", {}, titel), maak("b", {}, waarde), onder ? maak("small", {}, onder) : null)
}

function leeg(titel, uitleg) {
  return maak("div", { class: "vlak" }, maak("h3", {}, titel), maak("p", { class: "zacht" }, uitleg))
}

function clubNaam(naam) {
  const eigen = naam === club
  return maak("span", { class: eigen ? "club eigen" : "club" }, logo(naam), maak("span", {}, (eigen ? "▸ " : "") + naam))
}

// Logo van football-data.org. Lukt laden niet, dan komen er drie letters voor in de plaats.
function logo(naam) {
  const letters = () => maak("span", { class: "letters", "aria-hidden": "true" }, kort(naam).slice(0, 3).toUpperCase())
  const adres = (data.clubs.find(c => c.naam === naam) || {}).logo
  if (!adres) return letters()
  const img = maak("img", { class: "logo", width: 24, height: 24, referrerpolicy: "no-referrer" })
  img.alt = ""                           // de naam staat er al naast
  img.addEventListener("error", () => img.replaceWith(letters()))
  img.src = adres
  return img
}

function procent(kans) {
  const p = kans * 100
  if (p > 0 && p < 1) return "<1%"
  if (p > 99 && p < 100) return ">99%"
  return `${Math.round(p)}%`
}
function getal(x, cijfers) {
  return x.toLocaleString("nl-NL", { minimumFractionDigits: cijfers, maximumFractionDigits: cijfers })
}
function kort(naam) { return naam.replace(/^(FC|PEC|RKC|NAC) /, "") }
function hoofdletter(s) { return s.charAt(0).toUpperCase() + s.slice(1) }
function datum(iso, metTijd, metJaar) {
  const vorm = { timeZone: "Europe/Amsterdam", weekday: "short", day: "numeric", month: "short" }
  if (metTijd) Object.assign(vorm, { hour: "2-digit", minute: "2-digit" })
  if (metJaar) vorm.year = "numeric"
  return new Date(iso).toLocaleString("nl-NL", vorm)
}

// ---------- 4. Starten ----------
vind("club").addEventListener("change", e => {
  club = e.target.value
  tegenstander = null
  bewaar("club", club)
  teken()
})
window.addEventListener("hashchange", () => { teken(); window.scrollTo(0, 0) })
window.addEventListener("online", laad)
// Komt iemand na een tijdje terug in dit tabblad, dan kijken we of er nieuwe data is
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && Date.now() - laatstGeprobeerd > 600000) laad()
})
teken()
laad()

// sw.js bewaart de pagina zelf, zodat de app ook zonder internet opent
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(e => console.warn("Offline openen werkt niet:", e))
