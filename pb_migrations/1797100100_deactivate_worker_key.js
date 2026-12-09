migrate((app) => {
  let rec = null
  try {
    rec = app.findFirstRecordByFilter("api_keys", "kelompok = {:k}", { k: "bisin-integrasi" })
  } catch (_) {}
  if (!rec) return
  if (rec.getBool("aktif")) {
    rec.set("aktif", false)
    app.save(rec)
  }
}, (app) => {
  let rec = null
  try {
    rec = app.findFirstRecordByFilter("api_keys", "kelompok = {:k}", { k: "bisin-integrasi" })
  } catch (_) {}
  if (!rec) return
  rec.set("aktif", true)
  app.save(rec)
})
