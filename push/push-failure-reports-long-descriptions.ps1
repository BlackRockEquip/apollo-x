cd "C:\Projects\Apollo X Working"
# Failure Reports: long descriptions print in full (no more "..."). No migration.
git add -A
@'
Failure Reports: long descriptions print in full instead of being cut off with "..."

- User: "when typing in descriptions, if it is long the description is cutoff and ... is shown".
- Photo pages: rows are no longer all the same height. A photo with a long description gets a taller row, the others get a
  little less; if the page is then full, the next photo moves to the next page. A description too long to sit beside its photo
  goes under it (photo on top). Shared planner in model.ts drives the builder, the preview, the editor's "Page 3 - row 1"
  labels and the page count, so they always agree.
- Page 1 / page 2 photos shrink further to make room for a long description; the opening remark gets smaller text before it
  takes more than half of page 2.
- Findings: very long comments / notes flow onto a "Findings (continued)" page instead of running past the footer.
- Text is only shortened when it cannot fit even at the smallest size; the print preview and Create Report now say which text
  that was, so nothing is cut silently.
- Tests: 4 new unit tests (22 total).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01Uze9oWQMSgA2rwfJEsDMsg
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
