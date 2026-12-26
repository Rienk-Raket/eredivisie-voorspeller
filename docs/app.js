// Eredivisie-voorspeller: webapp zonder framework.
// De app rekent geen kansen uit: hij toont alleen wat in voorspellingen.json en weetjes.json staat.
// Alle beweging zit in veer.js.

// ===== INSTELLINGEN =====
const BESTAND = "voorspellingen.json"
const WEETJES = "weetjes.json"  // los bestand, zodat de widget niet meer hoeft te downloaden
const STANDAARD_CLUB = "FC Groningen"
const ALLE = "alle"            // de keuze "Alle clubs"
const OUD_NA_UREN = 36         // daarna staat er "oud" bij, net als in de widget
const GROEN = { boven: "#0B5D34", midden: "#052A18", accent: "#4ADE80" }   // voor "Alle clubs"
// Per weergave: [tekst in het menu, functie die hem maakt, tekening van het icoon]
const WEERGAVEN = {
  duels: ["Duels", toonDuels, '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M12 6v13M3 11h3v3H3M21 11h-3v3h3"/><circle cx="12" cy="12.5" r="2.2"/>'],
  stand: ["Stand", toonStand, '<path d="M4 20v-7h5v7M9.500 20V5h5v15M15 20v-10h5v10M3 20h18"/>'],
  seizoen: ["Seizoen", toonSeizoen, '<path d="M4 17l5-5 4 3 7-8"/><path d="M15 7h5v5"/>'],
  trackrecord: ["Trackrecord", toonTrackrecord, '<circle cx="12" cy="12" r="8.500"/><path d="M8.500 12.200l2.500 2.500 4.500-5"/>'],
  weetjes: ["Weetjes", toonWeetjes, '<path d="M9 18h6M10 21h4M8.500 15c-1.700-1.200-2.700-3-2.700-5a6.200 6.200 0 0112.400 0c0 2-1 3.800-2.700 5z"/>'],
  model: ["Model", toonModel, '<path d="M5 20V10M12 20V4M19 20v-7"/><circle cx="5" cy="7.500" r="1.500"/><circle cx="19" cy="10.500" r="1.500"/>'],
}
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
let mislukt = false
let bezig = false
let laatstGeprobeerd = 0
let getekend = { naam: null, el: null, versie: "" }   // wat er nu op het scherm staat

// Gekozen filters; ze blijven staan als je van tabblad wisselt
const filter = {
  duels: { zeker: "alles", waar: "alles", volgorde: "datum" },
  stand: "punten", seizoen: "verwachte_plek", echt: "alles", terugtest: "alles",
  weetjes: "alles", stapel: false, tegen: "moeilijk", wie: "nu", model: "log_loss",
}

function isGoed(d) {
  return Boolean(d) && ["clubs", "komende_duels", "stand", "seizoenskansen"].every(k => Array.isArray(d[k]))
    && Boolean(d.trackrecord && d.terugtest)
}

// ---------- 2. Nieuwe data ophalen ----------
async function haal(bestand, klopt) {
  // "no-cache": vraag altijd of er een nieuwere versie is. Na 10 seconden stoppen we.
  const antwoord = await fetch(bestand, { cache: "no-cache", signal: AbortSignal.timeout(10000) })
  if (!antwoord.ok) throw new Error("status " + antwoord.status)
  const nieuw = await antwoord.json()
  if (!klopt(nieuw)) throw new Error("onbekende inhoud")
  return nieuw
}

async function laad() {
  if (bezig) return
  bezig = true
  laatstGeprobeerd = Date.now()
  try {
    data = await haal(BESTAND, isGoed)
    mislukt = false
    bewaar("data", data)
  } catch (fout) {
    console.warn("Laden mislukt:", fout)
    mislukt = true             // de oude data blijft gewoon staan
  }
  teken()
  // De weetjes zijn extra: lukt dit niet, dan werkt de rest gewoon door
  try {
    weetjes = await haal(WEETJES, w => w.clubs && w.eredivisie)
    bewaar("weetjes", weetjes)
  } catch (fout) {
    console.warn("Weetjes laden mislukt:", fout)
  }
  bezig = false
  teken()
}

// ---------- 3. Tekenen ----------
const inHash = () => WEERGAVEN[location.hash.slice(1)] ? location.hash.slice(1) : "duels"

// beweeg: true bij een tik van de gebruiker. Bij ververste data verandert alles stil.
function teken(beweeg = false) {
  const naam = inHash()
  tekenMenu(naam)
  tekenKop()
  if (!data) return
  const versie = [naam, club, data.bijgewerkt, naam === "weetjes" && (weetjes ? weetjes.bijgewerkt : bezig)].join("|")
  if (versie === getekend.versie) return
  const eerste = !getekend.el
  const volgorde = Object.keys(WEERGAVEN)
  const kant = Math.sign(volgorde.indexOf(naam) - volgorde.indexOf(getekend.naam ?? naam))

  const el = maak("div", { class: "weergave" }, ...WEERGAVEN[naam][1]())
  for (const kind of el.children) if (!kind.matches(".dek")) kind.dataset.flip = ""
  const oud = getekend.el
  if (oud && beweeg && !rustig.matches) {
    const r = oud.getBoundingClientRect()
    geest(oud, { midden: r.left + r.width / 2, top: r.top, breed: r.width, hoog: r.height }, { x: -60 * kant, s: kant ? 1 : 0.98, o: 0 })
  }
  vind("inhoud").replaceChildren(el)
  if (beweeg) scrollTo(0, 0)
  herschik(el, () => {}, { nieuw: true, direct: !(beweeg || eerste) })
  if (beweeg && kant) {
    veerVan(el).begin({ x: 60 * kant })
    veerVan(el).zet({ x: 0 }, { respons: 0.45, demping: 0.82 })
  }
  getekend = { naam, el, versie }
}

// Verander iets in de huidige weergave en laat de kaarten naar hun nieuwe plek veren
const verander = wijzig => herschik(getekend.el, wijzig)

let menuPil
function tekenMenu(naam) {
  const menu = vind("menu")
  if (!menu.children.length) {
    for (const [k, [tekst, , icoon]] of Object.entries(WEERGAVEN)) {
      const a = maak("a", { href: "#" + k, class: "druk", "aria-label": tekst }, maak("span", { class: "tekst" }, maak("span", {}, tekst)))
      a.insertAdjacentHTML("afterbegin", `<svg viewBox="0 0 24 24" aria-hidden="true">${icoon}</svg>`)
      menu.append(a)
    }
    menuPil = maakPil(menu)
  }
  menu.querySelectorAll("a").forEach(a => {
    if (a.hash === "#" + naam) { a.setAttribute("aria-current", "page"); menuPil(a) }
    else a.removeAttribute("aria-current")
  })
}

function tekenKop() {
  const opnieuw = maak("button", { type: "button", class: "knop druk", onclick: () => { opnieuw.textContent = "Bezig…"; laad() } }, "Opnieuw proberen")
  if (!data) {
    vind("versheid").textContent = mislukt ? "Geen data" : "Laden…"
    vind("melding").replaceChildren(...(mislukt ? [maak("div", { class: "kaart melding" },
      maak("h2", {}, "Nog geen data"),
      maak("p", {}, "De voorspellingen konden niet worden geladen. Controleer je internet en probeer het opnieuw."),
      opnieuw)] : []))
    return
  }
  const uren = (Date.now() - new Date(data.bijgewerkt)) / 3600000
  const oud = mislukt || uren > OUD_NA_UREN
  vind("versheid").textContent = `${oud ? "oud · " : ""}Bijgewerkt ${datum(data.bijgewerkt, true)}`
  vind("melding").replaceChildren(...(oud ? [maak("div", { class: "kaart melding" },
    maak("p", {}, mislukt
      ? "Oud: laden lukte niet. Je ziet de laatst opgeslagen data."
      : "Oud: er is al meer dan 36 uur geen nieuwe voorspelling gemaakt."),
    opnieuw)] : []))

  // Staat de gekozen club niet meer in de Eredivisie, dan tonen we de standaardclub of alle clubs
  const namen = data.clubs.map(c => c.naam)
  if (club !== ALLE && !namen.includes(club)) club = namen.includes(STANDAARD_CLUB) ? STANDAARD_CLUB : ALLE
  kleur((data.clubs.find(c => c.naam === club) || {}).kleuren || GROEN)
  vind("keuze-naam").textContent = club === ALLE ? "Alle clubs" : club
  vind("club").setAttribute("aria-label", `Club: ${vind("keuze-naam").textContent}. Tik om te wisselen`)
  vind("keuze-logo").replaceChildren(club === ALLE ? bal() : logo(club))
  vind("bronnen").textContent = `Seizoen ${data.seizoen}. Bronnen: ${(data.bronnen || []).map(b => `${b.naam} (${b.status})`).join(", ")}.`
}

// Geef de pagina de kleuren van de gekozen club; stijl.css laat ze in elkaar overvloeien
function kleur(k) {
  for (const naam of ["boven", "midden", "accent"]) document.documentElement.style.setProperty("--" + naam, k[naam])
  document.querySelector("meta[name=theme-color]").content = k.boven
}

const vanClub = d => club === ALLE || d.thuis === club || d.uit === club

// ---------- Clubkiezer ----------
const kiezer = vind("kiezer"), vel = kiezer.querySelector(".vel")
let clubDek

function openKiezer() {
  if (!data || kiezer.open) return
  clubDek = maakDek("clubs")
  vind("zoek").value = ""
  vind("clublijst").replaceChildren(clubDek.el)
  vulClubs()
  kiezer.showModal()
  vind("clublijst").scrollTop = 0
  requestAnimationFrame(() => kiezer.classList.add("open"))
  const v = veerVan(vel)
  v.begin({ y: vel.offsetHeight + 40 })
  v.zet({ y: 0 }, { respons: 0.48, demping: 0.82, klaar: null })
  herschik(clubDek.el, () => {}, { nieuw: true })
}

function sluitKiezer() {
  if (!kiezer.open) return
  kiezer.classList.remove("open")
  veerVan(vel).zet({ y: vel.offsetHeight + 40 }, { respons: 0.34, demping: 1, klaar: () => kiezer.close() })
}

function vulClubs() {
  const plat = t => t.normalize("NFD").replace(/[^a-z0-9]/gi, "").toLowerCase()
  const zoek = plat(vind("zoek").value)
  const keuzes = [{ naam: ALLE, tekst: "Alle clubs", kleuren: GROEN }, ...data.clubs.map(c => ({ ...c, tekst: c.naam }))]
  const over = keuzes.filter(c => plat(c.tekst).includes(zoek))
  clubDek.zet([{ id: "clubs", items: over.map(c => ({ id: c.naam, maak: () => {
    const k = c.kleuren || GROEN, gekozen = c.naam === club
    const knop = maak("button", { type: "button", class: "kaart clubkaart druk kantel", "aria-pressed": String(gekozen), style: `--boven:${k.boven};--midden:${k.midden};--accent:${k.accent}`,
      onclick: () => kiesClub(c.naam, knop) },
      c.naam === ALLE ? bal() : logo(c.naam), maak("span", {}, c.tekst), gekozen ? maak("b", { "aria-hidden": "true" }, "✓") : null)
    return knop
  } })) }], over.length ? null : leeg("Geen club gevonden", "Probeer een ander woord."))
}

function kiesClub(naam, knop) {
  // Het logo vliegt van de kaart naar de knop bovenin
  const bron = knop.firstElementChild, van = bron.getBoundingClientRect(), kopie = bron.cloneNode(true)
  sluitKiezer()
  if (naam === club) return
  club = naam
  bewaar("club", club)
  teken(true)
  const doel = vind("keuze-logo").firstElementChild
  const naarRect = doel.getBoundingClientRect()
  if (rustig.matches || !naarRect.width) return
  kopie.classList.add("vlieger")
  Object.assign(kopie.style, { left: `${van.left}px`, top: `${van.top}px`, width: `${van.width}px`, height: `${van.height}px` })
  kiezer.append(kopie)                   // de kiezer ligt bovenop de pagina, dus het logo ook
  doel.style.opacity = 0
  const v = veerVan(kopie)
  v.zet({ x: naarRect.left + naarRect.width / 2 - van.left - van.width / 2, y: naarRect.top - van.top, s: naarRect.width / van.width },
    { respons: 0.42, demping: 0.8, klaar: () => { doel.style.opacity = ""; kopie.remove() } })
}

vind("club").addEventListener("click", openKiezer)
vind("kiezer-dicht").addEventListener("click", sluitKiezer)
vind("zoek").addEventListener("input", () => herschik(clubDek.el, vulClubs))
kiezer.addEventListener("cancel", e => { e.preventDefault(); sluitKiezer() })
kiezer.addEventListener("click", e => { if (e.target === kiezer) sluitKiezer() })
// Wegvegen: de kiezer volgt je vinger. Snel of ver genoeg naar beneden, dan sluit hij.
kiezer.querySelector(".greep").addEventListener("pointerdown", e => {
  if (e.target.closest("button")) return
  const greep = e.currentTarget, v = veerVan(vel), begin = e.clientY - v.nu.y
  let y = v.nu.y, tijd = e.timeStamp, snel = 0
  greep.setPointerCapture(e.pointerId)
  const schuif = m => {
    const nieuw = m.clientY - begin, plek = nieuw > 0 ? nieuw : nieuw * 0.18     // naar boven rekt hij een beetje mee
    snel = 0.6 * snel + 0.4 * (plek - y) / Math.max(1, m.timeStamp - tijd) * 1000
    y = plek; tijd = m.timeStamp
    v.zet({ y }, { direct: true })
  }
  const los = () => {
    greep.removeEventListener("pointermove", schuif)
    v.snelheid.y = snel
    if (snel > 700 || y > vel.offsetHeight * 0.35) sluitKiezer()
    else v.zet({ y: 0 }, { respons: 0.42, demping: 0.75 })
  }
  greep.addEventListener("pointermove", schuif)
  greep.addEventListener("pointerup", los, { once: true })
  greep.addEventListener("pointercancel", los, { once: true })
})

// ---------- Weergave 1: komende duels ----------
function toonDuels() {
  // Een duel dat al begonnen is, is niet meer "komend". Dat kan gebeuren bij oude data.
  const duels = data.komende_duels.filter(d => vanClub(d) && (d.uitgesteld || !d.aftrap || new Date(d.aftrap) > new Date()))
  const titel = maak("h2", {}, "Komende duels")
  if (!duels.length) {
    return [titel, leeg("Geen komende duels bekend", "Zodra het programma bekend is, staan de voorspellingen hier.")]
  }
  const f = filter.duels
  const dek = maakDek("duels")
  const meer = maakMeer(9, "duels", () => vul())
  const hoogste = d => Math.max(d.kansen.thuis, d.kansen.gelijk, d.kansen.uit)
  const goals = d => d.verwachte_goals.thuis + d.verwachte_goals.uit

  function vul() {
    const over = duels.filter(d => (f.zeker === "alles" || d.zekerheid === f.zeker)
      && (club === ALLE || f.waar === "alles" || d[f.waar] === club))
    const kaart = d => ({ id: d.id, maak: () => duelKaart(d, d === duels[0] && club !== ALLE) })
    let groepen
    if (f.volgorde === "datum") groepen = perPeriode(over).map((g, i) => ({ ...g, open: i === 0, items: g.duels.map(kaart) }))
    else {
      const maat = f.volgorde === "zeker" ? hoogste : goals
      groepen = [{ id: "plat", items: meer.knip([...over].sort((a, b) => maat(b) - maat(a))).map(kaart) }]
    }
    meer.knop.hidden = f.volgorde === "datum" || meer.knop.hidden
    stapelknop.hidden = f.volgorde !== "datum" || groepen.filter(g => g.items.length > 1).length < 2
    dek.zet(groepen, over.length ? null : leeg("Geen duels met dit filter", "Kies een ander filter om weer duels te zien."))
    stapelknop.textContent = dek.allesOpen() ? "Alles stapelen" : "Alles uitwaaieren"
  }
  const kies = (naam, waarde) => { wisselBeurt++; f[naam] = waarde; meer.opnieuw(); verander(() => { vul(); toonLa() }) }
  const stapelknop = maak("button", { type: "button", class: "knop druk", onclick: () => {
    const open = stapelknop.textContent !== "Alles stapelen", beurt = ++wisselBeurt
    if (!open) return verander(() => { dek.zetAlles(false); vul() })
    // Uitwaaieren gaat in stappen: eerst de stapels in beeld, daarna per beeldje een van de rest.
    // Zo hapert een trage telefoon niet als alle duels tegelijk open moeten.
    const dicht = dek.dichte()
    const stapVerder = aantal => {
      if (beurt !== wisselBeurt || !dek.el.isConnected || !dicht.length) return
      verander(() => { dek.zetOpen(dicht.splice(0, aantal)); vul() })
      stapelknop.textContent = "Alles stapelen"      // ook halverwege kun je weer terug
      setTimeout(() => stapVerder(1), 60)
    }
    stapVerder(2)
  } })
  let wisselBeurt = 0
  dek.naWissel = () => { wisselBeurt++; vul() }
  // De extra filters zitten in een la. Op een breed scherm staat die meteen open.
  const la = maak("div", { class: "filters", id: "filterla", "data-flip": "ja" },
    segment("Zekerheid", [["alles", "Alles", duels.length], ...["hoog", "midden", "laag"].map(z => [z, hoofdletter(z), duels.filter(d => d.zekerheid === z).length])], f.zeker, w => kies("zeker", w)),
    club === ALLE ? null : segment("Thuis of uit", [["alles", "Overal"], ["thuis", "Thuis"], ["uit", "Uit"]], f.waar, w => kies("waar", w)))
  let laOpen = innerWidth >= 760
  const laknop = maak("button", { type: "button", class: "knop druk", onclick: () => verander(() => { laOpen = !laOpen; toonLa() }) }, maak("span"), pijl())
  const toonLa = () => {
    const aan = (f.zeker !== "alles") + (club !== ALLE && f.waar !== "alles")
    laknop.firstChild.textContent = aan ? `Filters (${aan} aan)` : "Filters"
    laknop.setAttribute("aria-expanded", String(laOpen))
    if (laOpen && !la.isConnected) balk1.after(la)
    if (!laOpen) la.remove()
  }
  const balk1 = maak("div", { class: "filters" },
    segment("Volgorde", [["datum", "Op datum"], ["zeker", "Meest zeker"], ["goals", "Meeste goals"]], f.volgorde, w => kies("volgorde", w)), laknop, stapelknop)
  vul()
  toonLa()
  return [titel, balk1, laOpen ? la : null,
    dek.el, meer.knop, uitlegZekerheid()]
}

// Alle clubs: een stapel per speelronde. Eén club: een stapel per maand.
function perPeriode(duels) {
  const groepen = new Map()
  for (const d of duels) {
    let id, titel
    if (d.uitgesteld || !d.aftrap) [id, titel] = ["later", "Datum volgt"]
    else if (club === ALLE && d.ronde) [id, titel] = ["ronde" + d.ronde, `Speelronde ${d.ronde}`]
    else {
      titel = hoofdletter(new Date(d.aftrap).toLocaleString("nl-NL", { timeZone: "Europe/Amsterdam", month: "long", year: "numeric" }))
      id = titel
    }
    if (!groepen.has(id)) groepen.set(id, { id, titel, duels: [] })
    groepen.get(id).duels.push(d)
  }
  return [...groepen.values()].map(g => {
    const dagen = [...new Set(g.duels.filter(d => d.aftrap && !d.uitgesteld).map(d => datum(d.aftrap, false)))]
    const wanneer = dagen.length > 1 ? `${dagen[0]} t/m ${dagen[dagen.length - 1]}` : dagen[0]
    return { ...g, onder: [wanneer, `${g.duels.length} ${g.duels.length === 1 ? "duel" : "duels"}`].filter(Boolean).join(" · ") }
  })
}

function duelKaart(d, open) {
  const p = d.procent, hoog = Math.max(p.thuis, p.gelijk, p.uit)
  const kans = (n, tekst) => maak("span", { class: n === hoog ? "top" : "" }, maak("b", {}, `${n}%`), maak("small", {}, tekst))
  const ploeg = (naam, waar) => maak("span", { class: naam === club ? "ploeg eigen" : "ploeg" }, logo(naam), maak("span", {}, naam), maak("small", {}, waar))
  return vouwKaart({
    klasse: "duel kantel", open, niveau: "h3",
    kop: [
      maak("span", { class: "meta" }, maak("span", {}, [club === ALLE ? "" : d.ronde ? `Ronde ${d.ronde}` : "", wanneer(d)].filter(Boolean).join(" · ")),
        maak("span", { class: "label " + d.zekerheid }, hoofdletter(d.zekerheid))),
      maak("span", { class: "ploegen" }, ploeg(d.thuis, "thuis"), ploeg(d.uit, "uit")),
      maak("span", { class: "kansen" }, kans(p.thuis, `${kort(d.thuis)} wint`), kans(p.gelijk, "Gelijk"), kans(p.uit, `${kort(d.uit)} wint`)),
      balk(p)],
    inhoud: () => {
      const g = d.verwachte_goals, max = Math.max(g.thuis, g.uit, 3)
      return [
        maak("h4", {}, "Verwachte goals"),
        meter(kort(d.thuis), getal(g.thuis, 2), g.thuis / max), meter(kort(d.uit), getal(g.uit, 2), g.uit / max),
        maak("h4", {}, "Top 3 scores"),
        maak("div", { class: "scores" }, ...d.top_scores.map((s, i) => {
          const el = maak("div", { class: i ? "" : "eerste" }, maak("b", {}, s.score), maak("small", {}, procent(s.kans)))
          speel(el, { transform: "scale(.6)", opacity: 0 }, { transform: "none", opacity: 1 }, 80 + i * 70, 700)
          return el
        })),
        maak("p", { class: "regel" }, maak("span", {}, "Zekerheid"), maak("b", {}, `${hoofdletter(d.zekerheid)} · ${d.met_odds ? "op basis van odds" : "nog zonder odds"}`))]
    },
  })
}

// De balk herhaalt de percentages erboven, in dezelfde volgorde. Een schermlezer slaat hem over.
function balk(p) {
  const b = maak("span", { class: "balk", "aria-hidden": "true" })
  for (const deel of [p.thuis, p.gelijk, p.uit]) {
    const i = maak("i")
    i.style.flex = `${deel} 1 0`
    b.append(i)
  }
  speel(b, { transform: "scaleX(.15)" }, { transform: "none" }, 120)
  return b
}

// Een naam, een waarde en een balkje dat naar zijn lengte veert
function meter(naam, waarde, deel) {
  const vulling = maak("i")
  vulling.style.width = `${Math.max(0, Math.min(1, deel)) * 100}%`
  speel(vulling, { width: "0%" }, { width: vulling.style.width }, 60)
  return maak("div", { class: "meter" }, maak("span", {}, naam), maak("b", {}, waarde), maak("span", { class: "spoor", "aria-hidden": "true" }, vulling))
}

function wanneer(d) {
  if (d.uitgesteld) return "Uitgesteld, nieuwe datum volgt"
  if (!d.aftrap) return "Datum volgt"
  return datum(d.aftrap, d.tijd_bekend) + (d.tijd_bekend ? "" : ", tijd volgt")
}

function uitlegZekerheid() {
  return uitleg("Zekerheid is de hoogste van de drie kansen: laag is onder 45%, midden is 45 tot 65%, hoog is vanaf 65%. Bij scores staat het thuisteam altijd eerst.")
}

// ---------- Weergave 2: stand ----------
function toonStand() {
  const titel = maak("h2", {}, `Stand ${data.seizoen}`)
  if (!data.stand.length) return [titel, leeg("Nog geen stand", "De stand verschijnt zodra het seizoen is begonnen.")]
  const regels = data.regels || {}
  const zones = [["europa_direct", "Europa"], ["europa_playoffs", "Play-offs om Europa"], ["nacompetitie", "Nacompetitie"], ["degradatie_direct", "Directe degradatie"]]
  const zoneVan = plek => (zones.find(([k]) => (regels[k] || []).includes(plek)) || ["veilig", "Veilig"])
  const dek = maakDek("lijst")
  const maten = { punten: null, saldo: (a, b) => b.saldo - a.saldo, voor: (a, b) => b.voor - a.voor, tegen: (a, b) => a.tegen - b.tegen }

  function vul() {
    const rij = r => ({ id: r.club, maak: () => standKaart(r) })
    const sorteer = maten[filter.stand]
    if (sorteer) return dek.zet([{ id: "plat", items: [...data.stand].sort(sorteer).map(rij) }])
    const groepen = []
    for (const r of data.stand) {
      const [id, naam] = zoneVan(r.plek)
      let g = groepen.find(g => g.id === id)
      if (!g) groepen.push(g = { id, titel: naam, open: true, plekken: [], items: [] })
      g.plekken.push(r.plek)
      g.items.push(rij(r))
    }
    dek.zet(groepen.map(g => ({ ...g, onder: bereik(g.plekken) })))
  }
  vul()
  const aftrek = data.stand.filter(r => r.aftrek)
  return [titel,
    maak("div", { class: "filters" }, segment("Volgorde", [["punten", "Punten"], ["saldo", "Doelsaldo"], ["voor", "Meeste goals"], ["tegen", "Minste tegen"]], filter.stand,
      w => { filter.stand = w; verander(vul) })),
    maak("div", { class: "rij standrij kolommen", "aria-hidden": "true" }, ...["#", "Club"].map(t => maak("span", {}, t)),
      ...["W", "G", "V", "Voor", "Tegen"].map(t => maak("span", { class: "breed" }, t)), ...["Gsp", "Saldo", "Ptn"].map(t => maak("span", {}, t)), maak("span")),
    dek.el,
    aftrek.length ? uitleg(`* Punten in mindering: ${aftrek.map(r => `${r.club} ${r.aftrek}`).join(", ")}.`) : null,
    uitlegRegels()]
}

function standKaart(r) {
  const saldo = r.saldo > 0 ? `+${r.saldo}` : String(r.saldo)
  return vouwKaart({
    klasse: r.club === club ? "gekozen" : "",
    label: `Plek ${r.plek}, ${r.club}, ${r.gespeeld} gespeeld, doelsaldo ${saldo}, ${r.punten} punten`,
    kop: [maak("span", { class: "rij standrij" }, maak("span", { class: "plek" }, r.plek), clubNaam(r.club),
      ...[r.winst, r.gelijk, r.verlies, r.voor, r.tegen].map(x => maak("span", { class: "breed" }, x)),
      maak("span", {}, r.gespeeld), maak("span", {}, saldo), maak("b", {}, r.punten + (r.aftrek ? "*" : "")), pijl())],
    inhoud: () => {
      const s = data.seizoenskansen.find(x => x.club === r.club)
      return [
        maak("div", { class: "kansen" }, ...[[r.winst, "Gewonnen"], [r.gelijk, "Gelijk"], [r.verlies, "Verloren"]].map(([n, t]) => maak("span", {}, maak("b", {}, n), maak("small", {}, t)))),
        r.gespeeld ? balk({ thuis: r.winst, gelijk: r.gelijk, uit: r.verlies }) : null,
        maak("p", { class: "regel" }, maak("span", {}, "Doelpunten voor en tegen"), maak("b", {}, `${r.voor} – ${r.tegen}`)),
        s ? maak("p", { class: "regel" }, maak("span", {}, "Verwacht aan het einde"), maak("b", {}, `plek ${getal(s.verwachte_plek, 1)} · ${getal(s.verwachte_punten, 1)} punten`)) : null]
    },
  })
}

const bereik = p => p.length === 1 ? `Plek ${p[0]}` : `Plek ${p[0]} t/m ${p[p.length - 1]}`

function uitlegRegels() {
  const r = data.regels
  if (!r) return null
  return uitleg(r.uitleg + (r.gecontroleerd_voor_dit_seizoen ? "" : " Let op: deze regels zijn nog niet gecontroleerd voor dit seizoen."))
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
    uit.push(maak("h2", {}, "Seizoenskansen"),
      maak("div", { class: "ringen" },
        ringKaart("Titel", s.titel), ringKaart("Europa", s.europa, `Play-offs: ${procent(s.playoffs_europa)}`),
        ringKaart("Nacompetitie", s.nacompetitie), ringKaart("Directe degradatie", s.degradatie_direct)),
      maak("div", {}, maak("div", { class: "kaart eindstand" },
        maak("div", { class: "kansen" },
          maak("span", {}, telOp(maak("b"), s.verwachte_plek, x => getal(x, 1)), maak("small", {}, nu ? `Verwachte plek, nu ${nu.plek}e` : "Verwachte plek")),
          maak("span"),
          maak("span", {}, telOp(maak("b"), s.verwachte_punten, x => getal(x, 1)), maak("small", {}, nu ? `Verwachte punten, nu ${nu.punten}` : "Verwachte punten"))),
        plekGrafiek(s))))
  }

  // Alle clubs: de gekozen kans bepaalt de volgorde en de balkjes
  const maten = { verwachte_plek: "Verwachte plek", titel: "Titel", europa: "Europa", nacompetitie: "Nacompetitie", degradatie_direct: "Directe degradatie" }
  const dek = maakDek("lijst")
  const vul = () => {
    const m = filter.seizoen, om = m === "verwachte_plek" ? 1 : -1
    const rij = [...data.seizoenskansen].sort((a, b) => om * (a[m] - b[m]) || a.verwachte_plek - b.verwachte_plek)
    dek.zet([{ id: "plat", items: rij.map(r => ({ id: r.club, maak: () => seizoenKaart(r) })) }])
    dek.el.querySelectorAll(".kaart").forEach(k => k._toon(m))
  }
  vul()
  uit.push(maak("h2", {}, s ? "Alle clubs" : "Seizoenskansen"),
    maak("div", { class: "filters" }, segment("Sorteer op", Object.entries(maten).map(([k, t]) => [k, k === "verwachte_plek" ? "Eindplek" : k === "degradatie_direct" ? "Degradatie" : t]), filter.seizoen,
      w => { filter.seizoen = w; verander(vul) })),
    dek.el, uitlegRegels())
  return uit
}

function seizoenKaart(r) {
  const waarde = maak("b"), vulling = maak("i")
  const kaart = vouwKaart({
    klasse: r.club === club ? "gekozen" : "",
    kop: [maak("span", { class: "rij seizoenrij" }, clubNaam(r.club), waarde, pijl(), maak("span", { class: "spoor", "aria-hidden": "true" }, vulling))],
    inhoud: () => [
      ...[["Titel", r.titel], ["Europa", r.europa], ["Play-offs om Europa", r.playoffs_europa], ["Nacompetitie", r.nacompetitie], ["Directe degradatie", r.degradatie_direct]]
        .map(([t, k]) => meter(t, procent(k), k)),
      maak("p", { class: "regel" }, maak("span", {}, "Verwachte plek en punten"), maak("b", {}, `${getal(r.verwachte_plek, 1)} · ${getal(r.verwachte_punten, 1)}`)),
      plekGrafiek(r)],
  })
  kaart._toon = m => {
    const plek = m === "verwachte_plek", n = data.seizoenskansen.length
    waarde.textContent = plek ? `plek ${getal(r[m], 1)}` : procent(r[m])
    vulling.style.width = `${100 * (plek ? (n + 1 - r[m]) / n : r[m])}%`      // de CSS laat dit veren
  }
  return kaart
}

// Staafjes met de kans op elke eindplek
function plekGrafiek(r) {
  const k = r.kans_per_plek
  if (!k || !k.length) return null
  const top = Math.max(...k), beste = k.indexOf(top) + 1
  return maak("div", { class: "grafiek" },
    maak("small", {}, `Meest waarschijnlijke eindplek: ${beste}e (${procent(top)})`),
    maak("div", { class: "staven", "aria-hidden": "true" }, ...k.map((x, i) => {
      const staaf = maak("i", { class: i + 1 === beste ? "beste" : "" })
      staaf.style.height = `${Math.max(2, 100 * x / top)}%`
      speel(staaf, { transform: "scaleY(0)" }, { transform: "none" }, 60 + i * 22)
      return maak("span", {}, staaf, maak("small", {}, [1, 6, 12, k.length].includes(i + 1) ? i + 1 : ""))
    })))
}

// Een ring die zich vult tot het percentage
function ring(deel) {
  const omtrek = 2 * Math.PI * 42
  const el = maak("div", { class: "ring" })
  el.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42"/><circle class="vol" cx="50" cy="50" r="42" stroke-dasharray="${omtrek}"/></svg>`
  const boog = el.querySelector(".vol")
  boog.style.strokeDashoffset = omtrek * (1 - deel)
  if (!deel) boog.style.opacity = 0
  speel(boog, { strokeDashoffset: omtrek }, { strokeDashoffset: omtrek * (1 - deel) }, 150, 1300)
  const tekst = maak("b", {}, procent(deel))
  if (deel >= 0.01 && deel <= 0.99) telOp(tekst, deel, procent)
  el.append(tekst)
  return el
}

function ringKaart(titel, deel, onder) {
  return maak("div", { class: "kaart ringkaart kantel" }, ring(deel), maak("span", {}, titel), onder ? maak("small", {}, onder) : null)
}

// ---------- Weergave 4: trackrecord en terugtest ----------
function toonTrackrecord() {
  return [
    maak("h2", {}, "Trackrecord"),
    ...resultaten("echt", "Echt", data.trackrecord, "Nog geen echte voorspelling afgelopen", "Na het eerstvolgende gespeelde duel verschijnt hier of de voorspelling goed was."),
    maak("h2", {}, "Terugtest"),
    ...resultaten("terugtest", "Achteraf nagerekend", data.terugtest, "Nog geen duels in de terugtest", "Dit vult zich zodra er dit seizoen duels zijn gespeeld."),
  ]
}

function resultaten(soort, label, deel, leegTitel, leegTekst) {
  const alle = deel.alle_clubs
  const r = (club === ALLE ? alle : deel.per_club[club]) || { aantal: 0 }
  const duels = deel.duels.filter(vanClub)
  const cijfer = (naam, x) => maak("div", {}, ring(x.procent_goed / 100), maak("span", {}, naam), maak("small", {}, `goed: ${x.goed} van ${x.aantal} duels`))
  const uit = [maak("div", {}, maak("div", { class: `kaart rapport ${soort}` },
    maak("span", { class: "label" }, label), maak("p", { class: "zacht" }, deel.uitleg),
    r.aantal ? maak("div", { class: "cijfers" }, cijfer(club === ALLE ? "Alle clubs" : club, r), club === ALLE ? null : cijfer("Alle clubs", alle))
      : maak("div", {}, maak("h3", {}, leegTitel), maak("p", { class: "zacht" }, leegTekst),
        club !== ALLE && alle.aantal ? maak("p", {}, `Alle clubs samen: ${alle.procent_goed}% goed, ${alle.goed} van ${alle.aantal} duels.`) : null)))]
  if (!duels.length) return uit

  const dek = maakDek("lijst smal")
  const meer = maakMeer(6, "uitslagen", () => vul())
  const vul = () => {
    const over = duels.filter(d => filter[soort] === "alles" || d.goed === (filter[soort] === "goed"))
    dek.zet([{ id: "plat", items: meer.knip(over).map(d => ({ id: `${d.thuis}|${d.uit}`, maak: () => uitslagKaart(d) })) }],
      over.length ? null : leeg("Geen duels met dit filter", "Kies een ander filter."))
  }
  vul()
  const goed = duels.filter(d => d.goed).length
  uit.push(maak("div", { class: "filters" }, segment(`Filter ${soort}`, [["alles", "Alles", duels.length], ["goed", "✓ Goed", goed], ["fout", "✗ Fout", duels.length - goed]], filter[soort],
    w => { filter[soort] = w; meer.opnieuw(); verander(vul) })), dek.el, meer.knop)
  return uit
}

function uitslagKaart(d) {
  const p = d.procent
  return vouwKaart({
    kop: [maak("span", { class: "rij uitslagrij" },
      maak("span", {}, maak("b", {}, `${kort(d.thuis)} ${d.uitslag} ${kort(d.uit)}`), maak("small", {}, `${datum(d.aftrap, false)} · Voorspeld: ${tip(d)}`)),
      maak("b", { class: d.goed ? "oordeel goed" : "oordeel" }, d.goed ? "✓ Goed" : "✗ Fout"), pijl())],
    inhoud: () => [
      maak("div", { class: "kansen" }, ...[[p.thuis, `${kort(d.thuis)} wint`], [p.gelijk, "Gelijk"], [p.uit, `${kort(d.uit)} wint`]].map(([n, t]) => maak("span", {}, maak("b", {}, `${n}%`), maak("small", {}, t)))),
      balk(p),
      d.top_scores ? maak("p", { class: "regel" }, maak("span", {}, "Top 3 scores"), maak("b", {}, d.top_scores.map(s => `${s.score} (${procent(s.kans)})`).join(", "))) : null],
  })
}

// De uitslag met de hoogste kans
function tip(d) {
  const p = d.procent
  if (p.gelijk >= p.thuis && p.gelijk >= p.uit) return `gelijk (${p.gelijk}%)`
  return p.thuis >= p.uit ? `winst ${kort(d.thuis)} (${p.thuis}%)` : `winst ${kort(d.uit)} (${p.uit}%)`
}

// ---------- Weergave 5: weetjes ----------
const THEMAS = {
  tegen: ["Tegenstanders", ["Moeilijkste tegenstander", "Makkelijkste tegenstander", "Vaakst gelijk tegen"]],
  reeks: ["Reeksen", ["Nu", "Langste winstreeks", "Langst ongeslagen", "Langst zonder zege"]],
  record: ["Records", ["Grootste zege", "Grootste nederlaag", "Doelpuntrijkste duel", "Beste seizoen", "Slechtste seizoen", "Grootste comeback", "Seizoen met de meeste goals", "Seizoen met de minste goals"]],
  gewoonte: ["Gewoontes", []],           // alles wat hierboven niet genoemd is
}
const themaVan = titel => (Object.entries(THEMAS).find(([, [, t]]) => t.includes(titel)) || ["gewoonte"])[0]

function toonWeetjes() {
  if (!weetjes) {
    return [maak("h2", {}, "Weetjes"), leeg(bezig ? "Weetjes laden…" : "Geen weetjes beschikbaar", "Ze verschijnen zodra het bestand is geladen.")]
  }
  const c = weetjes.clubs[club]
  if (!c) {
    const e = weetjes.eredivisie
    const top = (titel, duels) => [maak("h2", {}, titel), maak("div", {}, maak("ol", { class: "kaart duellijst" }, ...duels.map((d, i) => maak("li", {},
      maak("b", { class: "plek" }, i + 1), maak("span", {}, d.duel), maak("small", {}, datum(d.datum, false, true))))))]
    return [maak("h2", {}, "Weetjes over de Eredivisie"),
      maak("p", { class: "zacht" }, `Uit ${weetjes.aantal_duels.toLocaleString("nl-NL")} duels sinds ${weetjes.vanaf}. Kies bovenin een club voor clubweetjes en onderlinge duels.`),
      ...weetjesDek(e.weetjes, []), ...top("Grootste uitslagen", e.grootste_zeges), ...top("Duels met de meeste goals", e.meeste_goals), uitleg(weetjes.uitleg)]
  }
  return [maak("h2", {}, `Weetjes over ${club}`),
    maak("p", { class: "zacht" }, `Uit ${c.duels} duels in ${c.seizoenen} seizoenen: ${c.winst} gewonnen, ${c.gelijk} gelijk, ${c.verlies} verloren. Doelpunten: ${c.voor} voor en ${c.tegen} tegen.`),
    ...weetjesDek(c.weetjes, c.tegenstanders), ...tegenDek(c), uitleg(weetjes.uitleg)]
}

// Tegels die je kunt filteren, openvouwen en per thema op een stapel leggen
function weetjesDek(rij, tegenstanders) {
  const dek = maakDek("tegels")
  const themas = Object.keys(THEMAS).filter(t => rij.some(w => themaVan(w.titel) === t))
  if (filter.weetjes !== "alles" && !themas.includes(filter.weetjes)) filter.weetjes = "alles"
  const vul = () => {
    const over = rij.filter(w => filter.weetjes === "alles" || themaVan(w.titel) === filter.weetjes)
    const tegel = w => ({ id: w.titel, maak: () => weetjeKaart(w, tegenstanders) })
    dek.zet(filter.stapel
      ? themas.map(t => ({ id: t, titel: THEMAS[t][0], items: over.filter(w => themaVan(w.titel) === t) })).filter(g => g.items.length)
        .map(g => ({ ...g, onder: `${g.items.length} weetjes`, items: g.items.map(tegel) }))
      : [{ id: "plat", items: over.map(tegel) }])
    stapelknop.textContent = filter.stapel ? "Alles naast elkaar" : "Op stapels leggen"
  }
  const stapelknop = maak("button", { type: "button", class: "knop druk", onclick: () => { filter.stapel = !filter.stapel; verander(() => { dek.zetAlles(null); vul() }) } })
  dek.naWissel = vul
  vul()
  return [maak("div", { class: "filters" },
    segment("Thema", [["alles", "Alles"], ...themas.map(t => [t, THEMAS[t][0]])], filter.weetjes, w => { filter.weetjes = w; verander(vul) }), stapelknop), dek.el]
}

function weetjeKaart(w, tegenstanders) {
  // Gaat het weetje over een duel, dan zit in de kaart de onderlinge balans met die tegenstander
  const t = tegenstanders.find(t => t.club === w.waarde) || tegenstanders.find(t => w.tekst.includes(t.club))
  const kop = [
    maak("span", { class: "groot" }, t && t.club === w.waarde ? logo(t.club) : null, maak("b", {}, w.waarde)),
    maak("small", { class: "kortweg" }, w.tekst)]
  if (!t) return maak("div", { class: "kaart tegel vast kantel" }, maak("span", { class: "meta" }, w.titel), ...kop)
  return vouwKaart({
    klasse: "tegel kantel",
    kop: [maak("span", { class: "meta" }, maak("span", {}, w.titel), pijl()), ...kop],
    inhoud: () => [maak("h4", {}, `${club} tegen ${t.club}`), ...onderlingVak(t)],
  })
}

// Alle tegenstanders. Vouw er een open en je ziet de onderlinge duels.
function tegenDek(c) {
  if (!c.tegenstanders.length) return []
  const dek = maakDek("lijst")
  const nu = t => Boolean(weetjes.clubs[t.club])
  // De eerstvolgende tegenstander is nu het interessantst en staat daarom al open
  const duel = data.komende_duels.find(d => vanClub(d) && new Date(d.aftrap) > new Date())
  const volgende = duel && (duel.thuis === club ? duel.uit : duel.thuis)
  const maten = {
    moeilijk: () => 0, makkelijk: (a, b) => c.tegenstanders.indexOf(b) - c.tegenstanders.indexOf(a),
    duels: (a, b) => b.duels - a.duels, naam: (a, b) => a.club.localeCompare(b.club, "nl"),
  }
  const vul = () => {
    const over = c.tegenstanders.filter(t => filter.wie === "alles" || nu(t) === (filter.wie === "nu"))
    dek.zet([{ id: "plat", items: [...over].sort(maten[filter.tegen]).map(t => ({ id: t.club, maak: () => vouwKaart({
      open: false,
      klasse: t.club === volgende ? "volgende" : "",
      label: `${t.club}: ${t.duels} duels, ${t.winst} gewonnen, ${t.gelijk} gelijk, ${t.verlies} verloren, ${getal(t.punten_per_duel, 2)} punten per duel`,
      kop: [maak("span", { class: "rij tegenrij" }, clubNaam(t.club, t.club === volgende ? "volgende duel" : ""),
        ...[t.duels, t.winst, t.gelijk, t.verlies].map(x => maak("span", {}, x)), maak("b", {}, getal(t.punten_per_duel, 2)), pijl())],
      inhoud: () => onderlingVak(t),
    }) })) }], over.length ? null : leeg("Geen clubs", "Alle tegenstanders spelen nu in de Eredivisie."))
  }
  vul()
  return [maak("h2", {}, "Onderlinge duels"),
    maak("p", { class: "zacht" }, `Tik op een club voor alle cijfers. P/D is het aantal punten dat ${club} per duel haalt. Bij weinig duels zegt dat niet veel.`),
    maak("div", { class: "filters" },
      segment("Volgorde", [["moeilijk", "Moeilijkst"], ["makkelijk", "Makkelijkst"], ["duels", "Meeste duels"], ["naam", "A-Z"]], filter.tegen, w => { filter.tegen = w; verander(vul) }),
      segment("Welke clubs", [["nu", "Nu in de Eredivisie"], ["vroeger", "Vroeger"], ["alles", "Alles"]], filter.wie, w => { filter.wie = w; verander(vul) })),
    maak("div", { class: "rij tegenrij kolommen", "aria-hidden": "true" }, ...["Club", "Dls", "W", "G", "V", "P/D", ""].map(t => maak("span", {}, t))),
    dek.el]
}

function onderlingVak(t) {
  const soort = { W: "✓ Winst", G: "= Gelijk", V: "✗ Verlies" }
  const regel = (a, b) => maak("p", { class: "regel" }, maak("span", {}, a), maak("b", {}, b))
  return [
    maak("div", { class: "kansen" }, ...[[t.winst, `${kort(club)} won`], [t.gelijk, "Gelijk"], [t.verlies, `${kort(t.club)} won`]].map(([n, tekst]) =>
      maak("span", {}, telOp(maak("b"), n, x => String(Math.round(x))), maak("small", {}, tekst)))),
    balk({ thuis: t.winst, gelijk: t.gelijk, uit: t.verlies }),
    regel("Duels", t.duels), regel("Doelpunten", `${t.voor} – ${t.tegen}`), regel("Punten per duel", getal(t.punten_per_duel, 2)),
    regel("Grootste zege", t.grootste_zege || "Nog nooit gewonnen"), regel("Grootste nederlaag", t.grootste_nederlaag || "Nog nooit verloren"),
    maak("h4", {}, t.laatste.length === 1 ? "Laatste duel" : `Laatste ${t.laatste.length} duels`),
    maak("ul", { class: "duellijst" }, ...t.laatste.map(d => maak("li", {},
      maak("span", {}, d.duel, maak("small", {}, datum(d.datum, false, true))), maak("b", { class: d.soort === "W" ? "oordeel goed" : "oordeel" }, soort[d.soort]))))]
}

// ---------- Weergave 6: modeltest ----------
function toonModel() {
  const m = data.modeltest
  const titel = maak("h2", {}, "Hoe goed is het model?")
  if (!m || !m.test) return [titel, leeg("Geen modeltest beschikbaar", "De testresultaten staan nog niet in het bestand.")]
  const g = m.gewichten
  const v = m.test.verschil_startmix_en_odds
  const vouw = (kop, ...inhoud) => maak("div", {}, vouwKaart({ niveau: "h3", kop: [maak("span", { class: "rij vraag" }, maak("b", {}, kop), pijl())], inhoud: () => inhoud.filter(Boolean) }))
  const dek = maakDek("lijst smal")
  const vul = () => testDek(dek, m.test)
  vul()
  const keuze = maakDek("lijst smal")
  if (m.keuze) testDek(keuze, m.keuze)
  return [titel,
    maak("p", { class: "zacht" }, `Getest op ${m.aantal_testduels} duels, van seizoen ${m.test_vanaf} tot en met ${datum(m.test_tot_en_met, false, true)}. Dit gaat over alle clubs samen.`),
    maak("div", { class: "filters" }, segment("Volgorde", [["log_loss", "Beste log loss"], ["procent_goed", "Vaakst goed"]], filter.model, w => { filter.model = w; verander(vul) })),
    dek.el,
    vouw("Wat betekenen deze cijfers?", maak("p", {}, "Log loss meet hoe goed de kansen zelf klopten. Lager is beter."), maak("p", {}, "Goed is hoe vaak de uitslag met de hoogste kans ook echt gebeurde.")),
    g ? vouw("Wat gebruikt het model nu?", maak("p", {}, `Met odds: ${gewichten(g.met_odds)}.`), maak("p", {}, `Zonder odds: ${gewichten(g.zonder_odds)}.`), maak("p", { class: "zacht" }, "De scores komen altijd uit het doelpuntenmodel.")) : null,
    v ? vouw("Helpt mixen met odds?", maak("p", {}, `Het verschil in log loss tussen de startmix en alleen odds is ${getal(v.gemiddeld, 4)}. Boven 0 betekent dat alleen odds beter was.`),
      maak("p", { class: "zacht" }, `Onzekerheid (95%): van ${getal(v.laag, 4)} tot ${getal(v.hoog, 4)}. Ligt 0 daartussen, dan is het verschil niet duidelijk.`)) : null,
    m.keuze ? vouw("Resultaten op de keuzeseizoenen", maak("p", { class: "zacht" }, `Op deze ${m.aantal_keuzeduels} oudere duels zijn de gewichten gekozen. Ze tellen niet mee in de test hierboven.`), keuze.el) : null]
}

function testDek(dek, deel) {
  const om = filter.model === "log_loss" ? 1 : -1
  const rijen = Object.entries(deel).filter(([, r]) => r.log_loss !== undefined).sort(([, a], [, b]) => om * (a[filter.model] - b[filter.model]))
  dek.zet([{ id: "plat", items: rijen.map(([naam, r]) => ({ id: naam, maak: () => maak("div", { class: "kaart toets" },
    maak("b", {}, hoofdletter(naam)),
    maak("p", { class: "regel" }, maak("span", {}, "Log loss"), maak("b", {}, getal(r.log_loss, 3))),
    meter("Goed", `${getal(r.procent_goed, 1)}%`, r.procent_goed / 100)) })) }])
}

function gewichten(g) {
  const namen = { odds: "odds", elo: "Elo", goals: "doelpuntenmodel" }
  return Object.entries(g).filter(([, w]) => w > 0).map(([k, w]) => `${procent(w)} ${namen[k] || k}`).join(" en ")
}

// ---------- Bouwstenen: kaarten, stapels en filters ----------
// Een kaart die open- en dichtvouwt. De inhoud wordt pas gemaakt als hij voor het eerst opengaat.
let teller = 0
function vouwKaart({ kop, inhoud, klasse = "", open = false, niveau = null, label = "" }) {
  const id = `detail${++teller}`
  const detail = maak("div", { class: "detail", id })
  const knop = maak("button", { type: "button", class: "vouwknop druk", "aria-controls": id, "aria-label": label }, ...kop)
  const kaart = maak("div", { class: `kaart ${klasse}` }, niveau ? maak(niveau, {}, knop) : knop, detail)
  let dicht = false                      // true zolang hij aan het dichtvouwen is
  const zet = () => {
    knop.setAttribute("aria-expanded", String(open))
    kaart.classList.toggle("open", open)
    kaart.parentElement?.classList.toggle("open", open)
    if (open) detail.replaceChildren(...inhoud().filter(Boolean))
  }
  zet()
  detail.hidden = !open
  kaart._sluit = klaar => {
    if (klaar) { detail.hidden = !open; dicht = false }
    else if (dicht) detail.hidden = false
  }
  knop.addEventListener("click", () => verander(() => {
    open = !open
    dicht = !open
    zet()
    detail.hidden = !open
    if (open) [...detail.children].forEach((el, i) => speel(el, { transform: "translateY(18px)", opacity: 0 }, { transform: "none", opacity: 1 }, 40 + i * 35, 700))
  }))
  return kaart
}

// Een dek met groepen kaarten. Een groep met een titel kan samenklappen tot een stapel.
// zet() vergelijkt met wat er al ligt: bekende kaarten blijven bestaan en verhuizen alleen.
function maakDek(klasse) {
  const el = maak("div", { class: `dek ${klasse}` })
  const secties = new Map(), kaarten = new Map(), keuze = new Map()
  let laatste = []
  const isOpen = g => !g.titel || g.items.length < 2 || (keuze.get(g.id) ?? Boolean(g.open))
  const plaats = (ouder, kind, i) => { if (ouder.children[i] !== kind) ouder.insertBefore(kind, ouder.children[i] || null) }

  function maakSectie(g) {
    const ul = maak("ul")
    const s = { ul, el: maak("section", { class: "groep" }) }
    if (g.titel) {
      s.titel = maak("span", { class: "groeptitel" })
      s.onder = maak("small")
      s.knop = maak("button", { type: "button", class: "groepkop druk", "data-flip": "ja" }, maak("span", {}, s.titel, s.onder), pijl())
      s.el.append(s.knop)
      const wissel = () => {
        const nu = laatste.find(x => x.id === g.id)
        keuze.set(g.id, !isOpen(nu))
        verander(() => dek.naWissel ? dek.naWissel() : dek.zet(laatste))
      }
      s.knop.addEventListener("click", wissel)
      // Ook een tik op de stapel zelf waaiert hem uit
      s.el.addEventListener("click", e => { if (!s.knop.contains(e.target) && s.el.classList.contains("dicht")) wissel() })
    }
    s.el.append(ul)
    return s
  }

  const dek = {
    el,
    zet(groepen, melding = null) {
      laatste = groepen
      const blijft = new Set()
      groepen.forEach((g, gi) => {
        let s = secties.get(g.id)
        if (!s) secties.set(g.id, s = maakSectie(g))
        const open = isOpen(g), zichtbaar = [...s.ul.children].filter(li => !li.hidden)
        const bron = zichtbaar[zichtbaar.length - 1]
        s.el.classList.toggle("dicht", !open)
        s.ul.inert = !open
        if (s.knop) {
          s.titel.textContent = g.titel
          s.onder.textContent = g.onder || ""
          s.knop.disabled = g.items.length < 2
          s.knop.setAttribute("aria-expanded", String(open))
        }
        plaats(el, s.el, gi)
        let plek = 0
        g.items.forEach((item, i) => {
          let li = kaarten.get(item.id)
          const nieuw = !li
          // Diep in een dichte stapel zie je niets: die kaart maken we pas bij het uitwaaieren
          if (nieuw && !open && i > 2) return
          if (nieuw) {
            const kaart = item.maak()
            li = maak("li", { "data-flip": "ja", class: kaart.classList.contains("open") ? "open" : "" }, kaart)
            kaarten.set(item.id, li)
          }
          blijft.add(item.id)
          if (open) li.hidden = false
          else if (i < 3) li.hidden = false
          li._bron = bron
          li._stapel = open ? -1 : i
          li.style.zIndex = g.titel ? String(20 - Math.min(i, 19)) : ""
          plaats(s.ul, li, plek++)
        })
      })
      for (const [id, li] of kaarten) if (!blijft.has(id)) { li.remove(); kaarten.delete(id) }
      const ids = new Set(groepen.map(g => g.id))
      for (const [id, s] of secties) if (!ids.has(id)) { s.el.remove(); secties.delete(id) }
      el.querySelector(":scope > .leeg")?.remove()
      if (melding) { melding.classList.add("leeg"); melding.dataset.flip = ""; el.append(melding) }
    },
    allesOpen: () => laatste.every(isOpen),
    dichte: () => laatste.filter(g => !isOpen(g)).map(g => g.id),
    zetOpen(ids) { ids.forEach(id => keuze.set(id, true)) },
    zetAlles(open) { keuze.clear(); if (open !== null) laatste.forEach(g => keuze.set(g.id, open)) },
  }
  return dek
}

// Knop die steeds een paar kaarten toevoegt
function maakMeer(stap, woord, vul) {
  let grens = stap
  const knop = maak("button", { type: "button", class: "knop breedknop druk", onclick: () => {
    const eerste = grens
    grens += stap
    verander(vul)
    if (knop.hidden) {                   // de knop verdwijnt: ga verder bij de eerste nieuwe kaart
      const lijst = knop.previousElementSibling.querySelectorAll("li")
      lijst[eerste]?.querySelector("button")?.focus({ preventScroll: true })
    }
  } })
  return {
    knop, opnieuw: () => { grens = stap },
    knip(items) {
      knop.hidden = items.length <= grens
      knop.textContent = `Toon meer ${woord} (nog ${items.length - grens})`
      return items.slice(0, grens)
    },
  }
}

// Filterbalk met een pil die naar de keuze vloeit
function segment(label, opties, waarde, kies) {
  const bak = maak("div", { class: "segment", role: "group", "aria-label": label })
  for (const [w, tekst, aantal] of opties) {
    const knop = maak("button", { type: "button", class: "druk", "aria-pressed": String(w === waarde), onclick: () => {
      if (knop.getAttribute("aria-pressed") === "true") return
      bak.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b === knop)))
      pil(knop)
      bak.scrollTo({ left: knop.offsetLeft - (bak.clientWidth - knop.offsetWidth) / 2, behavior: rustig.matches ? "auto" : "smooth" })
      kies(w)
    } }, tekst, aantal === undefined ? null : maak("small", {}, aantal))
    bak.append(knop)
  }
  const pil = maakPil(bak)
  pil(bak.querySelector("[aria-pressed=true]") || bak.querySelector("button"))
  return bak
}

// De voorkant van de pil is sneller dan de achterkant, daardoor rekt hij uit als een druppel
function maakPil(bak) {
  const el = maak("i", { class: "pil", "aria-hidden": "true" })
  bak.prepend(el)
  const teken = () => {
    el.style.transform = `translateX(${links.nu.p.toFixed(1)}px)`
    el.style.width = `${Math.max(0, rechts.nu.p - links.nu.p).toFixed(1)}px`
  }
  const links = new Veer(teken, { p: 0 }), rechts = new Veer(teken, { p: 0 })
  let doel = null, geplaatst = false
  const naar = () => {
    if (!doel || !doel.offsetWidth) return
    const a = doel.offsetLeft, b = a + doel.offsetWidth, heen = a >= links.doel.p
    links.zet({ p: a }, { respons: heen ? 0.46 : 0.28, demping: 0.82, direct: !geplaatst })
    rechts.zet({ p: b }, { respons: heen ? 0.28 : 0.46, demping: 0.82, direct: !geplaatst })
    geplaatst = true
  }
  const kijk = new ResizeObserver(naar)
  for (const k of bak.children) if (k !== el) kijk.observe(k)
  return knop => { doel = knop; naar() }
}

const pijl = () => maak("span", { class: "pijl", "aria-hidden": "true" })
const uitleg = tekst => maak("p", { class: "uitleg" }, tekst)

function leeg(titel, tekst) {
  return maak("div", {}, maak("div", { class: "kaart leegkaart" }, maak("h3", {}, titel), maak("p", { class: "zacht" }, tekst)))
}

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

function clubNaam(naam, extra = "") {
  return maak("span", { class: naam === club ? "club eigen" : "club" }, logo(naam), maak("span", {}, naam, extra ? maak("small", {}, extra) : null))
}

const bal = () => maak("span", { class: "logo bal", "aria-hidden": "true" }, "⚽")

// Logo van football-data.org. Lukt laden niet, dan komen er drie letters voor in de plaats.
function logo(naam) {
  const letters = () => maak("span", { class: "logo letters", "aria-hidden": "true" }, kort(naam).slice(0, 3).toUpperCase())
  const adres = (data.clubs.find(c => c.naam === naam) || {}).logo
  if (!adres) return letters()
  const img = maak("img", { class: "logo", width: 28, height: 28, referrerpolicy: "no-referrer" })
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
addEventListener("hashchange", () => teken(true))
addEventListener("online", laad)
let wachtOpMaat, breedte = innerWidth
addEventListener("resize", () => {       // na draaien van het scherm: stapels opnieuw uitlijnen
  if (innerWidth === breedte) return     // alleen de adresbalk van de telefoon schoof weg
  breedte = innerWidth
  clearTimeout(wachtOpMaat)
  wachtOpMaat = setTimeout(() => { if (getekend.el) herschik(getekend.el, () => {}, { direct: true }) }, 150)
})
// Komt iemand na een tijdje terug in dit tabblad, dan kijken we of er nieuwe data is
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && Date.now() - laatstGeprobeerd > 600000) laad()
})
teken()
laad()

// sw.js bewaart de pagina zelf, zodat de app ook zonder internet opent
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(e => console.warn("Offline openen werkt niet:", e))
