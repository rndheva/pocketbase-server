/// Menambah field "wilayah" pada routes (jenis bus per wilayah Bandung)
/// dan menyeragamkan warna rute per wilayah:
///   kota = biru, utara = merah, timur = kuning, selatan = ungu.
migrate((app) => {
  const col = app.findCollectionByNameOrId("routes")

  if (!col.fields.getByName("wilayah")) {
    col.fields.add(new SelectField({
      name: "wilayah",
      maxSelect: 1,
      values: ["kota", "utara", "selatan", "timur"],
    }))
    app.save(col)
  }

  const peta = {
    A: { wilayah: "kota", color: "#1E88E5" },
    B: { wilayah: "utara", color: "#E53935" },
    C: { wilayah: "timur", color: "#F9A825" },
  }

  for (const code in peta) {
    let rute = null
    try {
      rute = app.findFirstRecordByFilter("routes", "code = {:c}", { c: code })
    } catch (_) {
      continue // rute dengan kode ini belum ada di database ini, lewati
    }
    rute.set("wilayah", peta[code].wilayah)
    rute.set("color", peta[code].color)
    app.save(rute)
  }
}, (app) => {
  // Kembalikan seperti semula
  const col = app.findCollectionByNameOrId("routes")
  if (col.fields.getByName("wilayah")) {
    col.fields.removeByName("wilayah")
    app.save(col)
  }
  try {
    const c = app.findFirstRecordByFilter("routes", "code = 'C'")
    c.set("color", "#43A047")
    app.save(c)
  } catch (_) {}
})
