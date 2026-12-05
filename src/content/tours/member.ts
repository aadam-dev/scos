import type { TourStep } from "@/components/tour/guided-tour";

/**
 * Member dashboard tour. `selector` values are optional hooks: add `data-tour="..."` attributes to
 * the matching elements to get a spotlight; steps without a matching element render as a centred card.
 */
export const memberTour: TourStep[] = [
  {
    id: "dashboard",
    title: "Your dashboard",
    body: "Hours, your next meeting, and what needs attention this week, all in one place.",
    selector: '[data-tour="dashboard"]',
  },
  {
    id: "logbook",
    title: "Logbook",
    body: "Record community-service activities with evidence, then export a PDF for IOU review.",
    selector: '[data-tour="logbook"]',
  },
  {
    id: "events",
    title: "Events",
    body: "RSVP to webinars and workshops, and download a calendar invite when you are going.",
    selector: '[data-tour="events"]',
  },
  {
    id: "academy",
    title: "Academy",
    body: "Learn the committee roles, then pass the orientation quiz so your chair knows you are ready.",
    selector: '[data-tour="academy"]',
  },
  {
    id: "palette",
    title: "Jump anywhere",
    body: "Press ⌘K (or Ctrl+K) at any time to open the command palette and jump to a page.",
  },
];
