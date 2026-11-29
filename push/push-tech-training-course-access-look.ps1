cd "C:\Projects\Apollo X Working"
# Tech Training: tidy the per-employee "Course access" section (UI only, no migration).
git add src/components/tech-training/EmployeesWorkspace.tsx src/components/tech-training/tt.css push/push-tech-training-course-access-look.ps1
@'
Tech Training: course access section fits the employee form

- Tick boxes and radios no longer pick up the text-box style (full width, padding, 38px height) inside form fields.
- Course access is two choice cards (All published courses / Selected courses only), selected card in gold.
- Course picker is a compact grouped list: header with "n of m courses open" and Tick all / Clear, a group row with
  its own count (part-ticked shows a dash), course rows with code and a "Required" tag for courses the position needs.
- Same choice cards in the bulk "Course access" dialog.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01Uze9oWtPeuuUwXHEar7AgS
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
