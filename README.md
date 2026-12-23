# OneDay v2 — Personal Meditation Companion

A calm, single-user rebuild of **OneDay** designed for early-morning (3–4 AM SAST) practice on a **Samsung Android Tablet**, synced live to a **Samsung Android Phone** and desktop browser.

## What's Inside
- **Auto 3 AM Candlelight Ink / Warm Liturgical Paper theme** (`Africa/Johannesburg`, dark 19:00–05:59 SAST, light 06:00–18:59 SAST, manual override in header).
- **Zero-regression 5-stage practice flow** (default Stage 3: **15 min Focused Attention + 15 min Open Awareness**, editable at Sitting Setup):
  1. Scripture (live Universalis Southern Africa) & Reflection (3 classic questions + auto-save)
  2. Serenity Prayer → Personal Prayer (+ optional petitions) → Jesus Prayer (1m countdown auto-advance)
  3. Fullscreen `#070706` timer (432 Hz singing bowl, Wake Lock, Pause / `-2m` / `+2m` / Next / End, triple closing bells)
  4. Daily Intention (cloud-synced CRUD + reorder)
  5. Practice Summary (`Peaceful` / `Fine` / `Struggle` + note)
- **Standalone tools anytime outside practice:** `/scripture`, `/reflection`, `/intentions`, `/review`.
- **Weekend split:** Saturday-only **Beautiful Christian Reading** (12-week treasury keeping St. Augustine's *Confessions*); Sunday-only **Bishop Barron • Word on Fire** homily card.
- **Fast Gemini AI Exegesis + "Not landing today?"** 3 quiet entry angles for dry mornings.
- **Natural Gemini Read Back voice** cached once per day in Supabase Storage (instant replay across all devices, speed control, Play/Pause/Resume).
- **Unified unbroken streak:** Merges Hallow carry-over (`1,624` days / `~60,000` est. minutes through `2026-10-08`) seamlessly with OneDay sessions (`2026-10-09+`), plus missed-day backfill and CSV export.
- **Scheduled nudges & Phase 2 Samsung Android Companion (`android-companion/`):** Home-screen Daily Anchor widget + exact native `AlarmManager` notifications built in the cloud by `.github/workflows/build-android-companion.yml`.

## Local Setup & Verification
```powershell
npm install
npm run test
npm run typecheck
npm run build
```

## Migration from DayOne Database
Place exported tab JSONs in `migration-data/` (gitignored) and run:
```powershell
npm run migrate:sheet -- --dry-run
npm run migrate:sheet
```
