# Guide for the system administrator

You can see everything and step in anywhere. Use that power sparingly: each office should make its own decisions, and every action you take is in the activity log under your name.

## Accounts

- **Accounts:** search by name or email. Change a person's role with **Save**. New accounts are always students; staff ask for their role with **Ask for staff access**, and their request arrives in **Approvals**.
- **Open a person's name** to do everything with them on one page: add them to any class, pause or remove them, change their role, set a new password, suspend or delete the account. Their profile has the same page behind **Manage this person**.
- **Suspend** an account to stop a person signing in anywhere. Restore it the same way.
- **Delete** an account only when you are sure: it cannot be undone. Results, certificates and fee records are kept under "Deleted account". You give a reason, which stays in the activity log.
- **Students who signed up with a phone number** have no email; the accounts list shows their number instead. Search by the number to find them.
- **New password:** sets a password for someone who has forgotten theirs and signs them out everywhere. Give it to them in person or by phone, never in a group chat, and ask them to change it under **Your account** once they have signed in.
- To change **your own** password, choose your name at the top of the page.
- The platform always keeps at least one administrator. Keep **two** administrator accounts, held by two different people.

## People in classes

Open **Classes** and choose the class.

- **Add people:** search anyone with an account, tick them, and choose **Students**, **Lecturers** or **Study centre facilitators**. A student account added as a lecturer or facilitator is given that role. Staff can study too: add them as students and they find the class under **My studies**.
- **Pause:** the student cannot open this class until you choose **Bring back**. They can still sign in and use their other classes.
- **Remove:** the student leaves the class. If they have paid or done work, the record is kept and you can bring them back.
- The person is told each time, and it is in the activity log.

## What even an administrator cannot do

- Suspend, delete or change the role of **your own** account, or of the last administrator, so TIME is never locked out.
- Approve **your own** refund, payment time, certificate or marks appeal. A second person must do it. You can approve your other requests.
- Read private messages between other people.

## Doing tasks by chatting

Open the **Assistant** and say what you want, for example "Create a new course called Trial Testing and make Mary Doe the lecturer" or "Assign Mary Doe to QuickBooks March 2027 weekday". Check the form and press its button. A **practice course** made this way is not in the public list. Open it to **add its students** or to **make a registration link** for them. Courses for the public still come from TIME's website.

## Oversight

- **Classrooms:** every class in one place. Open its chat, lessons and files, students, sessions, assessments or gradebook, and see the latest that was said, posted and handed in across all classes. Search by course, intake or lecturer. Private messages between people are not shown to anyone else.
- **Activity:** every sign-in, failed sign-in, application, payment, mark, approval and change, newest first. Filter by person, kind and date.
- **System health:** pages that failed (never who was using them), how fast the database answers, and how much storage chat photos and voice notes take. You are notified about a new kind of problem; choose **Mark as fixed** once it is dealt with.
- **New lessons:** lessons go straight to students. Read new ones here afterwards, and hide or delete one that is wrong.
- **Approvals:** every request waiting anywhere. If an office is unable to decide in time, you can decide in its place. Say why in the note.
- **Administration** home shows accounts by role and the latest activity.

## Stepping in on a class

You can open any class as its lecturer would: lessons, sessions, attendance, assessments and the gradebook. Use this to help a lecturer or to cover an absence.

## Community and reported people

- The TIME Community chat is open to every account. Administrators, the registrar and leadership can remove messages, pin one, and pause the room (**Only staff can write**, behind the people button at the top); finance can also post announcements. Removals, pauses and announcements are recorded in the activity log.
- **Reported people** shows what students and staff reported. Suspend an account under **Accounts** if someone keeps causing harm.
- Profile photos are stored in the database (a small JPEG, at most 200 KB each) and served only to signed-in people.

## Routine checks

| When | Check |
|---|---|
| Daily | **Approvals** has nothing waiting more than two working days. **Help desk** has no unanswered request. |
| Weekly | **Activity**, filtered to failed sign-ins: many failures for one account may mean someone is guessing a password. |
| Each intake | Staff who have left are suspended. Roles still match people's jobs. |
| Monthly | A backup has been restored to a test database and opened (see the going-live checklist). |

## If something goes wrong

- **A person cannot sign in:** check the account is not suspended, then set a new password.
- **A decision was made in error:** it cannot be silently undone. Make the correcting change (for example reopen the class, or revoke the certificate with a reason) so that the log shows both.
- **The platform is down:** open `/api/health` on the platform's address. If it does not answer `{"ok":true}`, contact whoever manages the hosting and the database.
