/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const sql = [
    "CREATE INDEX IF NOT EXISTS idx_events_stop_jenis ON passenger_events (stop, jenis)",
    "CREATE INDEX IF NOT EXISTS idx_events_trip_stop_jenis ON passenger_events (trip, stop, jenis)",
    "CREATE INDEX IF NOT EXISTS idx_events_jam_jenis ON passenger_events (strftime('%H', waktu, '+7 hours'), jenis)",
  ]
  sql.forEach((s) => app.db().newQuery(s).execute())
}, (app) => {
  const nama = ["idx_events_stop_jenis", "idx_events_trip_stop_jenis", "idx_events_jam_jenis"]
  nama.forEach((n) => app.db().newQuery("DROP INDEX IF EXISTS " + n).execute())
})
