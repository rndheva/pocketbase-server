migrate((app) => {
  const col = app.findCollectionByNameOrId("passenger_events")
  const sudahAda = (col.indexes || []).some((x) => x.indexOf("idx_passenger_events_event_id") !== -1)
  if (sudahAda) return

  const hasil = arrayOf(new DynamicModel({ n: 0 }))
  app.db().newQuery(
    "SELECT COUNT(*) AS n FROM (SELECT event_id FROM passenger_events GROUP BY event_id HAVING COUNT(*) > 1)"
  ).all(hasil)
  if (hasil.length && hasil[0].n > 0) return

  try {
    col.addIndex("idx_passenger_events_event_id", true, "event_id", "")
    app.save(col)
  } catch (_) {}
}, (app) => {
  const col = app.findCollectionByNameOrId("passenger_events")
  col.removeIndex("idx_passenger_events_event_id")
  app.save(col)
})
