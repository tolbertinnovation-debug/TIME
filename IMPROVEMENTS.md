# Keeping TIME's software improving

## What runs by itself
| When | What | Where to look |
|---|---|---|
| Every 30 minutes | Website, app download, TIME Learning and its database are checked | An issue opens if something fails, and closes when it recovers |
| Mondays | Dates going stale, broken links, heavy images, slow pages, safety headers, package warnings | The issue "Weekly improvement report" |
| Mondays | Small package updates (Dependabot) | Pull requests, tested before anyone merges them |
| Always | Pages that fail in TIME Learning are written down, and administrators notified | Administration → System health |
| Every change | All tests for the website, platform and Android app | The pull request |

The checks are in `scripts/automation/`. GitHub may run scheduled jobs late, and pauses them in a
public repository after 60 days with no activity.

Vercel builds only `main`: a copy for every branch used up the daily deployment limit (23 December 2026).

## Backlog

### Needs a decision or an account from TIME
1. **After March 8, 2027:** set the registration dates for the October 14 intake.
2. **Database backups.** Confirm the Neon restore window, and test one restore. Backups must not be stored in this public repository.
3. **Password reset and email or SMS notices.** Needs a provider.
4. **Separate file storage** for chat photos and voice notes, before the database fills (System health shows its size).
5. **Make the GitHub repository private**, or accept that all the code is public. Also protect `main` so only tested changes merge.
6. **Turn off GitHub Pages**, which publishes a second copy of the website.
7. Lab training fee, payment details for donors, official social links, approval of the terms and privacy drafts.
8. **The retired old portal** (`backend/`): its packages have serious warnings, and its server and accounts are still online. Decide to delete or move the data, then remove it.

### Next to build
1. Push notifications for new messages in the Android app (needs a free Firebase project from TIME).
2. Lesson and assignment file uploads (after storage is chosen).
3. Move the Android app to the next build target, then update `androidx.core`.
