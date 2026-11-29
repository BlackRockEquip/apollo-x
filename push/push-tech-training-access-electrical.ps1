cd "C:\Projects\Apollo X Working"
# Tech Training: per-employee course access + the four Electrical courses.
# NEW MIGRATION (1): 20261129090000_training_course_access (TrainingEmployee.courseAccess, allowedCourseIds).
npx prisma migrate deploy
npx prisma generate
npx vitest run tests/unit/tech-training-model.test.ts tests/unit/tech-training-markdown.test.ts
git add -A
@'
Tech Training: per-employee course access, and Electrical A-D courses

- Course access per employee: "All published courses" (default, nothing changes for existing employees) or
  "Only the courses ticked below". Courses the position requires and courses assigned to the person always stay open.
  Employee form has a grouped course picker; Employees list shows a Courses column (All / n of m); bulk
  "Course access" for selected employees: only these / also open / close these / back to all. Audited.
- Enforced on the server for the catalogue, course page, lesson, start and mentor questions (403 "not switched on
  for you"); learners with limited access see "Courses open to me".
- Seed: Fundamentals of Electrical Systems Parts A-D (elec-a..d) extracted from the Cat CD-ROMs - 59 lessons,
  ~680 pages of text, covers, and a final quiz pool per course (27-30 questions). Course manager offers them under
  "Cat Basics courses ready to import", with the CD diagrams placed on 578 pages (img/elec-a..d.json, matched
  by narration length and checked visually).
- PDF import retries once if pdf.js fails to start on the first call.
- Migration 20261129090000_training_course_access. Tests: tech-training-model (course access, seed checks).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01Uze9oWtPeuuUwXHEar7AgS
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
