# Copy the master engine (engine/ah-core.js and engine/ah-core.css) into every page folder.
# Run it after changing the engine. With -Check it only reports which copies differ.
param([switch]$Check)
$root = Split-Path $PSScriptRoot -Parent
$folders = 'hub', 'processes', 'raser', 'hsqc', 'tocsy', 'mixer'
$drift = 0
foreach ($d in $folders) {
  foreach ($f in 'ah-core.js', 'ah-core.css') {
    $src = Join-Path $root "engine\$f"; $dst = Join-Path $root "$d\$f"
    $same = (Test-Path $dst) -and ((Get-FileHash $src).Hash -eq (Get-FileHash $dst).Hash)
    if (-not $same) {
      $drift++
      if ($Check) { Write-Output "differs: $d\$f" }
      else { Copy-Item $src $dst -Force; Write-Output "updated: $d\$f" }
    }
  }
}
if ($drift -eq 0) { Write-Output 'All engine copies match engine/.' }
elseif ($Check) { exit 1 }
