# Mengganti data rute/halte/bus dengan isi file seed (default: rute nyata Metro Jabar Trans).
# Menghapus: passenger_events, occupancy, bus_locations, trips, buses, route_stops, routes, stops.
# TIDAK menyentuh: users, api_keys, grup, kunci API.
# Hentikan simulator dulu sebelum menjalankan skrip ini.
param(
  [string]$Base = "http://127.0.0.1:8090",
  [string]$SeedFile = (Join-Path $PSScriptRoot "seed-metrojabartrans.json"),
  [switch]$HanyaCek,
  [switch]$Ya   # lewati konfirmasi (untuk uji otomatis)
)
$ErrorActionPreference = "Stop"
$data = Get-Content $SeedFile -Raw -Encoding UTF8 | ConvertFrom-Json
Write-Host "Target : $Base" -ForegroundColor Cyan
Write-Host "Seed   : $($data.routes.Count) rute, $($data.stops.Count) halte, $($data.buses.Count) bus" -ForegroundColor Cyan

if ($HanyaCek) { Write-Host "Mode cek: tidak ada yang diubah."; return }

$hapus = @("passenger_events","occupancy","bus_locations","trips","buses","route_stops","routes","stops")
$email = $env:BISIN_SU_EMAIL; $plain = $env:BISIN_SU_PW
if (-not $email) { $email = Read-Host "Email superuser" }
if (-not $plain) {
  $pw = Read-Host "Password" -AsSecureString
  $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($pw))
}
$auth = Invoke-RestMethod -Method Post -Uri "$Base/api/collections/_superusers/auth-with-password" `
  -ContentType "application/json" -Body (@{ identity = $email; password = $plain } | ConvertTo-Json)
$h = @{ Authorization = $auth.token }

Write-Host "`nData yang AKAN DIHAPUS di $Base :" -ForegroundColor Yellow
foreach ($c in $hapus) {
  $n = (Invoke-RestMethod -Headers $h "$Base/api/collections/$c/records?perPage=1").totalItems
  Write-Host ("  {0,-18} {1}" -f $c, $n)
}
$ok = "GANTI"
if (-not $Ya) { $ok = Read-Host "`nKetik GANTI untuk melanjutkan" }
if ($ok -ne "GANTI") { Write-Host "Dibatalkan."; return }

foreach ($c in $hapus) {
  try {
    # Truncate: dikosongkan di sisi server sekaligus (cepat, tanpa hapus satu per satu)
    Invoke-RestMethod -Method Delete -Headers $h -Uri "$Base/api/collections/$c/truncate" | Out-Null
  } catch {
    Write-Host "  truncate $c gagal ($($_.Exception.Message)), hapus satu per satu..." -ForegroundColor Yellow
    while ($true) {
      $page = (Invoke-RestMethod -Headers $h "$Base/api/collections/$c/records?perPage=200&fields=id").items
      if (-not $page -or $page.Count -eq 0) { break }
      foreach ($r in $page) { Invoke-RestMethod -Method Delete -Headers $h -Uri "$Base/api/collections/$c/records/$($r.id)" | Out-Null }
    }
  }
  $sisa = (Invoke-RestMethod -Headers $h "$Base/api/collections/$c/records?perPage=1").totalItems
  if ($sisa -ne 0) { throw "Koleksi $c masih berisi $sisa data setelah dikosongkan. Dihentikan." }
  Write-Host "  dikosongkan: $c"
}

function Add-Record($col, $obj) {
  $bytes = [System.Text.Encoding]::UTF8.GetBytes(($obj | ConvertTo-Json))
  Invoke-RestMethod -Method Post -Headers $h -Uri "$Base/api/collections/$col/records" `
    -ContentType "application/json; charset=utf-8" -Body $bytes
}

$routeId = @{}; $stopId = @{}
foreach ($r in $data.routes) {
  $rec = Add-Record "routes" @{ code = $r.code; name = $r.name; color = $r.color; wilayah = $r.wilayah }
  $routeId[$r.code] = $rec.id
}
foreach ($s in $data.stops) {
  $rec = Add-Record "stops" @{ name = $s.name; latitude = $s.latitude; longitude = $s.longitude }
  $stopId[$s.name] = $rec.id
}
foreach ($x in $data.route_stops) {
  Add-Record "route_stops" @{ route = $routeId[$x.route]; stop = $stopId[$x.stop]; sequence = $x.sequence } | Out-Null
}
foreach ($b in $data.buses) {
  $rec = Add-Record "buses" @{ plate = $b.plate; route = $routeId[$b.route]; capacity = $b.capacity }
  Add-Record "trips" @{ bus = $rec.id; route = $routeId[$b.route]; status = "ongoing" } | Out-Null
}
Write-Host "`nSelesai: $($data.routes.Count) rute, $($data.stops.Count) halte, $($data.buses.Count) bus, trip ongoing dibuat." -ForegroundColor Green
