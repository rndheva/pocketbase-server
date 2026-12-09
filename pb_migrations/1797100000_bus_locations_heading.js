migrate((app) => {
  const col = app.findCollectionByNameOrId("bus_locations")
  let berubah = false

  if (!col.fields.getByName("heading")) {
    col.fields.add(new NumberField({ name: "heading", min: 0, max: 360 }))
    berubah = true
  }
  if (!col.fields.getByName("arah")) {
    col.fields.add(new NumberField({ name: "arah", min: -1, max: 1, onlyInt: true }))
    berubah = true
  }

  if (berubah) app.save(col)
}, (app) => {
  const col = app.findCollectionByNameOrId("bus_locations")
  if (col.fields.getByName("heading")) col.fields.removeByName("heading")
  if (col.fields.getByName("arah")) col.fields.removeByName("arah")
  app.save(col)
})
