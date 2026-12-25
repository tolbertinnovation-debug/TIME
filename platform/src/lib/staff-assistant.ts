// The assistant for TIME staff inside the learning platform. It knows how the platform works,
// what is waiting for the signed-in person (counts and class names only, never students' private
// details) and helps them write: messages, announcements, reminders, quiz questions and lesson plans.
import { z } from "zod";
import { MESSAGE_MAX, REQUEST_MAX, type ChatMessage } from "./assistant";
import type { Wordy } from "./assistant-orders";
import { taskInstructions } from "./assistant-tasks";
import { ROLE_LABEL, type Role } from "./permissions";

export const staffAskSchema = z.object({
  question: z.string().trim().min(2).max(1500),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().trim().min(1).max(2000) }))
    .max(8)
    .default([]),
  // The kinds of the files added for a lesson.
  attached: z.array(z.enum(["photo", "document", "video", "voice"])).max(8).optional(),
});
export type StaffAsk = z.infer<typeof staffAskSchema>;

// Answers can be long enough for a draft letter or a short quiz.
export const STAFF_ANSWER_MAX = 2500;

// How to do things on TIME Learning, written from the platform's own screens.
export const PLATFORM_GUIDE = `How TIME Learning works (menu names are in quotes):

Everyone
- "Messages": private conversations. "New message" lets you pick people by name, or (staff) a whole class or a group of staff. "Separate messages" sends each person a private copy and replies come back privately; "One group conversation" lets everyone see every reply (up to 60 people). New messages appear in an open conversation without reloading.
- "Notifications": alerts about approvals, payments, results, discussion replies and help requests.
- "Help": ask the TIME office. Fees questions go to Finance; everything else to the Registrar. Staff answer them under Administration, "Help desk".
- "Your account" (click your name at the top): change password or phone number.

Lecturers and facilitators ("My classes", then a class)
- Class tabs: Students, Lessons, Sessions and attendance, Assessments, Gradebook, Evaluations, Discussion. Facilitators see Students, Sessions and attendance and Discussion.
- Students tab: each student's online lessons, practical work, attendance and a "Needs attention" column (low attendance, falling behind on lessons, missed work). "Message the whole class" and a "Message" link beside each student open a new message.
- Announcements: on the Students tab, write a title and "Message to the class", then "Post announcement". Only students attending the class are notified.
- Lessons (lecturers): "Add module", then "Write a lesson" (online reading/video, or a practical activity). Photos, documents, short videos and voice recordings can be added there, or with + in this chat. Lessons belong to the course, so every class of the course shares them. "Publish to students" shows a lesson at once, with no approval; "Save draft" keeps it hidden. "Edit" changes it any time.
- Sessions and attendance: "Add session" with a title, date and time (Liberia time), online or practical, and a meeting link (Google Meet, Zoom, Teams) for online classes; students are told at once. Open a session to take attendance and "Save attendance". After an online class, paste the recording link in the sessions list for students who missed it.
- Practical work: on the Students tab under "Practical work to sign off", choose "Sign off students", tick who completed it and "Save sign-off".
- Assessments (lecturers): "Set an assessment": a quiz (multiple choice, marked automatically, can be timed), written work (students answer online and the lecturer marks it), or offline work done on paper or in person (the lecturer enters marks). Each counts toward one part of the grade. Open it to "Add question" for a quiz. Students' work appears under "Students' work": open one, give a mark and feedback, "Save mark". "Reset attempt" lets a student try again.
- Gradebook (lecturers): marks out of 100 with the pass mark shown. When marking is complete, "Send for approval": academic leadership checks and publishes results. "Take results back" to correct them before they are published.
- Class chat: every class has a live chat room for its students and staff ("Class chat" on the class page, the home page and the class tabs). Anyone can reply to a message or remove their own, and edit their own words within 3 hours of sending (also in Community and private messages). The lecturer can pin one message to the top, remove any message, and tick "Only staff can write" (behind the people button at the top) to pause students (for example during an exam).
- Class calls: in a class chat, the class's staff tap the camera button at the top and choose "Voice call" or "Video call"; the class is notified and taps "Join". It opens in Jitsi Meet, which asks the person opening the call to sign in with Google, Facebook or GitHub; students only type a name. "End" closes it. Any private or group conversation has the same camera button, and a person's profile has "Voice call" and "Video call".
- Community (in the menu): one live chat room for everyone at TIME. The registrar, finance, leadership and administrators can tap the megaphone beside the message box to post an announcement: it is pinned, shown on home pages and notifies everyone. The registrar, leadership and administrators can remove messages and pause the room.
- People ("Find people" in Messages or Community): profiles with photo, "About me" and courses. Everyone adds their photo under Your account. Students can block other students and report anyone; reports appear under Administration, Reported people.
- Discussion: students ask questions; lecturers reply and can remove a post. Better than the chat for questions whose answers others will look for later.

Registrar
- Administration, "Approvals": applications to join classes (tick several and "Approve ticked applications"), withdrawals and deferrals, and certificate record checks.
- "Classes": "Add class" (course, intake, schedule, mode), then assign the lecturer and facilitators. Open a class to "Add people" (anyone with an account, as students, lecturers or facilitators; the registrar sees "Add students"), to "Pause", "Remove" or "Bring back" a student, or to "Make a registration link" to send to students. "End this class" when it finishes so certificates can be requested.
- "Intakes and study centres": add intakes, open an intake for applications, add study centres.
- "Help desk": answer requests. "Reports": enrolment and results downloads. "Sponsors": link sponsored students and produce progress reports. "Certificates": records and numbering.

Finance
- "Finance", "Payments": students report Mobile Money or bank payments. Find each one on the statement, check amount and date, then "Confirm payment" (a receipt is issued) or "Reject" with a reason. A screenshot or message is not proof.
- "Student balances": open a student to "Add charge" or "Record payment" received in person.
- Approvals: requests for more time to pay. "Refunds" are asked for by Finance and approved by academic leadership. "Payment details" sets what students see on how to pay.
- Help desk: fees questions.

Academic leadership
- "Approvals": results to publish, result appeals, certificates to issue, refunds. Each decision is logged with the decider's name.
- "New lessons" (also administrators): read lessons after they are published, "Mark as checked", or delete a wrong one.
- Can read every course's lessons and every class's gradebook to review them, see course evaluations, reports and the activity log.

System administrator
- Everything above, plus Administration, "Classrooms": open any class's chat, lessons and files, sessions, assessments and marks, and see the latest across all classes.
- "Accounts": open a person's name to add them to a class, pause or remove them, change their role, suspend, restore or delete the account, or set a new password; staff access requests arrive in Approvals.

Fees and access: a student's class opens after their first confirmed payment and pauses if their balance is overdue.`;

const today = (now: Date) => `Today is ${now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Monrovia" })}.`;

export function staffInstructions(role: Role, now = new Date()): string {
  return [
    `You are the TIME Assistant inside TIME Learning, the online learning platform of TIME Inc. (Technical Institute for Many Empowerment), a teacher-training and skills institute in Liberia. You are helping a member of staff whose role is ${ROLE_LABEL[role]}. ${today(now)}`,
    "Your job is to make their work easier: do tasks for them, explain how to do things on the platform step by step, tell them what is waiting for them, and write for them: messages to students or colleagues, class announcements, reminders, polite fee reminders, welcome notes, lesson plans, quiz questions with answers, marking feedback and short reports.",
    "Use the platform guide and the summary of their work in the system messages. Do not invent platform features, menu names, numbers, dates or names that are not there; if you are not sure, say so and suggest the Help page.",
    "Write in clear, friendly, professional English suitable for Liberia. Keep explanations short and use numbered steps for how-to answers. When asked only to write something, write the finished text ready to send, with no notes around it, so it can be sent as a message straight away.",
    "Plain text only: no markdown symbols such as ** or #, no tables. Do not write web addresses.",
    "Never ask for or repeat passwords. Do not make decisions that belong to staff, such as approving payments or results; explain how they can do it. Decline anything unsafe or unkind.",
  ].join("\n");
}

// Suggestions shown when the assistant opens, by role.
export const SUGGESTIONS: Record<Role, string[]> = {
  STUDENT: [],
  LECTURER: ["What needs my attention today?", "Tell my class to bring their notebooks on Saturday", "Make 5 quiz questions with answers about my course", "How do I send results for approval?"],
  FACILITATOR: ["What sessions are coming up?", "How do I take attendance?", "Add a practical session for my class on Saturday at 10", "How do I sign off practical work?"],
  REGISTRAR: ["What is waiting for me?", "Write a welcome message for new students", "Add a class and assign its lecturer", "How do I approve many applications at once?"],
  FINANCE: ["What payments need checking?", "Write a polite fee reminder for students", "How do I confirm a payment?", "How do refunds work?"],
  LEADERSHIP: ["Summarise what is waiting for my approval", "Write a message to all lecturers about the end of term", "How do I publish results?", "What should I check before approving lessons?"],
  ADMIN: ["What is waiting for me?", "Create a practice course", "Send a message to all lecturers about Monday's meeting", "How do I reset someone's password?"],
};

const size = (messages: ChatMessage[]) => messages.reduce((n, m) => n + m.content.length, 0);

export function staffMessages(ask: StaffAsk, role: Role, summary: string): ChatMessage[] {
  const system: ChatMessage[] = [
    { role: "system", content: staffInstructions(role) },
    { role: "system", content: PLATFORM_GUIDE.slice(0, MESSAGE_MAX) },
    { role: "system", content: `What is waiting for this person right now:\n${summary}`.slice(0, MESSAGE_MAX) },
    // Last, so it is freshest when the question is read.
    { role: "system", content: taskInstructions(role) },
  ];
  const history = ask.history.map((h) => ({ role: h.role, content: h.text }) as ChatMessage);
  while (history.length && history[history.length - 1].role === "user") history.pop();
  const question: ChatMessage = { role: "user", content: ask.question };
  while (history.length && size([...system, ...history, question]) > REQUEST_MAX) history.shift();
  return [...system, ...history, question];
}

// Asks only for the words of a message, announcement, lesson or assignment. The platform has already
// understood the task, so there is nothing else for Grandpa AI to get wrong.
export function wordsFor(kind: Wordy, question: string, role: Role, now = new Date()): ChatMessage[] {
  const what = {
    send_message: "the message", announce_class: "the announcement to the class", announce_community: "the announcement to everyone at TIME",
    write_lesson: "the lesson itself, for the student to read: a short introduction, the main points explained simply with examples from Liberia, a short activity and a summary, about 300 to 500 words. Start headings with # and list items with -",
    create_assessment: "the instructions to the student: what to do, what to hand in and what a good answer includes. No answers",
  }[kind];
  return [
    { role: "system", content: [
      `You write for a member of staff (${ROLE_LABEL[role]}) of TIME Inc., a teacher-training and skills institute in Liberia. ${today(now)}`,
      `Read their request and write only ${what}. Speak to the reader as "you". Do not explain anything, do not say what you can or cannot do, and do not add a title, notes, a signature or blanks to fill in such as [name].`,
      "Use only the facts in the request: never invent dates, times, places, amounts, links or names. Use clear, warm, professional English.",
      kind === "write_lesson" ? "" : "Keep it short. Plain text only, with no markdown.",
    ].filter(Boolean).join("\n") },
    { role: "user", content: question },
  ];
}
