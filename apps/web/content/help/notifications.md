Notifications are optional and per device. Nothing is ever requested on first load.

## Turn them on for a device

Settings › Notifications › **Enable on this device**, then allow notifications when the browser asks. On a phone, install the [app](/help/mobile) first; Android shows notifications for installed apps most reliably. Each device appears in the list and can be removed.

## What can notify you

| Notification | When |
|---|---|
| Task reminders | At a task's reminder time (`!remind 9am`, or a due date with a time) |
| Account renewals | 7 days and 1 day before a renewal date |
| Opportunity deadlines | 3 days and 1 day before a deadline |
| Daily briefing | Each morning: today's tasks, overdue, Inbox count, upcoming renewals (optional AI summary) |
| Weekly review | Sunday: a nudge to clear the Inbox and plan the week; opens the Weekly review page |
| Security alerts | New sign-ins and security changes (always on) |

**Quiet hours** (23:00–07:00 by default) hold everything except security alerts until they end.

## How timing works

PersonalHub runs on free hosting with **one scheduled run a day** (08:00 Pakistan time). That run sends:
- the briefing
- renewals and deadlines
- the Sunday review and backup
- any reminders that came due while the app was closed

There's no external scheduler. **Exact-time reminders** pop up while the app is open in any tab or on your phone. If it's closed, they arrive with the next daily run.

## Test it

**Send test** checks that this device can receive them.
