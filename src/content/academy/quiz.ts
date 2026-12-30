export type QuizQuestion = {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explain: string;
};

export const academyQuiz: QuizQuestion[] = [
  {
    id: "q-iou",
    prompt: "Who has the final say on your service hours?",
    options: ["SCOS", "Your chair", "IOU", "The SC Officer"],
    correctIndex: 2,
    explain: "The SC Officer signs as your supervisor, and your committee keeps the record. IOU decides.",
  },
  {
    id: "q-upload",
    prompt: "Your supervisor form is signed. Who uploads it to IOU?",
    options: ["You do, from your own IOU account", "Your chair", "The SC Officer", "SCOS sends it for you"],
    correctIndex: 0,
    explain: "Only you can, because it goes in from your own IOU account. Then record IOU's answer in SCOS.",
  },
  {
    id: "q-own",
    prompt: "The chair has logged some hours. Who marks them as sent to IOU?",
    options: ["The chair", "The secretary", "The treasurer", "Nobody needs to"],
    correctIndex: 1,
    explain: "Nobody marks their own hours. The secretary marks the chair's, and the chair marks the secretary's.",
  },
  {
    id: "q-register",
    prompt: "How do people get their hours for an event?",
    options: ["Everyone writes their own log", "The treasurer adds them", "The chair or secretary ticks who came", "By replying yes to the invitation"],
    correctIndex: 2,
    explain: "Hours are added from the list of who came. Saying yes beforehand isn't enough.",
  },
  {
    id: "q-minutes",
    prompt: "The chair wrote the minutes. Who can sign them off?",
    options: ["The chair", "The vice chair or an SC Officer", "The person who came first", "Any member"],
    correctIndex: 1,
    explain: "Someone other than the writer signs them off. For the chair's own minutes, that is the vice chair or an SC Officer.",
  },
  {
    id: "q-held",
    prompt: "A monthly meeting didn't happen. What should the chair or secretary do?",
    options: ["Delete it", "Leave it", "Say so, and give the reason", "Write minutes anyway"],
    correctIndex: 2,
    explain: "SCOS keeps asking until someone answers. The SC Officers can read the reason.",
  },
  {
    id: "q-money",
    prompt: "The treasurer has prepared a budget for IOU. Who sends it?",
    options: ["The treasurer", "The chair or secretary", "Any member", "It sends itself"],
    correctIndex: 1,
    explain: "The treasurer prices it. The chair or secretary looks it over and sends it.",
  },
  {
    id: "q-receipt",
    prompt: "What does every expense need?",
    options: ["A receipt", "A vote", "An SC Officer's signature", "A photo of the event"],
    correctIndex: 0,
    explain: "A clear photo of the receipt is enough, added on the day.",
  },
  {
    id: "q-speaker",
    prompt: "You have found a speaker for an event. What comes first?",
    options: ["Invite them", "Print the flyer", "Ask the SC Officers to approve them", "Publish the event"],
    correctIndex: 2,
    explain: "Wait for the officers' answer before you invite anyone.",
  },
  {
    id: "q-outreach",
    prompt: "You met a student who wants to hear from you. What makes sure it happens?",
    options: ["A name and a date to follow up", "A photo with them", "Remembering it", "Posting it in the group"],
    correctIndex: 0,
    explain: "SCOS reminds the person you chose, on the day you chose.",
  },
];

export const QUIZ_PASS_PERCENT = 70;
