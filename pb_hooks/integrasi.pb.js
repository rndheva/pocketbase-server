routerAdd("GET", "/api/integrasi", (e) => {
  const lib = require(`${__hooks}/integrasi_lib.js`)
  return e.json(200, lib.status())
})

routerAdd("GET", "/api/integrasi/eta-halte", (e) => {
  const lib = require(`${__hooks}/integrasi_lib.js`)
  const stopId = String(e.request.url.query().get("stop_id") || "").trim()
  if (!stopId) throw new BadRequestError("stop_id wajib diisi")
  return e.json(200, lib.etaHalte(e, stopId))
})

routerAdd("GET", "/api/integrasi/kondisi-sekitar", (e) => {
  const lib = require(`${__hooks}/integrasi_lib.js`)
  return e.json(200, lib.kondisiSekitar(e))
})

routerAdd("GET", "/api/integrasi/atraksi", (e) => {
  const lib = require(`${__hooks}/integrasi_lib.js`)
  return e.json(200, lib.atraksi(e))
})

routerAdd("GET", "/api/integrasi/berangkat-ke-halte", (e) => {
  const lib = require(`${__hooks}/integrasi_lib.js`)
  return e.json(200, lib.berangkatKeHalte(e))
})
