// Test de widget met een nagebootste Scriptable. Starten: node tests/test_widget.mjs
// Met "node tests/test_widget.mjs voorbeeld.html" maak je ook een plaatje van de indeling.
import assert from "node:assert/strict"
import fs from "node:fs"

const map = new URL("..", import.meta.url)
const code = fs.readFileSync(new URL("widget/fc-groningen.js", map), "utf8")
const json = JSON.parse(fs.readFileSync(new URL("docs/voorspellingen.json", map), "utf8"))
const Async = Object.getPrototypeOf(async function () {}).constructor
const CLUB = "FC Groningen"

class Vak {
  constructor(soort) { this.soort = soort; this.kinderen = []; this.richting = soort === "widget" ? "v" : "h" }
  erbij(k) { this.kinderen.push(k); return k }
  addText(t) { assert.equal(typeof t, "string"); return this.erbij({ soort: "tekst", tekst: t }) }
  addSpacer(n) { return this.erbij({ soort: "ruimte", n: n ?? null }) }
  addStack() { return this.erbij(new Vak("stack")) }
  addImage(b) { return this.erbij({ soort: "beeld", b }) }
  setPadding(...p) { this.rand = p }
  layoutVertically() { this.richting = "v" }
  centerAlignContent() { this.midden = true }
  presentLarge() { this.getoond = true }
}
const metKnop = V => class extends V {
  addButton(titel, o) { assert.ok(o.id); this.erbij({ soort: "knop", titel, id: o.id }) }
}

async function draai(geheugen, { actie = null, antwoord = json, status = 200, knoppen = true, familie = "large", param = null, nu = "2026-12-26T12:00:00Z" } = {}) {
  const log = []
  let widget
  const V = knoppen ? metKnop(Vak) : Vak
  V.prototype.addStack = function () { return this.erbij(new V("stack")) }
  class NepDate extends Date {
    constructor(...a) { a.length ? super(...a) : super(nu) }
    static now() { return new Date(nu).getTime() }
  }
  const font = dikte => grootte => ({ dikte, grootte })
  const omgeving = {
    FileManager: { local: () => ({
      documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`,
      readString: p => { if (!(p in geheugen)) throw new Error("bestaat niet"); return geheugen[p] },
      writeString: (p, s) => { log.push("bewaar " + p); geheugen[p] = s },
    }) },
    Request: class { async loadJSON() {
      log.push("netwerk")
      if (antwoord === null) throw new Error("geen internet")
      this.response = { statusCode: status }
      return structuredClone(antwoord)
    } },
    Color: class { constructor(h, a = 1) { this.h = h; this.a = a } },
    Font: { systemFont: font(400), mediumSystemFont: font(500), semiboldSystemFont: font(600), boldSystemFont: font(700) },
    LinearGradient: class {}, Size: class { constructor(w, h) { this.w = w; this.h = h } },
    Rect: class { constructor(x, y, w, h) { Object.assign(this, { x, y, w, h }) } },
    DrawContext: class { constructor() { this.r = [] } setFillColor(k) { this.k = k } fillRect(r) { this.r.push([r, this.k]) } getImage() { return { r: this.r, size: this.size } } },
    DateFormatter: class { string(d) {
      assert.ok(!isNaN(d))
      const o = { timeZone: "Europe/Amsterdam" }
      const deel = (x) => new Intl.DateTimeFormat("nl-NL", { ...o, ...x }).format(d)
      const v = { EEEE: { weekday: "long" }, MMMM: { month: "long" }, MMM: { month: "short" }, d: { day: "numeric" }, "HH:mm": { hour: "2-digit", minute: "2-digit" } }
      return this.dateFormat.replace(/EEEE|MMMM|MMM|HH:mm|d/g, m => deel(v[m]))
    } },
    ListWidget: class extends V { constructor() { super("widget"); log.push("teken") } },
    Script: { setWidget: w => { widget = w }, complete: () => log.push("klaar") },
    args: { widgetAction: actie && { id: actie }, widgetParameter: param }, config: { runsInWidget: true, widgetFamily: familie }, Date: NepDate,
  }
  await new Async(...Object.keys(omgeving), code)(...Object.values(omgeving))
  assert.ok(widget && log.at(-1) === "klaar")
  const alles = []
  ;(function loop(k) { alles.push(k); (k.kinderen || []).forEach(loop) })(widget)
  for (const t of alles.filter(k => k.soort === "tekst")) {
    assert.ok(t.font.grootte * t.minimumScaleFactor >= 10.99, `te klein: ${t.tekst}`)
    assert.ok(!/undefined|NaN|null/.test(t.tekst), `foute tekst: ${t.tekst}`)
  }
  return { widget, log, tekst: alles.filter(k => k.soort === "tekst").map(k => k.tekst).join(" | "), knoppen: alles.filter(k => k.soort === "knop") }
}

// Voorbeelddata: het echte bestand, met een datum bij de duels van Groningen
const metDuel = structuredClone(json)
metDuel.bijgewerkt = "2026-12-26T06:00:00+00:00"
const duel = metDuel.komende_duels.find(d => d.uit === CLUB)
Object.assign(duel, { aftrap: "2027-01-10T15:45:00+00:00", tijd_bekend: true, uitgesteld: false })
metDuel.komende_duels = [duel]
const gewoon = { antwoord: metDuel }
const beelden = []
const test = async (naam, f) => { await f(); console.log("ok  ", naam) }

await test("normaal laden toont de voorspelling", async () => {
  const r = await draai({}, gewoon)
  beelden.push(["Voorspelling", r.widget])
  assert.match(r.tekst, /Uit bij /); assert.match(r.tekst, /10 januari, 16:45/)
  assert.match(r.tekst, new RegExp(`${duel.procent.uit}% \\| Winst`))
  assert.doesNotMatch(r.tekst, /oud/)
  assert.match(r.tekst, /● ○ ○ ○/)
  assert.equal(r.knoppen.length, 1)
})
await test("knop bladert rond, slaat eerst op en gebruikt geen netwerk", async () => {
  const g = {}
  await draai(g, gewoon)
  for (const naam of ["Stand", "Seizoen", "Trackrecord", "Voorspelling"]) {
    const r = await draai(g, { ...gewoon, actie: "volgende" })
    if (naam !== "Voorspelling") beelden.push([naam, r.widget])
    assert.ok(r.tekst.startsWith(naam), r.tekst)
    assert.ok(!r.log.includes("netwerk"))
    assert.ok(r.log.indexOf("bewaar /d/fcg-weergave.json") < r.log.indexOf("teken"))
  }
})
await test("gewone verversing houdt de gekozen weergave", async () => {
  const g = {}
  await draai(g, gewoon); await draai(g, { actie: "volgende" })
  assert.ok((await draai(g, gewoon)).tekst.startsWith("Stand"))
})
await test("geen internet: oude data met 'oud', ook na een tik, en daarna herstel", async () => {
  const g = {}
  await draai(g, gewoon)
  const r = await draai(g, { antwoord: null })
  beelden.push(["Geen internet", r.widget])
  assert.match(r.tekst, /oud · 26 dec/); assert.match(r.tekst, /Uit bij/)
  assert.match((await draai(g, { antwoord: null, actie: "volgende" })).tekst, /oud ·/)
  assert.doesNotMatch((await draai(g, gewoon)).tekst, /oud ·/)
})
await test("foutpagina (404) en onzin overschrijven de goede data niet", async () => {
  const g = {}
  await draai(g, gewoon)
  assert.match((await draai(g, { ...gewoon, status: 404 })).tekst, /oud ·.*Uit bij/)
  assert.match((await draai(g, { antwoord: {} })).tekst, /oud ·.*Uit bij/)
})
await test("bestand niet bijgewerkt: na 36 uur 'oud'", async () => {
  assert.match((await draai({}, { ...gewoon, nu: "2026-12-28T12:00:00Z" })).tekst, /oud ·/)
})
await test("eerste keer zonder internet", async () => {
  const g = {}
  const r = await draai(g, { antwoord: null })
  assert.match(r.tekst, /Nog geen data/)
  assert.match((await draai(g, { ...gewoon, actie: "volgende" })).tekst, /^Stand.*Groningen/)
})
await test("kapot opgeslagen bestand", async () => {
  assert.match((await draai({ "/d/fcg-data.json": "{", "/d/fcg-weergave.json": "x" }, gewoon)).tekst, /Uit bij/)
})
await test("geen komend duel, en een duel dat al begonnen is", async () => {
  const r = await draai({}, { antwoord: { ...metDuel, komende_duels: [] } })
  beelden.push(["Geen duel", r.widget])
  assert.match(r.tekst, /Geen komend duel bekend/)
  assert.match((await draai({}, { ...gewoon, nu: "2027-01-10T15:46:00Z" })).tekst, /Geen komend duel bekend/)
})
await test("stand bovenaan, onderaan en zonder de club", async () => {
  for (const [plek, eerste] of [[0, 1], [17, 14]]) {
    const d = structuredClone(metDuel)
    const rij = d.stand.splice(d.stand.findIndex(r => r.club === CLUB), 1)[0]
    d.stand.splice(plek, 0, rij); d.stand.forEach((r, i) => { r.plek = i + 1 })
    const r = await draai({ "/d/fcg-weergave.json": '{"nr":1}' }, { antwoord: d })
    assert.match(r.tekst, new RegExp(`Ptn \\| ${eerste} \\|`)); assert.match(r.tekst, /▸ FC Groningen/)
  }
  const d = structuredClone(metDuel); d.stand = d.stand.filter(r => r.club !== CLUB)
  d.seizoenskansen = d.seizoenskansen.filter(r => r.club !== CLUB)
  for (const nr of [0, 1, 2, 3]) await draai({ "/d/fcg-weergave.json": `{"nr":${nr}}` }, { antwoord: d })
})
await test("trackrecord: terugtest heet terugtest, echte voorspellingen gaan voor", async () => {
  const g = { "/d/fcg-weergave.json": '{"nr":3}' }
  assert.match((await draai({ ...g }, gewoon)).tekst, /Terugtest/)
  const d = structuredClone(metDuel)
  d.trackrecord.duels = [d.terugtest.duels.find(x => x.thuis === CLUB)]
  d.trackrecord.per_club[CLUB] = d.trackrecord.alle_clubs = { aantal: 1, goed: 1, procent_goed: 100 }
  const r = await draai({ ...g }, { antwoord: d })
  assert.doesNotMatch(r.tekst, /Terugtest/); assert.match(r.tekst, /100% \| goed: 1 van 1/)
})
await test("oude Scriptable zonder knop en klein formaat", async () => {
  assert.match((await draai({}, { ...gewoon, knoppen: false })).tekst, /Werk Scriptable bij/)
  assert.match((await draai({}, { ...gewoon, familie: "small" })).tekst, /grote formaat/)
})

await test("elke club: alle weergaven kloppen", async () => {
  for (const c of json.clubs) for (const nr of [0, 1, 2, 3]) {
    const g = { "/d/fcg-weergave-wissel.json": JSON.stringify({ nr, club: c.naam }) }
    const r = await draai(g, { param: "wissel" })
    assert.ok(r.tekst.includes(`| ${c.naam} |`), `${c.naam} ${nr}`)
    assert.equal(r.widget.backgroundGradient.colors[0].h, c.kleuren.boven)
    if (nr === 0 && ["Ajax", "Heerenveen", "Cambuur", "Go Ahead Eagles", "Telstar", "Excelsior"].includes(c.naam)) beelden.push([c.naam, r.widget])
  }
})
await test("wisselen van club: heen, terug, rond en met behoud van weergave", async () => {
  const g = {}, n = json.clubs.map(c => c.naam), i = n.indexOf(CLUB)
  const eerste = await draai(g, { ...gewoon, param: "wissel" })
  assert.deepEqual(eerste.knoppen.map(k => k.titel), ["‹ Club", "Club ›", "Volgende"])
  const tik = (nr, param = "wissel") => draai(g, { antwoord: null, actie: eerste.knoppen[nr].id, param })
  const r = await tik(2)
  assert.ok(r.tekst.startsWith("Stand")); assert.ok(!r.log.includes("netwerk"))
  const v = await tik(1, null)           // ook goed als iOS de parameter bij een tik niet meegeeft
  assert.ok(v.tekst.startsWith("Stand") && v.tekst.includes(`▸ ${n[i + 1]}`), v.tekst)
  assert.ok(v.log.indexOf("bewaar /d/fcg-weergave-wissel.json") < v.log.indexOf("teken"))
  assert.ok((await tik(0)).tekst.includes(`▸ ${CLUB}`))
  for (let k = 0; k < n.length; k++) await tik(1)
  const rond = await draai(g, { ...gewoon, param: "wissel" })
  assert.ok(rond.tekst.includes(`▸ ${CLUB}`))
  beelden.push(["Wissel stand", rond.widget], ["Wissel", (await draai({ "/d/fcg-weergave-wissel.json": '{"nr":2,"club":"Go Ahead Eagles"}' }, { ...gewoon, param: "wissel" })).widget])
})
await test("wisselwidget verandert de gewone Groningen-widget niet", async () => {
  const g = {}
  await draai(g, gewoon)
  await draai(g, { ...gewoon, param: "wissel" })
  await draai(g, { actie: "wissel|club-verder" }); await draai(g, { actie: "wissel|volgende" })
  const r = await draai(g, gewoon)
  assert.ok(r.tekst.startsWith("Voorspelling") && r.tekst.includes(`| ${CLUB} |`)); assert.equal(r.knoppen.length, 1)
})
await test("vaste club via parameter, en een onbekende naam", async () => {
  const g = { "/d/fcg-weergave-ajax.json": '{"nr":1}' }
  assert.match((await draai(g, { ...gewoon, param: " ajax " })).tekst, /▸ Ajax/)
  assert.match((await draai({}, { ...gewoon, param: "groningen" })).tekst, /\| FC Groningen \|/)
  const r = await draai({}, { ...gewoon, param: "Barcelona" })
  beelden.push(["Onbekend", r.widget])
  assert.match(r.tekst, /Club niet gevonden/)
})
await test("bestand zonder kleuren: dan groen", async () => {
  const d = structuredClone(metDuel); d.clubs.forEach(c => { delete c.kleuren })
  const r = await draai({ "/d/fcg-weergave-wissel.json": '{"nr":1,"club":"Ajax"}' }, { antwoord: d, param: "wissel" })
  assert.equal(r.widget.backgroundGradient.colors[0].h, "#0B5D34")
})
await test("gekozen club is gedegradeerd", async () => {
  await draai({ "/d/fcg-weergave-wissel.json": '{"nr":0,"club":"Vitesse"}' }, { ...gewoon, param: "wissel" })
})

// Schets van de indeling in een browser (niet hetzelfde als een echte iPhone)
if (process.argv[2]) {
  const kleur = k => k ? `${k.h}${Math.round(k.a * 255).toString(16).padStart(2, "0")}` : ""
  const html = k => {
    if (k.soort === "tekst") return `<span style="font:${k.font.dikte} ${k.font.grootte}px/1.2 system-ui;color:${kleur(k.textColor)};${k.lineLimit === 1 ? "white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" : ""}min-width:0">${k.tekst}</span>`
    if (k.soort === "ruimte") return `<i style="${k.n === null ? "flex:1 1 0" : `flex:0 0 ${k.n}px`}"></i>`
    if (k.soort === "knop") return `<b style="font:600 14px system-ui;color:#4ade80;background:#ffffff22;padding:7px 14px;border-radius:16px;flex:none">${k.titel}</b>`
    if (k.soort === "beeld") return `<svg viewBox="0 0 ${k.b.size.w} ${k.b.size.h}" style="flex:none;width:100%">${k.b.r.map(([r, c]) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${c.h}"/>`).join("")}</svg>`
    const w = k.soort === "widget", vult = k.richting === "h" ? k.kinderen.some(x => x.soort === "ruimte" && x.n === null || x.soort === "stack") : true
    return `<div style="display:flex;min-width:0;box-sizing:border-box;flex-direction:${k.richting === "v" ? "column" : "row"};${k.midden ? "align-items:center;" : ""}${k.rand ? `padding:${k.rand.map(x => x + "px").join(" ")};` : ""}${k.cornerRadius ? `border-radius:${k.cornerRadius}px;` : ""}${k.backgroundColor ? `background:${kleur(k.backgroundColor)};flex:1;` : ""}${k.size ? `width:${k.size.w}px;flex:none;` : ""}${w ? `width:338px;height:354px;border-radius:22px;overflow:hidden;background:linear-gradient(${k.backgroundGradient.colors[0].h},${k.backgroundGradient.colors[1].h} 55%,#000);` : ""}">${k.kinderen.map(html).join("")}</div>`
  }
  fs.writeFileSync(process.argv[2], `<!doctype html><meta charset=utf-8><body style="margin:12px;background:#889;display:grid;grid-template-columns:repeat(3,338px);gap:14px">${beelden.map(b => html(b[1])).join("")}`)
}
console.log("Alle widgettests geslaagd")
