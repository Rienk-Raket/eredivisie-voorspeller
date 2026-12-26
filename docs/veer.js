// Beweging: kleine natuurkundige veren en het verplaatsen van kaarten.
// Een veer heeft een plek, een snelheid en een doel. Verandert het doel halverwege,
// dan buigt de beweging vanzelf om, zonder schok. Er is geen bibliotheek nodig.

// Staat op het toestel "minder beweging" aan, dan springt alles meteen naar zijn plek
const rustig = matchMedia("(prefers-reduced-motion: reduce)")

const lopend = new Set()
let vorigeTijd = 0

function stap(nu) {
  const dt = Math.min((nu - vorigeTijd) / 1000, 0.05)
  vorigeTijd = nu
  for (const v of [...lopend]) v.reken(dt)
  if (lopend.size) requestAnimationFrame(stap)
}

class Veer {
  constructor(teken, begin) {
    this.teken = teken
    this.nu = { ...begin }
    this.doel = { ...begin }
    this.snelheid = {}
    this.wacht = 0
    this.klaar = null
    this.stel(0.42, 0.8)
  }
  // respons = hoe snel (seconden), demping = 1 zonder natrillen, lager is speelser
  stel(respons, demping) {
    const w = 2 * Math.PI / respons
    this.k = w * w
    this.c = 2 * demping * w
  }
  begin(waarden) { Object.assign(this.nu, waarden) }
  zet(doel, { respons, demping = 0.8, wacht = 0, direct = false, klaar } = {}) {
    Object.assign(this.doel, doel)
    if (respons) this.stel(respons, demping)
    if (klaar !== undefined) this.klaar = klaar
    this.wacht = wacht / 1000
    if (direct || rustig.matches) return this.stop()
    this.teken(this.nu)
    if (!lopend.size) { vorigeTijd = performance.now(); requestAnimationFrame(stap) }
    lopend.add(this)
  }
  reken(dt) {
    if (this.wacht > 0) { this.wacht -= dt; return }
    let rust = true
    const stappen = Math.max(1, Math.ceil(dt * 240)), h = dt / stappen
    for (const as in this.doel) {
      let x = this.nu[as] ?? this.doel[as], s = this.snelheid[as] || 0
      for (let i = 0; i < stappen; i++) {
        s += (this.k * (this.doel[as] - x) - this.c * s) * h
        x += s * h
      }
      const fijn = as === "s" || as === "o" ? 0.001 : 0.1
      if (Math.abs(this.doel[as] - x) > fijn || Math.abs(s) > fijn * 20) rust = false
      this.nu[as] = x
      this.snelheid[as] = s
    }
    if (rust) this.stop()
    else this.teken(this.nu)
  }
  stop() {
    lopend.delete(this)
    Object.assign(this.nu, this.doel)
    this.snelheid = {}
    this.teken(this.nu)
    const k = this.klaar
    this.klaar = null
    if (k) k()
  }
}

// ---------- Een veer voor een element ----------
// x, y = verschuiven, s = grootte, rx/ry = kantelen, o = zichtbaarheid, b = vervagen, w/h = breedte en hoogte
const RUST = { x: 0, y: 0, s: 1, rx: 0, ry: 0, o: 1, b: 0 }

function veerVan(el) {
  if (!el._veer) el._veer = new Veer(n => tekenElement(el, n), RUST)
  return el._veer
}

function tekenElement(el, n) {
  let t = ""
  if (n.x || n.y) t += `translate3d(${n.x.toFixed(2)}px,${n.y.toFixed(2)}px,0) `
  if (n.rx || n.ry) t += `perspective(900px) rotateX(${n.rx.toFixed(2)}deg) rotateY(${n.ry.toFixed(2)}deg) `
  if (n.s !== 1) t += `scale(${n.s.toFixed(4)})`
  el.style.transform = t
  el.style.opacity = n.o === 1 ? "" : Math.max(0, Math.min(1, n.o)).toFixed(3)
  el.style.filter = n.b > 0.2 ? `blur(${n.b.toFixed(1)}px)` : ""
  if (n.w !== undefined) el.style.width = `${Math.max(0, n.w).toFixed(1)}px`
  if (n.h !== undefined) el.style.height = `${Math.max(0, n.h).toFixed(1)}px`
}

// ---------- Herschikken ----------
// Onthoud waar alles staat, verander de pagina, en laat elk onderdeel van zijn oude naar zijn
// nieuwe plek veren. Doet mee: alles met data-flip. Een .kaart daarin groeit of krimpt mee.
function herschik(wortel, wijzig, { nieuw = false, direct = false } = {}) {
  const alles = () => [...wortel.querySelectorAll("[data-flip]")]
  const kaartVan = el => el.querySelector(":scope > .kaart")
  const oud = new Map()
  if (!nieuw) {
    for (const el of alles()) {
      const r = el.getBoundingClientRect()
      if (!r.width) continue
      const k = kaartVan(el)
      oud.set(el, { midden: r.left + r.width / 2, top: r.top, onder: r.bottom, s: veerVan(el).nu.s, o: veerVan(el).nu.o,
        breed: el.offsetWidth, hoog: el.offsetHeight, w: k && k.offsetWidth, h: k && k.offsetHeight })
    }
  }
  wijzig()

  // Eerst alles kaal zetten, dan pas meten: dat scheelt veel rekenwerk voor de browser
  const nu = alles()
  for (const el of nu) {
    el.style.transform = "none"
    el.style.height = ""
    const k = kaartVan(el)
    if (k) { k.style.width = k.style.height = ""; delete k._veer?.nu.w; delete k._veer?.nu.h; delete k._veer?.doel.w; delete k._veer?.doel.h }
  }
  const maten = nu.map(el => {
    const r = el.getBoundingClientRect(), k = kaartVan(el)
    return { midden: r.left + r.width / 2, top: r.top, onder: r.bottom, breed: r.width, hoog: r.height, k, w: k && k.offsetWidth, h: k && k.offsetHeight }
  })
  const inBeeld = m => m && m.onder > -150 && m.top < innerHeight + 150

  let rij = 0
  nu.forEach((el, i) => {
    const m = maten[i], v = veerVan(el)
    if (!m.breed) { v.zet(RUST, { direct: true }); return }
    // In een dichte stapel liggen de kaarten iets lager en kleiner achter elkaar
    const plek = el._stapel ?? -1, diep = Math.min(Math.max(plek, 0), 2)
    const doel = { ...RUST, y: diep * (10 + 0.05 * m.hoog), s: 1 - 0.05 * diep, o: plek > 2 ? 0 : 1 }
    const naRust = () => { if ((el._stapel ?? -1) > 2) el.hidden = true }
    const o = oud.get(el), bron = !o && oud.get(el._bron)
    if (direct || !(inBeeld(m) || inBeeld(o))) {
      v.zet(doel, { direct: true, klaar: naRust })
      afronden(m.k)
      return
    }
    const van = o || bron
    if (van) v.begin({ x: van.midden - m.midden, y: van.top - m.top, s: van.s, o: o ? o.o : 0 })
    else v.begin({ x: 0, y: 34, s: 0.92, o: 0, b: nu.length < 40 ? 6 : 0 })
    const wacht = van && !bron ? Math.min(rij, 12) * 6 : Math.min(rij, 14) * 28
    if (!van || bron || Math.abs(van.top - m.top) > 1) rij++
    v.zet(doel, { respons: 0.5, demping: 0.78, wacht: o ? Math.min(wacht, 60) : wacht, klaar: naRust })

    // De kaart zelf groeit of krimpt; zijn plek op de pagina heeft meteen de eindmaat
    if (m.k && o && o.h && (Math.abs(o.h - m.h) > 1 || Math.abs(o.w - m.w) > 1)) {
      if (m.k._sluit) m.k._sluit(false)          // inhoud nog even laten zien tijdens het dichtvouwen
      el.style.height = `${m.hoog}px`
      const kv = veerVan(m.k)
      kv.begin({ w: o.w, h: o.h })
      kv.zet({ w: m.w, h: m.h, s: 1 }, { respons: 0.46, demping: 0.82, klaar: () => {
        el.style.height = ""
        for (const as of ["w", "h"]) { delete kv.nu[as]; delete kv.doel[as] }
        m.k.style.width = m.k.style.height = ""
        afronden(m.k)
      } })
    } else afronden(m.k)
  })

  // Wat verdwenen is, vervaagt op zijn oude plek
  if (direct || rustig.matches) return
  for (const [el, o] of oud) {
    if (wortel.contains(el) || !inBeeld(o) || o.o < 0.1) continue
    geest(el, o)
  }
}

function afronden(kaart) { if (kaart && kaart._sluit) kaart._sluit(true) }

function geest(el, o, doel = { s: 0.86, o: 0, b: 8 }) {
  el.inert = true
  el.classList.add("geest")
  Object.assign(el.style, { left: `${o.midden - o.breed / 2}px`, top: `${o.top}px`, width: `${o.breed}px`, height: `${o.hoog}px` })
  document.getElementById("geesten").append(el)
  const v = veerVan(el)
  v.begin({ x: 0, y: 0 })
  v.zet({ x: 0, y: 0, ...doel }, { respons: 0.34, demping: 1, klaar: () => el.remove() })
}

// ---------- Kleine effecten ----------
// Dezelfde veer als CSS-kromme, voor balken en ringen
const KROMME = (() => {
  const punten = []
  for (let i = 0; i <= 40; i++) {
    const t = i / 40 * 1.1, w = 11, z = 0.72, wd = w * Math.sqrt(1 - z * z)
    punten.push(i === 40 ? 1 : +(1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + z * w / wd * Math.sin(wd * t))).toFixed(4))
  }
  const linear = `linear(${punten.join(",")})`
  return CSS.supports("transition-timing-function", linear) ? linear : "cubic-bezier(.3,1.3,.5,1)"
})()
document.documentElement.style.setProperty("--veer", KROMME)

function speel(el, van, naar, wacht = 0, duur = 1000) {
  if (!rustig.matches) el.animate([van, naar], { duration: duur, delay: wacht, easing: KROMME, fill: "backwards" })
}

// Laat een getal oplopen. De eindtekst staat er meteen in, dus zonder beweging klopt hij ook.
function telOp(el, waarde, vorm) {
  el.textContent = vorm(waarde)
  if (rustig.matches || !waarde) return el
  new Veer(n => { el.textContent = vorm(n.g) }, { g: 0 }).zet({ g: waarde }, { respons: 0.8, demping: 1, klaar: () => { el.textContent = vorm(waarde) } })
  return el
}

// Indrukken: alles met .druk geeft even mee
addEventListener("pointerdown", e => {
  const knop = e.target.closest(".druk")
  if (!knop) return
  const el = knop.closest(".kaart") || knop
  veerVan(el).zet({ s: el === knop ? 0.94 : 0.975 }, { respons: 0.22, demping: 0.9 })
  const los = () => {
    veerVan(el).zet({ s: 1, rx: 0, ry: 0 }, { respons: 0.4, demping: 0.55 })
    for (const s of ["pointerup", "pointercancel"]) removeEventListener(s, los, true)
  }
  for (const s of ["pointerup", "pointercancel"]) addEventListener(s, los, true)
})

// Met een muis: licht volgt de cursor en de kaart kantelt een beetje mee
if (matchMedia("(hover: hover) and (pointer: fine)").matches) {
  let laatste = null
  addEventListener("pointermove", e => {
    const k = e.target.closest?.(".kaart") || null
    if (laatste && laatste !== k) veerVan(laatste).zet({ rx: 0, ry: 0 }, { respons: 0.6, demping: 0.7 })
    laatste = k
    if (!k) return
    const r = k.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
    k.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`)
    k.style.setProperty("--my", `${(y * 100).toFixed(1)}%`)
    if (k.classList.contains("kantel") && r.width < 460 && !e.buttons) veerVan(k).zet({ rx: (0.5 - y) * 5, ry: (x - 0.5) * 6 }, { respons: 0.5, demping: 0.8 })
  }, { passive: true })
  document.documentElement.addEventListener("pointerleave", () => {
    if (laatste) veerVan(laatste).zet({ rx: 0, ry: 0 }, { respons: 0.6, demping: 0.7 })
    laatste = null
  })
}
