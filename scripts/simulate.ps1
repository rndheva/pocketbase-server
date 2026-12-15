param(
  [string]$Base = "http://127.0.0.1:8090",
  [string]$ApiKey = $env:BISIN_API_KEY,
  [int]$TickMs = 1000,
  [int]$StepsPerLeg = 10,
  # normal    : perilaku awal (acak sedang, bus dikosongkan di halte ujung)
  # jam-sibuk : yang naik banyak, yang turun sedikit -> bus cepat ramai sampai penuh
  # sepi      : yang naik sedikit -> bus tetap lengang
  # penuh     : tidak ada yang turun di halte biasa -> bus cepat penuh dan bertahan sampai halte ujung
  # bocor     : penumpang "lupa" turun, di halte ujung hanya separuh yang tercatat turun
  # campuran  : tiap bus diberi skenario berbeda (sekaligus mengaktifkan -UjiPenolakan)
  [ValidateSet("normal", "jam-sibuk", "sepi", "penuh", "bocor", "campuran")]
  [string]$Skenario = "normal",
  # Menyisipkan kasus tepi: naik saat penuh, turun saat kosong, kiriman ganda
  [switch]$UjiPenolakan
)

if ($Skenario -eq "campuran") { $UjiPenolakan = $true }

$Profil = @{
  "normal"    = @{ turunMaks = 4; naikMaks = 6;  bersihkanUjung = "semua" }
  "jam-sibuk" = @{ turunMaks = 2; naikMaks = 9;  bersihkanUjung = "semua" }
  "sepi"      = @{ turunMaks = 4; naikMaks = 2;  bersihkanUjung = "semua" }
  "penuh"     = @{ turunMaks = 0; naikMaks = 10; bersihkanUjung = "semua" }
  "bocor"     = @{ turunMaks = 0; naikMaks = 4;  bersihkanUjung = "separuh" }
}
$UrutanCampuran = @("jam-sibuk", "penuh", "sepi", "normal", "bocor")

function Enc($s) { [uri]::EscapeDataString($s) }

function Err-Text($e) {
  $m = $e.ErrorDetails.Message
  if (-not $m) { $m = $e.Exception.Message }
  return $m
}

function Send-Json($path, $obj) {
  Invoke-RestMethod -Method Post -Uri "$Base$path" -ContentType "application/json" `
    -Headers @{ "X-API-Key" = $ApiKey } -Body ($obj | ConvertTo-Json)
}

function Send-Event($s, $stop, $jenis, $eventId = $null) {
  if (-not $eventId) { $eventId = "sim-" + [guid]::NewGuid().ToString() }
  $body = @{
    event_id = $eventId
    bus_id   = $s.bus.id
    trip_id  = $s.trip.id
    stop_id  = $stop.id
    jenis    = $jenis
  }
  try {
    $r = Send-Json "/api/bisin/events" $body
    if ($null -ne $r.current) { $s.current = [int]$r.current }
    $s.last = $r
    if ($jenis -eq "board" -and -not $r.duplicate) { $s.lastBoardId = $eventId }
    return $r
  } catch {
    Write-Host "  ! $jenis ditolak: $(Err-Text $_)" -ForegroundColor Yellow
    return $null
  }
}

$trips = (Invoke-RestMethod "$Base/api/collections/trips/records?filter=$(Enc "status='ongoing'")&perPage=100").items
if (-not $trips) { throw "Tidak ada trip ongoing." }

$sims = @()
foreach ($t in $trips) {
  $rs = (Invoke-RestMethod "$Base/api/collections/route_stops/records?filter=$(Enc "route='$($t.route)'")&sort=sequence&expand=stop&perPage=100").items
  $pts = @($rs | ForEach-Object {
    [pscustomobject]@{
      id   = $_.expand.stop.id
      name = $_.expand.stop.name
      lat  = [double]$_.expand.stop.latitude
      lng  = [double]$_.expand.stop.longitude
    }
  })
  if ($pts.Count -lt 2) { continue }

  $bus = Invoke-RestMethod "$Base/api/collections/buses/records/$($t.bus)"

  $occ = @((Invoke-RestMethod "$Base/api/collections/occupancy/records?filter=$(Enc "bus='$($bus.id)'")").items)
  $cur = 0
  if ($occ.Count -gt 0) { $cur = [int]$occ[0].current }

  $start = ($sims.Count * 2) % ($pts.Count - 1)

  $namaProfil = $Skenario
  if ($Skenario -eq "campuran") { $namaProfil = $UrutanCampuran[$sims.Count % $UrutanCampuran.Count] }

  $sims += [pscustomobject]@{
    bus = $bus; trip = $t; stops = $pts
    idx = $start; dir = 1; step = 0; current = $cur; last = $null
    profil = $namaProfil; lastBoardId = $null
  }
}

Write-Host "Simulasi jalan untuk $($sims.Count) bus, skenario: $Skenario. Tekan Ctrl+C untuk berhenti." -ForegroundColor Cyan
if ($UjiPenolakan) { Write-Host "Uji penolakan aktif: baris '! ... ditolak' dan 'uji:' di bawah memang disengaja." -ForegroundColor DarkYellow }
foreach ($s in $sims) { Write-Host ("  {0,-12} -> {1}" -f $s.bus.plate, $s.profil) -ForegroundColor DarkGray }

while ($true) {
  foreach ($s in $sims) {
    $from = $s.stops[$s.idx]
    $nextIdx = $s.idx + $s.dir
    $to = $s.stops[$nextIdx]

    $s.step++
    $f = $s.step / $StepsPerLeg
    $lat = $from.lat + ($to.lat - $from.lat) * $f
    $lng = $from.lng + ($to.lng - $from.lng) * $f

    try {
      Send-Json "/api/bisin/location" @{
        bus_id = $s.bus.id; latitude = $lat; longitude = $lng
        speed = (Get-Random -Minimum 20 -Maximum 41)
      } | Out-Null
    } catch {
      Write-Host "  ! lokasi gagal: $(Err-Text $_)" -ForegroundColor Yellow
    }

    if ($s.step -ge $StepsPerLeg) {
      $s.idx = $nextIdx
      $s.step = 0
      $stop = $s.stops[$s.idx]
      $terminal = ($s.idx -eq 0) -or ($s.idx -eq $s.stops.Count - 1)

      $p = $Profil[$s.profil]
      if ($terminal) {
        if ($p.bersihkanUjung -eq "separuh") { $nAlight = [int][Math]::Floor($s.current / 2) } else { $nAlight = $s.current }
      } else {
        $nAlight = Get-Random -Minimum 0 -Maximum ([Math]::Min($s.current, $p.turunMaks) + 1)
      }
      for ($i = 0; $i -lt $nAlight; $i++) { Send-Event $s $stop "alight" | Out-Null }

      $room = [int]$s.bus.capacity - $s.current
      $nBoard = [Math]::Min((Get-Random -Minimum 0 -Maximum ($p.naikMaks + 1)), $room)
      for ($i = 0; $i -lt $nBoard; $i++) { Send-Event $s $stop "board" | Out-Null }

      $cat = ""
      if ($s.last) { $cat = $s.last.category }
      $pct = [Math]::Round(100 * $s.current / [int]$s.bus.capacity, 1)
      Write-Host "[$($s.bus.plate)] $($stop.name): turun $nAlight, naik $nBoard -> $($s.current)/$($s.bus.capacity) ($pct%) $cat"

      if ($UjiPenolakan) {
        if ($s.current -ge [int]$s.bus.capacity) {
          Write-Host "  uji: bus penuh, coba naik satu lagi (harus ditolak)" -ForegroundColor DarkYellow
          Send-Event $s $stop "board" | Out-Null
        }
        if ($s.current -eq 0 -and (Get-Random -Minimum 0 -Maximum 3) -eq 0) {
          Write-Host "  uji: bus kosong, coba turun (harus ditolak)" -ForegroundColor DarkYellow
          Send-Event $s $stop "alight" | Out-Null
        }
        if ($s.lastBoardId -and (Get-Random -Minimum 0 -Maximum 4) -eq 0) {
          $r = Send-Event $s $stop "board" $s.lastBoardId
          if ($r) { Write-Host "  uji: kiriman ganda, duplicate=$($r.duplicate) (harus True, jumlah tidak berubah)" -ForegroundColor DarkYellow }
          $s.lastBoardId = $null
        }
      }

      if (($s.idx + $s.dir -lt 0) -or ($s.idx + $s.dir -ge $s.stops.Count)) { $s.dir = -$s.dir }
    }
  }
  Start-Sleep -Milliseconds $TickMs
}