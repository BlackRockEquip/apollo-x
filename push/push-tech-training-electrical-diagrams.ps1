cd "C:\Projects\Apollo X Working"
# Tech Training: diagrams for the four Electrical courses (no migration). Run after push-tech-training-access-electrical.ps1.
npx vitest run tests/unit/tech-training-model.test.ts
git add training-seed/cat-basics tests/unit/tech-training-model.test.ts push/push-tech-training-electrical-diagrams.ps1
@'
Tech Training: diagrams placed in Electrical A-D, text tidy-up

- Image packs img/elec-a..d.json: 578 pages get their CD picture (video screens use a still from the clip).
  Pictures matched to screens by the Authorware media-record order anchored on narration length, then every
  match checked visually; one Part C connector-repair run corrected by hand.
- Eleven teaching screens that the quiz filter had dropped are back in the lesson text; answer options from the
  guided-practice questions that leaked into pages are removed (one all-option lesson dropped, elec-d-0-1-0-p2).
- Already-imported Electrical courses are offered the diagrams under "Updates ready for imported Cat courses".
- Test: every pack entry points at a real page and an image in the pack; no leaked options.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01Uze9oWtPeuuUwXHEar7AgS
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
