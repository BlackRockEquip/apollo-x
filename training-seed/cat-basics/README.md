# Cat Basics courses (Tech Training seed)

The eleven Cat Basics courses, imported in one click from Tech Training > Course manager
("Cat Basics courses ready to import"): seven from the Service Tech Training prototype (drivetrain, engines,
hydraulics) and the four Fundamentals of Electrical Systems courses (Parts A-D).

- `courses.json` - all eleven courses (chapters, lessons, pages of text).
- `covers/<course>.jpg` - course cover images.
- `img/<course>.json` - diagram packs: which image goes on which page, images as data URLs.
- `quiz/<course>.json` - final quiz pools written from the course text (25-32 questions each; a final attempt draws 25). Imported with the course, so certificates can be earned straight away. Courses imported before the quizzes existed get them from Course manager > "Updates ready for imported Cat courses". Review them like any content; change them in a new revision.

Diagram packs are included for the seven drivetrain, engine and hydraulics courses.

## Electrical courses (elec-a to elec-d)

Extracted from the original Cat CD-ROMs (Authorware files TECD9002.a6r, TECD9002B/C/D.a6r): the on-screen text of
every content screen, grouped into lessons by each chapter's table of contents and the course's own topic and segment
objectives screens. Long interactive sections (guided troubleshooting) are split into parts. They import as text.

The CD keeps pictures and narration in a separate Media folder (BEA*.BMP, *.MPG, *.WAV) whose lists do not map
one-to-one to the text screens, so the pictures are not placed automatically. Pages that refer to numbered callouts
("the battery disconnect switch (1)") read best once a diagram is added: per course with an image pack
(Course manager > course > Add diagrams), or page by page in the editor.

The material is Caterpillar's training content: it stays behind the company's Flo X sign-in.
