cd "C:\Projects\Apollo X Working"
# Copies the three Cat Basics diagram packs saved to Downloads into the training seed, then commits and pushes.
# No migrations, no code changes.
$packs = "drivetrain-b.json", "fde-1.json", "hyd-1.json"
$from = Join-Path $env:USERPROFILE "Downloads"
$to = "training-seed\cat-basics\img"
foreach ($p in $packs) {
  $src = Join-Path $from $p
  if (-not (Test-Path $src)) { Write-Error "Missing $src - save it from the 'Cat diagram packs (helper)' artifact first."; exit 1 }
  Copy-Item $src (Join-Path $to $p) -Force
  Write-Host "Copied $p ($([math]::Round((Get-Item $src).Length / 1MB, 1)) MB)"
}
$readme = "training-seed\cat-basics\README.md"
(Get-Content $readme -Raw) `
  -replace 'Diagram packs included: drivetrain-a, fde-2, hyd-2, hyd-3\.', 'Diagram packs included for all seven courses.' `
  -replace '(?s)Not included \(too large to copy across in this build\).*?image pack \.json\)"\.\r?\n', '' |
  Set-Content $readme -NoNewline -Encoding UTF8
git add training-seed/cat-basics/img training-seed/cat-basics/README.md
@'
Tech Training: diagram packs for Drivetrain B, FDE 1 and HYD 1

- training-seed/cat-basics/img: the last three Cat Basics diagram packs, so all seven courses import with their diagrams.
- Courses already imported without them: Course manager > "Updates ready for imported Cat courses" adds them.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01Uze9oWtPeuuUwXHEar7AgS
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
