import type { ShellApp } from "@/lib/apps";

/**
 * The guide: a walk through SCOS for whoever has signed in.
 *
 * Built from the navigation itself (lib/apps.ts), so it covers exactly the pages
 * this person can open and cannot point at something that is not there. A page
 * without an entry in PAGE_GUIDE is a test failure (guide.test.ts).
 *
 * One tour to start, then one per app. Each step opens the real page and lights
 * its row in the menu, or the page's heading where the menu is hidden (a phone).
 */

export type GuidePlacement = "right" | "left" | "top" | "bottom" | "center";

export interface GuideStep {
  title: string;
  body: string;
  /** A `data-tour` value; empty for a note about the whole page. */
  target: string;
  route: string | null;
  placement: GuidePlacement;
}

export interface GuideTour {
  slug: string;
  title: string;
  description: string;
  steps: GuideStep[];
}

/** What each page is for and what to do there. Two sentences at most. */
export const PAGE_GUIDE: Record<string, string> = {
  "/dashboard": "Your home page: what needs you today, how your semester is going and what is coming up. Come back here whenever you are lost.",
  "/notifications": "Everything SCOS has told you, newest first. Filter to unread or to one area, and open a row to go straight to it.",
  "/profile": "Your details and how SCOS reaches you: on screen, by email straight away, or in one daily summary. You can also download your logbook and put your meetings in your phone's calendar.",
  "/activities": "Your service hours, with their stage from draft to reviewed by IOU. Meetings and events you are marked present at are added for you; log the rest yourself.",
  "/activities/new": "Log an activity while it is fresh: what you did, how long, and a photo or file. Tick the members who were with you, and it goes in their logbooks too.",
  "/service-forms": "The form IOU asks for before it approves your hours. Choose your logs, send it to be signed, upload the signed copy to IOU, then say here what they answered.",
  "/admin/service-forms": "Every supervisor form your members have sent, and who still has to upload theirs. When a member says IOU approved one, check it and confirm.",
  "/officer/forms": "Students send their hours here for your signature. Save your signature once, then check the work, grade it and sign. SCOS opens the next one for you.",
  "/reports": "Turn your logbook into a report for IOU. Check the total, and download it.",
  "/rewards": "What IOU offers active committee members. See what you have done, what is left, and ask for a reward once the list is complete.",
  "/admin/activities": "Your committee's logs, ready to check before they go to IOU. Ask for missing evidence, mark what you have sent, then mark what IOU has reviewed. Someone else marks your own.",
  "/admin/reports": "Export the whole committee's logbook for a period, ready to send to IOU.",
  "/admin/certificates": "Certificates your members have been issued, each with a code anyone can check. Withdraw one here if it should no longer be relied on.",
  "/admin/rewards": "Confirm the three things SCOS can't count for each member: Awareness Month, their role, and being active. They need these before they can ask for a reward.",
  "/requests": "Send something to the SC Officers: a student's issue, a speaker to approve, or an idea. An issue opens as a conversation, and you see when it is solved.",
  "/meetings/all-rep": "Meetings of every committee with the SC Officers. Join from here, and type the code on the screen to be counted.",
  "/officer/requests": "Students' issues, with urgent and unanswered ones first. Take one, reply, and mark it as solved. Speakers and ideas are below them.",
  "/officer/all-rep": "Plan a meeting for every committee. When it starts, open check-in and show the code on the screen.",
  "/officer/rewards": "Rewards members have asked for. Confirm each one, then record when it went to IOU and when it was given.",
  "/meetings": "Meetings happening now, the ones waiting for your answer, and what is coming up. Say whether you can come in one tap.",
  "/meetings/calendar": "The same meetings laid out by month, so clashes and gaps are easy to see.",
  "/meetings/resolutions": "The register of what the committee has decided, with the meeting each decision came from.",
  "/meetings/archive": "Past meetings by year, each with its minutes, attendance and documents.",
  "/meetings/live": "Check in here when a meeting is open: type the code shown in the meeting. This is what counts as attendance.",
  "/meetings/regular": "The day and time your committee meets. Set it once and SCOS puts each meeting in the calendar, invites everyone and asks for the minutes afterwards.",
  "/officer/meetings": "Which committees are meeting every month and writing it down, and the reasons given when a meeting didn't happen.",
  "/meetings/new": "For a one-off meeting, set when it is needed. Everyone you invite is told and asked whether they can come.",
  "/admin/meetings": "Run your meetings: open check-in, put the QR code on a screen, write the minutes and publish them when they are signed off.",
  "/admin/attendance": "Who came to what. Correct a record here if someone could not check in, and SCOS keeps a note of the change.",
  "/planning": "The committee's board: ideas, what is planned, what is under way and what is done, each with an owner and a date.",
  "/admin/planning": "Add plans, give them an owner and a date, and move them along. Owners are reminded as the date comes near.",
  "/my-events": "Events you have said yes to and others you can join. Add them to your calendar from here.",
  "/admin/events": "Create an event, publish it and see who is coming. Afterwards, tick who came, and their hours are added for them.",
  "/admin/webinars": "Set up webinars and share the joining link with the people who registered.",
  "/visits": "Record where the committee went and who was there, and their hours are added for them. Open a visit to add the people you met, typed in like a spreadsheet or pasted from one.",
  "/visits/people": "Everyone you met who agreed to hear from you: what they want, who is following up and when. Open a name to call them and write down how it went.",
  "/qr": "Turn a referral link, or any other, into a QR code for flyers and slides. Save the links you use often, then download a picture or a print file.",
  "/admin/outreach": "Put volunteer shifts on the public outreach page. People who sign up appear under Join requests.",
  "/announcements": "News, invitations and questions from your committee and the SC Officers. The ones that need a reply come first; open one to answer it.",
  "/announcements/new": "Write to the whole committee once. Say what you need back, send it, then see who opened it and remind the rest.",
  "/officer/messages": "Write once to every committee, all the chairs, or the ones you pick. See who opened each message, from which committee, and remind only those who haven't replied.",
  "/awareness": "Add your part to Awareness Month: photos, numbers and a sentence on what you did. It feeds the committee's report.",
  "/awareness/report": "The committee's Awareness Month report, built from everyone's evidence. Sections fill in as people add to them, then the chair signs it off.",
  "/awareness/results": "The top reports of each Awareness Month and the honourable mentions, once the officers publish them. Your own committee's scores and the judges' comments are here too.",
  "/officer/awareness/judging": "Choose who judges the reports and what they score. When judging closes, settle the ranking here at the all-rep meeting and publish it.",
  "/officer/awareness": "Every committee's Awareness report side by side: who has submitted, who is late, and which are waiting for your decision.",
  "/finance": "Money in and out by campaign, with a receipt for each entry and a running balance. If you paid in your own currency, SCOS works out the dollars from the rate you give it.",
  "/funding": "Ask IOU to pay for a programme. Draw up the budget line by line, send it, then report on what you spent.",
  "/officer/funding": "Budgets from every committee. Set the funds there are to give, then approve each one, lower it line by line, or decline it with a reason.",
  "/documents": "Every file you may open, from evidence and receipts to minutes and reports. Search by name or pick a folder, and each download is recorded.",
  "/archive": "Photos and files your committee has kept.",
  "/admin": "How the committee is doing: who is active, who may need a word, and the work in progress.",
  "/taking-part": "How you are doing, by the same rules as everyone else. If you will be away, say until when, and the meetings you miss won't count.",
  "/admin/taking-part": "Who has started missing meetings, and why SCOS says so. Call them, then note it here so nobody asks them twice.",
  "/admin/members": "Everyone in the committee, and those still to join. Add people by name now and their email later, give them a role, or pause and restore a membership.",
  "/admin/intake": "People asking to join. Read their note, then accept or decline; they are told either way.",
  "/admin/committee": "The committee's name, place, leaders and semester dates, as they appear on reports.",
  "/admin/archive": "Add photos and files worth keeping, so the next committee can find them.",
  "/admin/semester": "How this semester stands and what is still loose. Close it to make its records final, then set the dates of the next one.",
  "/admin/handover": "The checklist for passing the committee to the next team, so nothing is lost between terms.",
  "/orientation": "Start here if you are new: how the work fits together and what is expected of you.",
  "/your-role": "Everything that is yours to do, and how often. It says what SCOS reminds you about and what is left to you.",
  "/academy": "What everyone else on the committee does, with a short quiz to finish.",
  "/officer": "All committees on one desk: what needs a decision, how each committee is doing and why.",
  "/officer/committees": "Compare committees on members, hours, meetings and Awareness Month. Open one to see its member engagement, who to talk to, and its semester.",
  "/officer/trends": "How the programme moves over time: service hours, meetings and attendance, month by month.",
  "/officer/report": "The whole semester in one document: every committee's hours, attendance, standing and Awareness Month. Check it here, then download it or file a copy.",
  "/officer/certificates": "Every certificate issued across the programme. Find one by name or code, open its check page, or withdraw it with a reason.",
  "/officer/audit": "Who changed what, and when, in every committee. Find a person, a committee or a period, then export what you see to Excel.",
};

export function buildGuide(apps: ShellApp[], roleLabel: string): GuideTour[] {
  if (!apps.length) return [];
  const names = apps.map((a) => a.label);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]!;
  const home = "/dashboard";

  const basics: GuideTour = {
    slug: "start-here",
    title: "Start here",
    description: "Where things are and how to find your way back.",
    steps: [
      { target: "", placement: "center", route: home, title: "Welcome to SCOS", body: `You are signed in as ${roleLabel}. You have ${names.length} ${names.length === 1 ? "app" : "apps"}: ${list}. This tour takes about a minute.` },
      { target: "page-header", placement: "bottom", route: home, title: "Home", body: PAGE_GUIDE[home]! },
      { target: "needs-you", placement: "left", route: home, title: "Needs you", body: "The things waiting on you, most urgent first. Open a row to deal with it, and it leaves the list." },
      { target: "apps", placement: "right", route: null, title: "Your apps", body: "Each icon is one part of the work. A red dot means something in there is waiting for you." },
      { target: "search", placement: "right", route: null, title: "Jump anywhere", body: "Search for any page by name. On a phone, tap the magnifying glass. On a computer, press ⌘K, or Ctrl+K on Windows." },
      { target: "bell", placement: "right", route: null, title: "Notifications", body: "New messages show here as they happen. You choose what reaches you by email on your profile." },
      { target: "guide", placement: "right", route: null, title: "The guide stays here", body: "There is a short tour for every app. Open this at any time, or ask it to explain the page you are on." },
    ],
  };

  return [
    basics,
    ...apps.map((app): GuideTour => ({
      slug: `app-${app.key}`,
      title: app.label,
      description: app.description,
      steps: app.destinations.flatMap((d): GuideStep[] => {
        const body = PAGE_GUIDE[d.href];
        return body ? [{ target: d.href, placement: "right", route: d.href, title: d.label, body }] : [];
      }),
    })),
  ].filter((t) => t.steps.length > 0);
}

/** One note about the page the reader is on, for "Explain this page". */
export function explainPage(tours: GuideTour[], href: string | null): GuideTour | null {
  if (!href) return null;
  for (const t of tours) {
    if (t.slug === "start-here") continue;
    const step = t.steps.find((s) => s.route === href);
    if (step) return { slug: "page", title: t.title, description: t.description, steps: [{ ...step, target: "page-header", placement: "bottom", route: null }] };
  }
  return null;
}
