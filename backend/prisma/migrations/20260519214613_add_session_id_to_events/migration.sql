-- AlterTable
ALTER TABLE "time_track_events" ADD COLUMN     "timeTrackSessionId" TEXT;

-- CreateIndex
CREATE INDEX "time_track_events_timeTrackSessionId_idx" ON "time_track_events"("timeTrackSessionId");
