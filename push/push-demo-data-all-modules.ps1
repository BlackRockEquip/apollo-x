# Demo site: realistic data in every module (2026-11-30).
# Unzip this package into C:\Projects\Apollo X Working first (it adds scripts\seed-demo-extras.ts and scripts\demo-assets\,
# and replaces scripts\seed-demo-company.ts), then run this from the repo folder.
Set-Location "C:\Projects\Apollo X Working"
git add scripts/seed-demo-company.ts scripts/seed-demo-extras.ts scripts/demo-assets push/push-demo-data-all-modules.ps1
git commit -m "Demo site: fill every module with realistic demo data" -m "Twelve months of finished jobs for the dashboard and reports, commissions, failure reports with photos, testing reports, Tech Training progress and certificates, PEX units, job kits, inside jobs, outwork, RFQs, dimension reports, notifications and a support ticket. Only the demo company (TEST_DEMO) is touched." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01Uze9oYroUZVHECm1x9ArL4"
git push
