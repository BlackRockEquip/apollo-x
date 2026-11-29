cd "C:\Projects\Apollo X Working"
# Tech Training, everything from 29 Nov in one go (replaces the earlier push scripts from today; running those as well is harmless).
# NEW MIGRATIONS (2): 20261129090000_training_course_access, 20261129100000_training_course_exclusions.
npx prisma migrate deploy
npx prisma generate
npx vitest run tests/unit/tech-training-model.test.ts tests/unit/tech-training-markdown.test.ts
git add -A
@'
Tech Training: per-employee course access, switch off required courses, Electrical A-D with diagrams, certificate polish

- Course access per employee: all published courses (default) or selected courses only; bulk "Course access".
- Switch off a required course for one employee: the position's required courses each get an on/off switch in the
  employee form. Switched off = closed to that person and not required of them (Required column, compliance matrix,
  training records, "Enrol in required training"). Unfinished assignments of it are withdrawn on save, progress kept;
  assigning the course again switches it back on. Wins over "all courses" and over ticked courses. Audited.
- Course access section restyled to fit the form: choice cards, compact grouped course list, Required / Switched off tags;
  tick boxes and radios no longer take the text-box style.
- Seed: Fundamentals of Electrical Systems Parts A-D (elec-a..d) from the Cat CD-ROMs with final quizzes and the CD
  diagrams placed on 578 pages (matched by narration length, checked visually); dropped teaching screens restored and
  leaked guided-practice answer options removed.
- Certificate: company logo trimmed of white margins and blended into the paper (no white box), more room for the
  logo, company name not printed twice when there is no logo, CERTIFIED kept inside the seal, signature block lifted
  clear of the footer.
- PDF import retries once if pdf.js fails to start.
- Migrations 20261129090000_training_course_access, 20261129100000_training_course_exclusions.
  Tests: tech-training-model (access and switch-off rules, seed and image-pack checks).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01Uze9oWtPeuuUwXHEar7AgS
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
