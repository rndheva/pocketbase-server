migrate((app) => {
  let col = null
  try {
    col = app.findCollectionByNameOrId("api_keys")
  } catch (_) {}

  if (!col) {
    col = new Collection({
      type: "base",
      name: "api_keys",
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: "kelompok", type: "text", required: true },
        { name: "key", type: "text", required: true },
        { name: "aktif", type: "bool" },
        { name: "catatan", type: "text" },
      ],
      indexes: ["CREATE UNIQUE INDEX idx_api_keys_key ON api_keys (key)"],
    })
    app.save(col)
  }

  const daftar = [
    ["bisin-integrasi", "Layanan integrasi Bis.In (Cloudflare Worker)"],
    ["ontime", "Kelompok Duo Trio (OnTime)"],
    ["delight-travel", "Kelompok sabeb (DELIGHT TRAVEL)"],
  ]

  daftar.forEach(([kelompok, catatan]) => {
    let ada = null
    try {
      ada = app.findFirstRecordByFilter("api_keys", "kelompok = {:k}", { k: kelompok })
    } catch (_) {}
    if (ada) return
    const rec = new Record(col)
    rec.set("kelompok", kelompok)
    rec.set("key", "bisin_" + $security.randomString(40))
    rec.set("aktif", true)
    rec.set("catatan", catatan)
    app.save(rec)
  })

  const users = app.findCollectionByNameOrId("users")
  users.createRule = null
  users.updateRule = "id = @request.auth.id && @request.body.role:isset = false"
  app.save(users)
}, (app) => {
  try {
    const col = app.findCollectionByNameOrId("api_keys")
    app.delete(col)
  } catch (_) {}
})
