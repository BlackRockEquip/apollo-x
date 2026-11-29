-- Tech Training: per-employee course access (all published courses, or only the selected ones).
CREATE TYPE "TrainingCourseAccess" AS ENUM ('ALL', 'SELECTED');

ALTER TABLE "TrainingEmployee"
  ADD COLUMN "courseAccess" "TrainingCourseAccess" NOT NULL DEFAULT 'ALL',
  ADD COLUMN "allowedCourseIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
