cd "C:\Projects\Apollo X Working"
# Tech Training: remove garbled CD-import pages (no migration). If push-tech-training-today.ps1 was never run, run that first.
npx vitest run tests/unit/tech-training-model.test.ts
git add training-seed/cat-basics src/lib/training/model.ts src/lib/training/courses.ts src/lib/training/imports.ts src/components/tech-training/CourseManager.tsx tests/unit/tech-training-model.test.ts push/push-tech-training-garbled-pages.ps1
@'
Tech Training: remove garbled pages left by the Cat CD import

- Drivetrain Part A "Torque Divider Operation" showed 21 pages of mixed characters after its three real pages
  (picture data from the CD read as text); Drivetrain Part B "Features and Benefits" had one more and a cut-off quiz
  question. Removed from the seed, with the pictures that were attached to them; the CD was checked and no wording
  is missing.
- Courses already imported: Course manager > "Updates ready for imported Cat courses" now also removes these pages
  (live revision and open draft, pictures kept in line, learners keep progress, audited as
  TRAINING_COURSE_TEXT_REPAIRED). Only pages looksGarbled() flags are touched; formulas and real text never are
  (checked against all 2,352 pages of the eleven courses).
- Tests: garbled-page check, no garbled page in the seed; local end-to-end clean-up of an imported course.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01Uze9oWtPeuuUwXHEar7AgS
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
