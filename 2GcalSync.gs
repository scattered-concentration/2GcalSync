// =============================================================
//  2GcalSync — Google Apps Script
//  Automatic two-way calendar sync + smart auto-blocking
//  https://script.google.com
// =============================================================
//
//  SETUP (one time):
//  1. Go to https://script.google.com and click "New project"
//  2. Delete any existing code and paste this entire file in
//  3. Edit the CONFIG section below to match your preferences
//  4. Click the floppy-disk icon to Save
//  5. Run "initialSetup" once (dropdown next to Run button)
//     → Google will ask you to authorize — approve it
//  6. Set up automatic trigger:
//     → Click the clock icon (Triggers) in the left sidebar
//     → Add Trigger → function: runSync, event: Time-driven,
//       type: Hour timer, every 1 hour → Save
//  That's it! 2GcalSync will now run every hour automatically.
// =============================================================

// ─── CONFIG — edit these to match your preferences ───────────

var CONFIG = {

  // Email addresses for your two Google accounts.
  // The script runs as your PRIMARY account (whichever you're
  // logged into at script.google.com). Your SECONDARY account
  // must share its calendar with the primary — see SETUP NOTE below.
  PRIMARY_EMAIL:   "javier@javierleiva.com",   // ← change this
  SECONDARY_EMAIL: "javier@campfireco.org",      // ← change this

  // How many days ahead to sync
  DAYS_AHEAD: 14,

  // ── Sync direction ──
  WORK_TO_PERSONAL: true,   // mirror work events onto personal calendar
  PERSONAL_TO_WORK: false,   // mirror personal events onto work calendar

  // ── What to copy ──
  MIRROR_BUSY_ONLY: false,   // true = privacy-safe "Busy" blocks only
                             // false = copy actual event titles
  INCLUDE_DESCRIPTION: false,
  INCLUDE_LOCATION: false,

  // ── Filters ──
  SKIP_ALL_DAY_EVENTS:  true,
  SKIP_DECLINED_EVENTS: true,
  SKIP_TENTATIVE_EVENTS: false,
  SKIP_OOO_EVENTS: true,   

  // Tag added to every mirrored/auto-blocked event so 2GcalSync
  // can find and update them on the next run (don't change this)
  GCALSYNC_TAG: "[2GcalSync]",

  // ── Focus / deep work blocks ──
  FOCUS_BLOCKS_ENABLED: false,
  FOCUS_HOURS_PER_DAY:  2,          // hours to reserve per weekday
  FOCUS_PREFERRED_START: 9,         // hour (24h) — tries this first
  FOCUS_PREFERRED_END:   11,        // will search for free slot in this window
  FOCUS_LABEL: "🧠 Focus Time",
  FOCUS_ON_PRIMARY:   true,         // add to personal calendar
  FOCUS_ON_SECONDARY: true,         // add to work calendar

  // ── Lunch block ──
  LUNCH_BLOCK_ENABLED: false,
  LUNCH_START_HOUR:   12,
  LUNCH_START_MINUTE:  0,
  LUNCH_END_HOUR:     13,
  LUNCH_END_MINUTE:    0,
  LUNCH_LABEL: "🍽️ Lunch",

  // ── Commute / buffer blocks ──
  COMMUTE_AM_ENABLED: false,
  COMMUTE_AM_START:    8,    // e.g. 8:00
  COMMUTE_AM_DURATION: 30,   // minutes
  COMMUTE_AM_LABEL: "🚗 Commute",

  COMMUTE_PM_ENABLED: false,
  COMMUTE_PM_START:   18,    // e.g. 18:00
  COMMUTE_PM_DURATION: 30,
  COMMUTE_PM_LABEL: "🚗 Commute home",

  MEETING_BUFFER_ENABLED: false,   // adds 15 min block after every meeting
  MEETING_BUFFER_MINUTES: 15,
  MEETING_BUFFER_LABEL: "⏸️ Buffer",

  // ── Work day boundaries (for auto-blocking) ──
  WORK_DAY_START: 9,    // hour (24h)
  WORK_DAY_END:   17,   // hour (24h)

  // ── Days to skip auto-blocking (0=Sun, 1=Mon ... 6=Sat) ──
  SKIP_AUTOBLOCK_DAYS: [0, 6],   // weekends by default

};

// =============================================================
//  SETUP NOTE — sharing your secondary calendar:
//
//  Because Apps Script runs as one Google account, it can't
//  directly write to another account's calendar unless that
//  calendar is shared with write access.
//
//  To share your SECONDARY (work) calendar with your PRIMARY:
//  1. Open Google Calendar while logged into your SECONDARY account
//  2. Find your calendar in the left sidebar → three-dot menu → Settings
//  3. Under "Share with specific people" → add your PRIMARY email
//  4. Set permission to "Make changes to events"
//  5. Accept the sharing invite in your PRIMARY account
//
//  After that, your PRIMARY account (running this script) can
//  read and write both calendars.
// =============================================================


// ─── MAIN ENTRY POINT ────────────────────────────────────────

function runSync() {
  var log = [];
  log.push("2GcalSync started: " + new Date().toLocaleString());

  try {
    var primaryCal   = CalendarApp.getCalendarById(CONFIG.PRIMARY_EMAIL);
    var secondaryCal = CalendarApp.getCalendarById(CONFIG.SECONDARY_EMAIL);

    if (!primaryCal) {
      log.push("ERROR: Could not find primary calendar: " + CONFIG.PRIMARY_EMAIL);
      log.push("Make sure PRIMARY_EMAIL matches exactly and this script is running under that account.");
      sendLogEmail(log);
      return;
    }
    if (!secondaryCal) {
      log.push("ERROR: Could not find secondary calendar: " + CONFIG.SECONDARY_EMAIL);
      log.push("See SETUP NOTE in the script — the secondary calendar must be shared with your primary account.");
      sendLogEmail(log);
      return;
    }

    var now   = new Date();
    var end   = new Date(now.getTime() + CONFIG.DAYS_AHEAD * 24 * 3600 * 1000);

    // Step 1 — remove stale 2GcalSync-managed events
    var removed = cleanOldMirrors(primaryCal, secondaryCal, now, end);
    log.push("Removed " + removed + " stale 2GcalSync event(s)");

    // Step 2 — fetch real events from both calendars
    var primaryEvents   = getFilteredEvents(primaryCal, now, end);
    var secondaryEvents = getFilteredEvents(secondaryCal, now, end);
    log.push("Found " + primaryEvents.length + " primary + " + secondaryEvents.length + " secondary events");

    // Step 3 — mirror busy blocks
    var mirrored = 0;
    if (CONFIG.WORK_TO_PERSONAL) {
      mirrored += mirrorEvents(secondaryEvents, primaryCal, "work→personal");
    }
    if (CONFIG.PERSONAL_TO_WORK) {
      mirrored += mirrorEvents(primaryEvents, secondaryCal, "personal→work");
    }
    log.push("Mirrored " + mirrored + " event(s)");

    // Step 4 — auto-blocking
    var allEvents = primaryEvents.concat(secondaryEvents);
    var blocked = 0;
    var days = getWorkdays(now, CONFIG.DAYS_AHEAD);

    days.forEach(function(day) {
      if (CONFIG.FOCUS_BLOCKS_ENABLED) {
        blocked += createFocusBlock(day, allEvents, primaryCal, secondaryCal);
      }
      if (CONFIG.LUNCH_BLOCK_ENABLED) {
        blocked += createLunchBlock(day, primaryCal);
        if (secondaryCal) blocked += createLunchBlock(day, secondaryCal);
      }
      if (CONFIG.COMMUTE_AM_ENABLED) {
        blocked += createCommuteBlock(day, primaryCal, "am");
      }
      if (CONFIG.COMMUTE_PM_ENABLED) {
        blocked += createCommuteBlock(day, primaryCal, "pm");
      }
      if (CONFIG.MEETING_BUFFER_ENABLED) {
        blocked += createMeetingBuffers(day, primaryEvents, primaryCal);
      }
    });
    log.push("Created " + blocked + " auto-block(s)");

    log.push("2GcalSync finished successfully ✓");
  } catch(e) {
    log.push("UNEXPECTED ERROR: " + e.message);
    log.push(e.stack);
  }

  // Uncomment the line below to get an email summary after each run:
  // sendLogEmail(log);

  Logger.log(log.join("\n"));
}


// ─── CLEAN UP OLD MIRRORS ────────────────────────────────────

function cleanOldMirrors(primaryCal, secondaryCal, start, end) {
  var count = 0;
  [primaryCal, secondaryCal].forEach(function(cal) {
    if (!cal) return;
    var events = cal.getEvents(start, end);
    events.forEach(function(ev) {
      if (ev.getDescription && ev.getDescription().indexOf(CONFIG.GCALSYNC_TAG) >= 0) {
        ev.deleteEvent();
        count++;
      }
    });
  });
  return count;
}


// ─── FETCH & FILTER EVENTS ───────────────────────────────────

function getFilteredEvents(cal, start, end) {
  if (!cal) return [];
  var events = cal.getEvents(start, end);
  return events.filter(function(ev) {
    // Skip all-day events
    if (CONFIG.SKIP_ALL_DAY_EVENTS && ev.isAllDayEvent()) return false;
    // Skip declined
    if (CONFIG.SKIP_DECLINED_EVENTS && ev.getMyStatus() === CalendarApp.GuestStatus.NO) return false;
    // Skip tentative
    if (CONFIG.SKIP_TENTATIVE_EVENTS && ev.getMyStatus() === CalendarApp.GuestStatus.MAYBE) return false;
    // Skip out-of-office events
    if (CONFIG.SKIP_OOO_EVENTS && ev.getTitle && /out.of.office/i.test(ev.getTitle())) return false;
    // Skip events we created (avoid infinite mirroring)
    if (ev.getDescription && ev.getDescription().indexOf(CONFIG.GCALSYNC_TAG) >= 0) return false;
    return true;
  });
}


// ─── MIRROR EVENTS ───────────────────────────────────────────

function mirrorEvents(events, targetCal, direction) {
  if (!targetCal) return 0;
  var count = 0;
  events.forEach(function(ev) {
    var title = CONFIG.MIRROR_BUSY_ONLY ? "📅 Busy" : (ev.getTitle() || "Busy");
    var desc  = CONFIG.GCALSYNC_TAG + "\nAuto-mirrored (" + direction + ") by 2GcalSync";
    if (CONFIG.INCLUDE_DESCRIPTION && ev.getDescription()) {
      desc += "\n\n" + ev.getDescription();
    }

    var newEv = targetCal.createEvent(title, ev.getStartTime(), ev.getEndTime(), {
      description: desc,
      location: CONFIG.INCLUDE_LOCATION ? ev.getLocation() : ""
    });
    // Mark as busy, no color disruption
    newEv.setTransparency(CalendarApp.EventTransparency.OPAQUE);
    count++;
  });
  return count;
}


// ─── FOCUS BLOCKS ────────────────────────────────────────────

function createFocusBlock(day, allEvents, primaryCal, secondaryCal) {
  if (isSkippedDay(day)) return 0;
  var count = 0;

  // Find a free slot within the preferred window
  var start = setTime(day, CONFIG.FOCUS_PREFERRED_START, 0);
  var end   = new Date(start.getTime() + CONFIG.FOCUS_HOURS_PER_DAY * 3600 * 1000);

  // Check window doesn't exceed preferred end
  var windowEnd = setTime(day, CONFIG.FOCUS_PREFERRED_END, 0);
  if (end > windowEnd) end = windowEnd;
  if (end <= start) return 0;

  // Check for clashes
  if (hasClash(start, end, allEvents)) {
    // Try sliding 30 min at a time within work hours
    var slotFound = false;
    for (var h = CONFIG.WORK_DAY_START; h <= CONFIG.WORK_DAY_END - CONFIG.FOCUS_HOURS_PER_DAY; h += 0.5) {
      var trialStart = setTime(day, Math.floor(h), (h % 1) * 60);
      var trialEnd   = new Date(trialStart.getTime() + CONFIG.FOCUS_HOURS_PER_DAY * 3600 * 1000);
      if (!hasClash(trialStart, trialEnd, allEvents)) {
        start = trialStart; end = trialEnd; slotFound = true; break;
      }
    }
    if (!slotFound) return 0;
  }

  var desc = CONFIG.GCALSYNC_TAG + "\nAuto-scheduled focus time by 2GcalSync";
  if (CONFIG.FOCUS_ON_PRIMARY && primaryCal) {
    var ev = primaryCal.createEvent(CONFIG.FOCUS_LABEL, start, end, { description: desc });
    ev.setTransparency(CalendarApp.EventTransparency.OPAQUE);
    count++;
  }
  if (CONFIG.FOCUS_ON_SECONDARY && secondaryCal) {
    var ev2 = secondaryCal.createEvent(CONFIG.FOCUS_LABEL, start, end, { description: desc });
    ev2.setTransparency(CalendarApp.EventTransparency.OPAQUE);
    count++;
  }
  return count;
}


// ─── LUNCH BLOCKS ────────────────────────────────────────────

function createLunchBlock(day, cal) {
  if (!cal || isSkippedDay(day)) return 0;
  var start = setTime(day, CONFIG.LUNCH_START_HOUR, CONFIG.LUNCH_START_MINUTE);
  var end   = setTime(day, CONFIG.LUNCH_END_HOUR,   CONFIG.LUNCH_END_MINUTE);
  var desc  = CONFIG.GCALSYNC_TAG + "\nAuto-scheduled lunch block by 2GcalSync";
  var ev = cal.createEvent(CONFIG.LUNCH_LABEL, start, end, { description: desc });
  ev.setTransparency(CalendarApp.EventTransparency.OPAQUE);
  return 1;
}


// ─── COMMUTE BLOCKS ──────────────────────────────────────────

function createCommuteBlock(day, cal, ampm) {
  if (!cal || isSkippedDay(day)) return 0;
  var startHour = ampm === "am" ? CONFIG.COMMUTE_AM_START    : CONFIG.COMMUTE_PM_START;
  var duration  = ampm === "am" ? CONFIG.COMMUTE_AM_DURATION : CONFIG.COMMUTE_PM_DURATION;
  var label     = ampm === "am" ? CONFIG.COMMUTE_AM_LABEL    : CONFIG.COMMUTE_PM_LABEL;
  var start = setTime(day, startHour, 0);
  var end   = new Date(start.getTime() + duration * 60 * 1000);
  var desc  = CONFIG.GCALSYNC_TAG + "\nAuto-scheduled commute block by 2GcalSync";
  var ev = cal.createEvent(label, start, end, { description: desc });
  ev.setTransparency(CalendarApp.EventTransparency.OPAQUE);
  return 1;
}


// ─── MEETING BUFFER BLOCKS ───────────────────────────────────

function createMeetingBuffers(day, events, cal) {
  if (!cal || isSkippedDay(day)) return 0;
  var count = 0;
  var dayStart = setTime(day, 0, 0);
  var dayEnd   = setTime(day, 23, 59);

  events.forEach(function(ev) {
    if (ev.isAllDayEvent()) return;
    var evEnd = ev.getEndTime();
    if (evEnd < dayStart || evEnd > dayEnd) return;
    var bufEnd = new Date(evEnd.getTime() + CONFIG.MEETING_BUFFER_MINUTES * 60 * 1000);
    // Don't create a buffer that goes past work day end
    var workEnd = setTime(day, CONFIG.WORK_DAY_END, 0);
    if (bufEnd > workEnd) return;
    var desc = CONFIG.GCALSYNC_TAG + "\nPost-meeting buffer by 2GcalSync";
    var bufEv = cal.createEvent(CONFIG.MEETING_BUFFER_LABEL, evEnd, bufEnd, { description: desc });
    bufEv.setTransparency(CalendarApp.EventTransparency.OPAQUE);
    count++;
  });
  return count;
}


// ─── HELPERS ─────────────────────────────────────────────────

function getWorkdays(from, daysAhead) {
  var days = [];
  for (var i = 0; i < daysAhead; i++) {
    var d = new Date(from);
    d.setDate(d.getDate() + i);
    d.setHours(0, 0, 0, 0);
    if (!isSkippedDay(d)) days.push(d);
  }
  return days;
}

function isSkippedDay(date) {
  return CONFIG.SKIP_AUTOBLOCK_DAYS.indexOf(date.getDay()) >= 0;
}

function setTime(date, hour, minute) {
  var d = new Date(date);
  d.setHours(hour, minute || 0, 0, 0);
  return d;
}

function hasClash(start, end, events) {
  return events.some(function(ev) {
    if (ev.isAllDayEvent && ev.isAllDayEvent()) return false;
    var es = ev.getStartTime ? ev.getStartTime() : new Date(ev.start);
    var ee = ev.getEndTime   ? ev.getEndTime()   : new Date(ev.end);
    return es < end && ee > start;
  });
}

function sendLogEmail(log) {
  MailApp.sendEmail({
    to: CONFIG.PRIMARY_EMAIL,
    subject: "2GcalSync report — " + new Date().toLocaleDateString(),
    body: log.join("\n")
  });
}


// ─── INITIAL SETUP (run once manually) ───────────────────────

function initialSetup() {
  Logger.log("Running initial setup check...");
  var primaryCal = CalendarApp.getCalendarById(CONFIG.PRIMARY_EMAIL);
  var secondaryCal = CalendarApp.getCalendarById(CONFIG.SECONDARY_EMAIL);
  if (!primaryCal) {
    Logger.log("❌ Primary calendar not found: " + CONFIG.PRIMARY_EMAIL);
    Logger.log("   Make sure you're logged in with the right Google account.");
  } else {
    Logger.log("✓ Primary calendar found: " + primaryCal.getName());
  }
  if (!secondaryCal) {
    Logger.log("❌ Secondary calendar not found: " + CONFIG.SECONDARY_EMAIL);
    Logger.log("   Share the secondary calendar with your primary account (see SETUP NOTE in script).");
  } else {
    Logger.log("✓ Secondary calendar found: " + secondaryCal.getName());
  }
  if (primaryCal && secondaryCal) {
    Logger.log("✓ All good! You can now set up the hourly trigger.");
    Logger.log("  → Triggers sidebar → Add Trigger → runSync → Hour timer");
  }
}
