# 2GcalSync

**Automatic two-way sync between your personal and work Google Calendars — runs free on Google's own servers, no app to keep open.**

2GcalSync mirrors busy blocks between your calendars, auto-schedules focus time, and protects your lunch hour. It runs hourly via Google Apps Script, entirely within your Google account. Nothing is sent to any third party.

---

## What it does

- **Privacy-safe busy mirroring** — copies a "Busy" placeholder between calendars so others can't book you during personal or work commitments (no titles or details shared unless you choose)
- **Two-way sync** — work events block time on your personal calendar, and vice versa
- **Focus time blocks** — automatically finds open slots and reserves deep work time each weekday
- **Lunch & commute blocks** — protects midday and commute windows from being booked
- **Smart filtering** — skips all-day events, holidays, and declined invites
- **Fully automatic** — runs every hour on Google's servers, no browser tab needed

---

## Requirements

- Two Google accounts (personal Gmail + work Google account)
- About 20 minutes for initial setup
- No coding experience needed

---

## Setup

Full step-by-step instructions are in [`2GcalSync_Setup_Guide.docx`](./2GcalSync_Setup_Guide.docx).

The short version:

1. **Share your work calendar** with your personal Gmail (Google Calendar → Settings → Share with specific people → give "Make changes to events" access)
2. **Open [script.google.com](https://script.google.com)** — sign in with your personal Gmail
3. **Create a new project**, paste in [`2GcalSync.gs`](./2GcalSync.gs), and save
4. **Edit the CONFIG block** at the top — set your two email addresses
5. **Run `initialSetup`** and approve the permissions Google asks for
6. **Check the log** confirms both calendars are found
7. **Add a trigger**: Triggers sidebar → Add Trigger → `runSync` → Time-driven → Hour timer → Save

That's it. 2GcalSync runs automatically from here on.

---

## Configuration

All settings live in the `CONFIG` block at the top of `2GcalSync.gs`. Edit them directly in the Apps Script editor.

| Setting | Default | Description |
|---|---|---|
| `PRIMARY_EMAIL` | *(required)* | Your personal Gmail address |
| `SECONDARY_EMAIL` | *(required)* | Your work Google account email |
| `DAYS_AHEAD` | `14` | How many days ahead to sync |
| `WORK_TO_PERSONAL` | `true` | Mirror work events onto personal calendar |
| `PERSONAL_TO_WORK` | `true` | Mirror personal events onto work calendar |
| `MIRROR_BUSY_ONLY` | `true` | `true` = privacy-safe "Busy" blocks. `false` = copy event titles |
| `SKIP_ALL_DAY_EVENTS` | `true` | Ignore holidays, out-of-office, etc. |
| `SKIP_DECLINED_EVENTS` | `false` | See note below — must stay `false` for shared calendars |
| `FOCUS_BLOCKS_ENABLED` | `true` | Auto-schedule focus/deep work time |
| `FOCUS_HOURS_PER_DAY` | `2` | Hours of focus time to reserve per weekday |
| `FOCUS_PREFERRED_START` | `9` | Preferred focus block start hour (24h) |
| `FOCUS_PREFERRED_END` | `11` | Preferred focus block end hour |
| `FOCUS_LABEL` | `"🧠 Focus Time"` | Label shown on calendar |
| `LUNCH_BLOCK_ENABLED` | `true` | Reserve a lunch slot each weekday |
| `LUNCH_START_HOUR` | `12` | Lunch start (24h) |
| `LUNCH_END_HOUR` | `13` | Lunch end (24h) |
| `COMMUTE_AM_ENABLED` | `false` | Block time before work for morning commute |
| `COMMUTE_PM_ENABLED` | `false` | Block time after work for evening commute |
| `MEETING_BUFFER_ENABLED` | `false` | Add a short break after every meeting |
| `MEETING_BUFFER_MINUTES` | `15` | Length of post-meeting buffer |
| `WORK_DAY_START` | `9` | Start of work day (24h) |
| `WORK_DAY_END` | `17` | End of work day (24h) |
| `SKIP_AUTOBLOCK_DAYS` | `[0, 6]` | Days to skip auto-blocking (0=Sun … 6=Sat) |

---

## Known gotchas

**`SKIP_DECLINED_EVENTS` must be `false`**

Because your work calendar is *shared* with your personal account rather than directly logged in, Apps Script sees your personal account as a non-attendee on work events — which registers the same as "declined." If you set this to `true`, all work events will be filtered out and nothing will sync.

**`Fetched 0 events` after setup**

Usually means the calendar share hasn't propagated yet, or the email in `SECONDARY_EMAIL` doesn't exactly match. Give it a few minutes, double-check the email, and try removing and re-adding the share.

**Authorization warning from Google**

During setup, Google shows a "this app isn't verified" warning. This is expected — the script is running under *your own* Google account, not a published app. Click **Advanced → Go to 2GcalSync (unsafe)** to proceed. The script only accesses your own calendars.

**Duplicate busy blocks**

2GcalSync tags every event it creates with `[2GcalSync]` in the description and cleans them up before each sync run. If you see duplicates from a previous manual run, delete them manually — they won't recur.

---

## Privacy

2GcalSync runs entirely within your Google account:

- No data is sent to any third-party server
- The script runs on Google's infrastructure under your credentials
- With `MIRROR_BUSY_ONLY: true` (default), only time slots are shared — no titles, descriptions, attendees, or links
- You can review the complete source code in `2GcalSync.gs`
- To revoke access: [myaccount.google.com](https://myaccount.google.com) → Security → Third-party apps with account access → 2GcalSync → Remove Access

---

## How to stop 2GcalSync

Go to [script.google.com](https://script.google.com), open your 2GcalSync project, click the clock icon (Triggers), find the `runSync` trigger, click the three-dot menu → Delete trigger. 2GcalSync stops immediately. Existing calendar events remain but no new ones are created.

---

## License

MIT — do whatever you like with it.
