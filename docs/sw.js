// Service worker: een klein hulpscript dat de pagina bewaart, zodat de app ook zonder internet opent.
// Met internet krijg je altijd de nieuwste versie. De bewaarde versie is alleen de reserve.
const OPSLAG = "voorspeller"
const PAGINA = ["./", "stijl.css", "veer.js", "app.js"]

self.addEventListener("install", e => {
  e.waitUntil(caches.open(OPSLAG).then(c => c.addAll(PAGINA.map(p => new Request(p, { cache: "no-cache" })))))
})

self.addEventListener("fetch", e => {
  const adres = new URL(e.request.url)
  // voorspellingen.json slaan we over: app.js bewaart die zelf en weet dan ook dat de data oud is
  const vanPagina = PAGINA.some(p => new URL(p, self.registration.scope).pathname === adres.pathname)
  if (e.request.method !== "GET" || adres.origin !== location.origin || !vanPagina) return
  e.respondWith(haal(adres.origin + adres.pathname))
})

async function haal(adres) {
  const opslag = await caches.open(OPSLAG)
  try {
    const antwoord = await fetch(adres, { cache: "no-cache" })
    if (antwoord.ok) await opslag.put(adres, antwoord.clone())
    return antwoord
  } catch (fout) {
    return (await opslag.match(adres)) || Response.error()
  }
}
