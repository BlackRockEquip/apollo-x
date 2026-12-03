# Cat Basics courses (Tech Training seed)

The eleven Cat Basics courses, imported in one click from Tech Training > Course manager
("Cat Basics courses ready to import"): seven from the Service Tech Training prototype (drivetrain, engines,
hydraulics) and the four Fundamentals of Electrical Systems courses (Parts A-D).

- `courses.json` - all eleven courses (chapters, lessons, pages of text).
- `covers/<course>.jpg` - course cover images.
- `img/<course>.json` - diagram packs: which image goes on which page, images as data URLs.
- `quiz/<course>.json` - final quiz pools written from the course text (25-32 questions each; a final attempt draws 25). Imported with the course, so certificates can be earned straight away. Courses imported before the quizzes existed get them from Course manager > "Updates ready for imported Cat courses". Review them like any content; change them in a new revision.

Diagram packs are included for all eleven courses.

## Electrical courses (elec-a to elec-d)

Extracted from the original Cat CD-ROMs (Authorware files TECD9002.a6r, TECD9002B/C/D.a6r): the on-screen text of
every content screen, grouped into lessons by each chapter's table of contents and the course's own topic and segment
objectives screens. Long interactive sections (guided troubleshooting) are split into parts. They import with their diagrams.

Diagrams (`img/elec-*.json`, 578 pages with a picture): the CD keeps pictures and narration in a separate Media folder
(BEA*.BMP, *.MPG/*.AVI, *.WAV). Each screen's picture was matched to its text by the order of the media records in the
Authorware file, anchored on the length of each screen's narration (WAV length against word count), then every match was
checked by eye on contact sheets. Video screens use a still frame from the clip. One run in Part C (DT/CE/HD connector
repair) was one picture off and was corrected by hand. A page that holds several screens shows the first screen's picture.
Courses imported before the packs existed get them from Course manager > "Updates ready for imported Cat courses".

Text clean-up done at the same time: eleven teaching screens that had been dropped (they start with a question, e.g.
"What happens to current flow when the voltage across a load increases?") are back, and answer options from the
guided-practice questions that had leaked into the lesson text are removed.

The material is Caterpillar's training content: it stays behind the company's Flo X sign-in.

Clean-up 2026-12-03: the first CD imports read some picture data as text. Drivetrain Part A "Torque Divider
Operation" had 21 pages of mixed characters after its three real pages, and Drivetrain Part B "Features and Benefits"
had one, plus a cut-off quiz question. They are removed here, with the pictures that were attached to them.
Courses already imported are cleaned from Course manager > "Updates ready for imported Cat courses" ("garbled pages
to remove"); only pages that `looksGarbled` (src/lib/training/model.ts) flags are taken out, learners keep progress.
