// FC Groningen-widget voor Scriptable (1.8 of nieuwer), groot formaat.
// De widget rekent niets uit: hij toont alleen wat in voorspellingen.json staat.

// ===== INSTELLINGEN: pas alleen dit blok aan =====
const CONFIG = {
  url: "https://rienk-raket.github.io/eredivisie-voorspeller/voorspellingen.json", // adres van jouw bestand
  club: "FC Groningen",
  verversUren: 3,   // vroegste moment; de iPhone bepaalt het echte tijdstip
  oudNaUren: 36,    // daarna staat er "oud" bij, want normaal komt er elke dag nieuwe data
}
// =================================================

const WEERGAVEN = ["Voorspelling", "Stand", "Seizoen", "Trackrecord"]
const WIT = new Color("#FFFFFF")
const ZACHT = new Color("#C4D6CA")
const GROEN = new Color("#4ADE80")
const VLAK = new Color("#FFFFFF", 0.09)
const VLAK_CLUB = new Color("#4ADE80", 0.24)

// ---------- Opslag op de iPhone ----------
const fm = FileManager.local()
const pad = naam => fm.joinPath(fm.documentsDirectory(), naam)
const PAD_STAAT = pad("fcg-weergave.json")
const PAD_DATA = pad("fcg-data.json")

function lees(p) {
  try { return JSON.parse(fm.readString(p)) } catch (e) { return null }
}
function bewaar(p, inhoud) { fm.writeString(p, JSON.stringify(inhoud)) }

// ---------- 1. Knop: kies de weergave en sla die meteen op ----------
const actie = args.widgetAction          // leeg als er niet op een knop is getikt
let nr = Number((lees(PAD_STAAT) || {}).nr) || 0
if (actie && actie.id === "volgende") nr += 1
nr = nr % WEERGAVEN.length               // na de laatste weer de eerste
bewaar(PAD_STAAT, { nr })

// ---------- 2. Data: bij een tik de opgeslagen data, anders downloaden ----------
let data = lees(PAD_DATA)
let mislukt = false
if (!actie || !data) {
  try {
    const verzoek = new Request(CONFIG.url)
    verzoek.timeoutInterval = 10
    const nieuw = await verzoek.loadJSON()
    if (verzoek.response && verzoek.response.statusCode >= 400) throw new Error("status")
    data = kiesClub(nieuw)
    data.mislukt = false
    bewaar(PAD_DATA, data)
  } catch (e) {
    mislukt = true
    if (data) {                          // onthouden, zodat "oud" na een tik blijft staan
      data.mislukt = true
      bewaar(PAD_DATA, data)
    }
  }
}

// Bewaar alleen wat deze widget nodig heeft; dat scheelt geheugen
function kiesClub(d) {
  if (!Array.isArray(d.stand) || !Array.isArray(d.komende_duels)) throw new Error("inhoud")
  const vanClub = w => w.thuis === CONFIG.club || w.uit === CONFIG.club
  const deel = t => ({ ...t.per_club[CONFIG.club], alle: t.alle_clubs, duels: t.duels.filter(vanClub).slice(0, 5) })
  return {
    bijgewerkt: d.bijgewerkt,
    duels: d.komende_duels.filter(w => vanClub(w) && w.aftrap && !w.uitgesteld),
    stand: d.stand,
    seizoen: d.seizoenskansen.find(r => r.club === CONFIG.club) || null,
    echt: deel(d.trackrecord),
    terugtest: deel(d.terugtest),
  }
}

// ---------- 3. Tekenen ----------
const familie = config.widgetFamily || "large"
const widget = familie === "large" || familie === "extraLarge" ? maakWidget() : maakMelding()
widget.refreshAfterDate = new Date(Date.now() + CONFIG.verversUren * 3600000)
if (config.runsInWidget || actie) Script.setWidget(widget)
else await widget.presentLarge()
Script.complete()

function basis() {
  const w = new ListWidget()
  const verloop = new LinearGradient()   // donkergroen naar zwart
  verloop.colors = [new Color("#0B5D34"), new Color("#052A18"), new Color("#000000")]
  verloop.locations = [0, 0.55, 1]
  w.backgroundGradient = verloop
  w.setPadding(16, 16, 14, 16)
  return w
}

function maakMelding() {
  const w = basis()
  tekst(w, "Kies het grote formaat voor deze widget.", 13, "semibold").lineLimit = 4
  return w
}

function maakWidget() {
  const w = basis()

  // Kop: naam van de weergave links, moment van bijwerken rechts
  const kop = w.addStack()
  kop.centerAlignContent()
  tekst(kop, WEERGAVEN[nr], 18, "bold")
  kop.addSpacer()
  tekst(kop, versheid(), 11, "medium", ZACHT)
  tekst(w, CONFIG.club, 12, "semibold", GROEN)
  w.addSpacer()

  if (!data) geenData(w)
  else [toonVoorspelling, toonStand, toonSeizoen, toonTrackrecord][nr](w)

  // Voet: stipjes voor de plek links, knop rechts
  w.addSpacer()
  const voet = w.addStack()
  voet.centerAlignContent()
  tekst(voet, WEERGAVEN.map((_, i) => (i === nr ? "●" : "○")).join(" "), 12, "bold", GROEN)
  voet.addSpacer(8)
  tekst(voet, `${nr + 1} van ${WEERGAVEN.length}`, 11, "medium", ZACHT)
  voet.addSpacer()
  if (typeof voet.addButton === "function") voet.addButton("Volgende", { id: "volgende" })
  else tekst(voet, "Werk Scriptable bij voor de knop", 11, "medium", ZACHT)
  return w
}

function versheid() {
  if (!data) return ""
  const uren = (Date.now() - new Date(data.bijgewerkt).getTime()) / 3600000
  const oud = mislukt || data.mislukt || uren > CONFIG.oudNaUren
  return (oud ? "oud · " : "") + datum(data.bijgewerkt, "d MMM HH:mm")
}

function geenData(w) {
  tekst(w, "Nog geen data", 20, "bold")
  w.addSpacer(6)
  tekst(w, "Controleer je internet en het adres bovenin het script. Open het script daarna één keer in Scriptable.", 13, "regular", ZACHT).lineLimit = 5
}

// ---------- Weergave 1: voorspelling ----------
function toonVoorspelling(w) {
  const duel = data.duels.find(d => new Date(d.aftrap).getTime() > Date.now())
  if (!duel) return geenDuel(w)
  const thuis = duel.thuis === CONFIG.club
  tekst(w, `${thuis ? "Thuis tegen" : "Uit bij"} ${thuis ? duel.uit : duel.thuis}`, 22, "bold")
  w.addSpacer(2)
  tekst(w, datum(duel.aftrap, duel.tijd_bekend ? "EEEE d MMMM, HH:mm" : "EEEE d MMMM") + (duel.tijd_bekend ? "" : ", tijd volgt"), 13, "medium", ZACHT)
  w.addSpacer()

  // Kansen gezien vanuit onze club
  const p = duel.procent
  const kansen = [["Winst", thuis ? p.thuis : p.uit], ["Gelijk", p.gelijk], ["Verlies", thuis ? p.uit : p.thuis]]
  const kolommen = w.addStack()
  kansen.forEach(([naam, kans], i) => {
    if (i) kolommen.addSpacer()
    const k = kolommen.addStack()
    k.layoutVertically()
    tekst(k, `${kans}%`, 26, "bold", i === 0 ? GROEN : WIT)
    tekst(k, naam, 12, "medium", ZACHT)
  })
  w.addSpacer(8)
  w.addImage(balk(kansen.map(k => k[1])))
  w.addSpacer()

  const rij = w.addStack()
  const s = duel.top_scores[0]
  tegel(rij, "Waarschijnlijkste score", s.score, `${kort(duel.thuis)} - ${kort(duel.uit)}, ${procent(s.kans)}`)
  rij.addSpacer(10)
  tegel(rij, "Zekerheid", hoofdletter(duel.zekerheid), duel.met_odds ? "Op basis van odds" : "Nog zonder odds")
}

function geenDuel(w) {
  tekst(w, "Geen komend duel bekend", 20, "bold")
  w.addSpacer(4)
  tekst(w, "Zodra het programma bekend is, staat de voorspelling hier.", 13, "regular", ZACHT).lineLimit = 2
  w.addSpacer()
  const rij = w.addStack()
  const plek = data.stand.find(r => r.club === CONFIG.club)
  const vorig = data.echt.duels[0] || data.terugtest.duels[0]
  tegel(rij, "Plek nu", plek ? `${plek.plek}e` : "-", plek ? `${plek.punten} punten` : "Niet in de Eredivisie")
  rij.addSpacer(10)
  tegel(rij, "Laatste duel", vorig ? vorig.uitslag : "-", vorig ? `${kort(vorig.thuis)} - ${kort(vorig.uit)}` : "Nog niet gespeeld")
}

// Balk met drie delen; de percentages staan er in dezelfde volgorde boven
function balk(delen) {
  const breed = 900, hoog = 54, gat = 8
  const t = new DrawContext()
  t.size = new Size(breed, hoog)
  t.opaque = false
  t.respectScreenScale = false
  const kleuren = [GROEN, new Color("#D1D5DB"), new Color("#6B7280")]
  let x = 0
  delen.forEach((d, i) => {
    const b = (breed - 2 * gat) * d / 100
    t.setFillColor(kleuren[i])
    t.fillRect(new Rect(x, 0, b, hoog))
    x += b + gat
  })
  return t.getImage()
}

// ---------- Weergave 2: stand ----------
function toonStand(w) {
  const i = data.stand.findIndex(r => r.club === CONFIG.club)
  if (i < 0) {
    tekst(w, `${CONFIG.club} staat niet in de Eredivisie-stand.`, 16, "semibold").lineLimit = 3
    return
  }
  // Twee clubs erboven en twee eronder; bovenaan of onderaan schuift dat op
  const van = Math.max(0, Math.min(i - 2, data.stand.length - 5))
  standRij(w, ["#", "Club", "Gsp", "Saldo", "Ptn"], 11, ZACHT, null)
  data.stand.slice(van, van + 5).forEach(r => {
    w.addSpacer(5)
    const eigen = r.club === CONFIG.club
    const saldo = r.saldo > 0 ? `+${r.saldo}` : String(r.saldo)
    standRij(w, [String(r.plek), (eigen ? "▸ " : "") + r.club, String(r.gespeeld), saldo, String(r.punten)], 15, WIT, eigen ? VLAK_CLUB : VLAK)
  })
}

function standRij(w, cellen, grootte, kleur, vlak) {
  const rij = w.addStack()
  rij.centerAlignContent()
  rij.setPadding(vlak ? 7 : 0, 8, vlak ? 7 : 0, 8)
  if (vlak) { rij.backgroundColor = vlak; rij.cornerRadius = 8 }
  const breedtes = [26, 0, 34, 44, 34]
  const dik = vlak === VLAK_CLUB ? "bold" : "medium"
  cellen.forEach((c, i) => {
    if (i === 1) {                       // de clubnaam krijgt alle ruimte die over is
      tekst(rij, c, grootte, dik, kleur)
      rij.addSpacer()
      return
    }
    const cel = rij.addStack()
    cel.size = new Size(breedtes[i], 0)
    if (i > 1) cel.addSpacer()           // getallen rechts uitlijnen
    tekst(cel, c, grootte, i === 4 && vlak ? "bold" : dik, kleur)
    if (i === 0) cel.addSpacer()
  })
}

// ---------- Weergave 3: seizoen ----------
function toonSeizoen(w) {
  const s = data.seizoen
  if (!s) {
    tekst(w, "Geen seizoenskansen bekend", 18, "bold")
    return
  }
  tekst(w, "Kans op Europa", 13, "medium", ZACHT)
  tekst(w, procent(s.europa), 44, "bold", GROEN)
  tekst(w, `Kans op plek 4 t/m 7 (play-offs): ${procent(s.playoffs_europa)}`, 12, "medium", ZACHT)
  w.addSpacer()
  const rij = w.addStack()
  const nu = data.stand.find(r => r.club === CONFIG.club)
  tegel(rij, "Verwachte plek", `${Math.round(s.verwachte_plek)}e`, nu ? `Nu ${nu.plek}e` : "")
  rij.addSpacer(10)
  tegel(rij, "Verwachte punten", String(Math.round(s.verwachte_punten)), nu ? `Nu ${nu.punten} punten` : "")
  w.addSpacer()
  tekst(w, `Nacompetitie ${procent(s.nacompetitie)}  ·  Directe degradatie ${procent(s.degradatie_direct)}`, 12, "medium", ZACHT)
}

// ---------- Weergave 4: trackrecord ----------
function toonTrackrecord(w) {
  // Zolang er nog geen echte voorspelling is afgelopen, tonen we de terugtest met dat woord erbij
  const echt = data.echt.aantal > 0
  const r = echt ? data.echt : data.terugtest
  const kop = w.addStack()
  kop.centerAlignContent()
  tekst(kop, r.aantal ? `${r.procent_goed}%` : "-", 32, "bold", GROEN)
  kop.addSpacer(10)
  const uitleg = kop.addStack()
  uitleg.layoutVertically()
  tekst(uitleg, r.aantal ? `goed: ${r.goed} van ${r.aantal} duels` : "nog geen duels", 13, "semibold")
  tekst(uitleg, echt ? `Alle clubs: ${r.alle.procent_goed}% van ${r.alle.aantal}` : "Terugtest, nog geen echte voorspelling", 11, "medium", ZACHT)
  kop.addSpacer()

  r.duels.forEach(d => {
    w.addSpacer(5)
    const rij = w.addStack()
    rij.centerAlignContent()
    const links = rij.addStack()
    links.layoutVertically()
    tekst(links, `${kort(d.thuis)} ${d.uitslag} ${kort(d.uit)}`, 13, "semibold")
    tekst(links, `Voorspeld: ${tip(d)}`, 11, "regular", ZACHT)
    rij.addSpacer()
    tekst(rij, d.goed ? "✓ Goed" : "✗ Fout", 12, "bold", d.goed ? GROEN : WIT)
  })
}

function tip(d) {
  const p = d.procent
  if (p.gelijk >= p.thuis && p.gelijk >= p.uit) return `gelijk (${p.gelijk}%)`
  return p.thuis >= p.uit ? `winst ${kort(d.thuis)} (${p.thuis}%)` : `winst ${kort(d.uit)} (${p.uit}%)`
}

// ---------- Hulpjes ----------
function tekst(plek, inhoud, grootte, dikte = "regular", kleur = WIT) {
  const t = plek.addText(inhoud)
  t.font = { regular: Font.systemFont, medium: Font.mediumSystemFont, semibold: Font.semiboldSystemFont, bold: Font.boldSystemFont }[dikte](grootte)
  t.textColor = kleur
  t.lineLimit = 1
  t.minimumScaleFactor = Math.max(0.6, 11 / grootte)   // nooit kleiner dan 11 pt
  return t
}

function tegel(rij, titel, waarde, onder) {
  const t = rij.addStack()
  t.layoutVertically()
  t.setPadding(10, 12, 10, 12)
  t.backgroundColor = VLAK
  t.cornerRadius = 12
  tekst(t, titel, 11, "medium", ZACHT)
  tekst(t, waarde, 24, "bold")
  const regel = t.addStack()
  tekst(regel, onder, 11, "medium", ZACHT)
  regel.addSpacer()                      // maakt de tegel zo breed mogelijk
}

function procent(kans) {
  const p = kans * 100
  if (p > 0 && p < 1) return "<1%"
  if (p > 99 && p < 100) return ">99%"
  return `${Math.round(p)}%`
}

function kort(naam) { return naam.replace(/^(FC|PEC|RKC|NAC) /, "") }
function hoofdletter(s) { return s.charAt(0).toUpperCase() + s.slice(1) }
function datum(iso, vorm) {
  const f = new DateFormatter()
  f.locale = "nl_NL"
  f.dateFormat = vorm
  return f.string(new Date(iso))
}
