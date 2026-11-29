-- Tech Training: courses switched off for one employee (closed and not required, even when the position requires them).
ALTER TABLE "TrainingEmployee" ADD COLUMN "excludedCourseIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
