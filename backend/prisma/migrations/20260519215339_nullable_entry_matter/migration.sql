-- DropForeignKey
ALTER TABLE "time_track_entries" DROP CONSTRAINT "time_track_entries_matterId_fkey";

-- AlterTable
ALTER TABLE "time_track_entries" ALTER COLUMN "matterId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "time_track_entries" ADD CONSTRAINT "time_track_entries_matterId_fkey" FOREIGN KEY ("matterId") REFERENCES "matters"("id") ON DELETE SET NULL ON UPDATE CASCADE;
