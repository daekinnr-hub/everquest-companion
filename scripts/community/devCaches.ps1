# devCaches.ps1 - when scripts/start_companion.ps1 clears the dev caches (its step 6): the vite pre-bundle
# (node_modules\.vite) and the dev channel's Electron 'Cache' and 'Code Cache'. A stale pre-bundle once left
# title-bar clicks, overlay checkboxes and the character picker silently dead with identical code (2026-08-25),
# so every launch cleared them, and every launch then re-bundled the dependencies and lost the code cache.
# Since 2026-12-15 (owner: "if we can reduce build waste do it") they are cleared only when what they are built from
# changed since the last clear: the lock file, npm's record of the installed tree (node_modules\.package-lock.json,
# rewritten by every npm install or ci, so a by-hand install counts too), the vite and electron-vite configs, and
# the installed Electron version. The key is kept in node_modules\.cache\eqc-dev-caches.stamp, so a fresh
# node_modules clears them too. -ClearCaches on the launcher clears them whatever the key says.
# Dot-sourced by start_companion.ps1; tests/devCaches.test.mts runs these functions on temporary folders.

function Get-DevCacheKey([string]$Repo) {
  $files = @('package-lock.json', 'node_modules\.package-lock.json', 'node_modules\electron\package.json', 'node_modules\electron\dist\version')
  $files += @(Get-ChildItem $Repo -File -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -like 'vite.config.*' -or $_.Name -like 'electron.vite.config.*' } |
      Sort-Object Name | ForEach-Object { $_.Name })
  $lines = foreach ($rel in $files) {
    $p = Join-Path $Repo $rel
    if (Test-Path $p -PathType Leaf) { "$rel=$((Get-FileHash $p -Algorithm SHA256).Hash)" } else { "$rel=-" }
  }
  $bytes = [Text.Encoding]::UTF8.GetBytes(($lines -join "`n"))
  $sha = [Security.Cryptography.SHA256]::Create()
  try { return ([BitConverter]::ToString($sha.ComputeHash($bytes)) -replace '-', '').ToLowerInvariant() } finally { $sha.Dispose() }
}

# Clears the three caches when the key moved (or -Force), then records the key. Returns why it cleared, or $null.
function Clear-DevCaches([string]$Repo, [string]$DevData, [switch]$Force) {
  $stamp = Join-Path $Repo 'node_modules\.cache\eqc-dev-caches.stamp'
  $key = Get-DevCacheKey $Repo
  $prev = if (Test-Path $stamp -PathType Leaf) { (Get-Content $stamp -Raw).Trim() } else { '' }
  $why = if ($Force) { '-ClearCaches' } elseif ($prev -eq '') { 'no stamp' } elseif ($prev -ne $key) { 'the lock file, a vite config or Electron changed' } else { $null }
  if ($null -eq $why) { return $null }
  foreach ($dir in @((Join-Path $Repo 'node_modules\.vite'), (Join-Path $DevData 'Cache'), (Join-Path $DevData 'Code Cache'))) {
    if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }
  }
  New-Item -ItemType Directory -Force (Split-Path $stamp) | Out-Null
  Set-Content -Path $stamp -Value $key -NoNewline
  return $why
}
