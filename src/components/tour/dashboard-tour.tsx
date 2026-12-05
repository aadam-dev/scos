"use client";

import { useCallback, useState } from "react";
import { GuidedTour, type TourProgress } from "@/components/tour/guided-tour";
import { memberTour } from "@/content/tours/member";
import { saveTourProgress } from "@/actions/tour";

export function DashboardTour({
  initialCompleted,
}: {
  initialCompleted?: boolean;
}) {
  const [open, setOpen] = useState(!initialCompleted);

  const onProgress = useCallback(async (progress: TourProgress) => {
    if (progress.event === "completed" || progress.event === "dismissed") {
      setOpen(false);
      await saveTourProgress({
        tourId: "member",
        stepId: progress.stepId,
        event: progress.event,
      });
    }
  }, []);

  if (!open) return null;
  return <GuidedTour steps={memberTour} open={open} onProgress={onProgress} />;
}
