# Daily

A calm, ADHD-friendly morning briefing that works on every device. One page shows:

- **Next up**: a time-timer disc counting down to your next event, plus a ribbon of your whole day
- **Check-in**: sleep, energy and as many moods as fit (excited, pensive, tired…). Low energy, or feeling overwhelmed or depressed, switches on focus mode.
- **Logbook**: a page a day that saves itself as you type, with past entries at `/journal`
- **Top 3** for today, a **brain dump** to-do list, and **habits** with 7-day dots
- **Calendar** (today and a peek at tomorrow), **unread email**, and **weather** that always answers "will it rain?" and "will it be windy?"
- **Local news** from the papers where you are (Diario de Navarra, Noticias de Navarra and Navarra.com around Pamplona; Madridiario, El País and 20minutos in Madrid; Google News for the town anywhere else), plus a few national headlines
- **Drives**: your usual routes with live traffic, pointed from whichever end you're at
- **Field notes**: three short Wikipedia articles a day from topics you pick (philosophy, arts, Christianity, religion, AI, technology and more)
- **Follow this device**: weather, news and drives switch when you travel, using each phone's own location

Everything is free: Gmail via an app password, any calendar through its private iCal link, weather from Open-Meteo, place names from OpenStreetMap, news from RSS and Google News, traffic from TomTom's free tier, and sync through the free tier of Supabase or Upstash Redis.

## Try it locally

```bash
npm install
cp .env.example .env.local      # fill in what you have, or leave it empty
npm run dev                      # http://localhost:3000
```

Add `DEMO=1` to `.env.local` to preview with sample calendar and inbox data. Locally, your to-dos are saved to `.data/state.json` and no password is needed.

## Put it online (Vercel)

1. **Deploy.** Either push this folder to a GitHub repo and import it at vercel.com/new, or run `npx vercel` here and follow the prompts.
2. **Add sync storage.** In the Vercel project, open **Storage**, add **Supabase** or **Upstash Redis** (both have a free plan) and connect it to the project. This keeps your to-dos, habits and check-ins the same on every device. With Supabase, the app makes its own table in a private `daily` schema, so the same Supabase project can hold your other data too.
3. **Set environment variables** (Project → Settings → Environment Variables). See `.env.example`:
   - `APP_PASSWORD` (required: the app refuses to run online without it)
   - `GMAIL_USER`, `GMAIL_APP_PASSWORD`
   - `CALENDAR_ICS_URLS`
   - `TOMTOM_API_KEY` (optional: live drive times)
4. **Redeploy** so the variables take effect.
5. **On your phone,** open the URL, sign in, then use *Share → Add to Home Screen* (iPhone) or *Install app* (Android/Chrome). It opens full-screen like an app.

Then open **Settings** in the app: choose *Follow this device* (or one fixed city), add your usual drives, and pick your news edition, topics, name and habits.

## Connecting your accounts

**Sign in with Google (recommended).** Reads Gmail and every calendar you show in Google Calendar, for one or more accounts (add a work account too if it runs on Google). You make your own free OAuth client once; the app's Settings page lists the exact links and steps. Then set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, redeploy, and press *Sign in with Google*. Sign-in tokens stay in your storage on the server and never reach the browser. The app-password and iCal options below still work without it.

**Wikipedia.** Make an owner-only OAuth 2.0 consumer on meta.wikimedia.org (Settings links straight to it), with *View* and *Edit your watchlist*. Put its access token in `WIKIPEDIA_TOKEN`. Field notes then get a star that saves them to your watchlist, and a "Your watchlist" topic.

**Gmail.** Turn on 2-Step Verification, then create an app password at <https://myaccount.google.com/apppasswords>. Use the 16 letters as `GMAIL_APP_PASSWORD`. The app opens your inbox read-only and fetches only headers (sender, subject, time), so nothing gets marked as read. By default it lists unread mail in the Primary tab. Change `EMAIL_QUERY` to use any Gmail search.

**Google Calendar.** In Google Calendar, go to Settings → (your calendar) → Integrate calendar and copy *Secret address in iCal format*. For several calendars, separate the links with commas. Work accounts sometimes have this disabled by an admin. In that case, use any calendar you can export as iCal.

**Live traffic.** Sign up at <https://developer.tomtom.com> (free, no card), copy your API key and set it as `TOMTOM_API_KEY`. The free tier covers 2,500 route checks a day; the app checks each drive at most every 5 minutes. Without a key, each drive is a one-tap link to Google Maps directions.

**Local papers.** The list lives in `lib/regions.ts`. Add a region with its feeds to get local news somewhere new. A paper that blocks feed readers can be listed by `site` instead, and its stories come through Google News.

## Privacy

- Passwords and calendar links live only in Vercel's environment variables, never in the database or the browser.
- The whole app sits behind your password: a signed, http-only cookie that lasts 90 days per device.
- Search engines are told not to index it, and it can't be embedded in other sites.
- Following the device sends a rounded location (about 1 km) to the app, which looks up the town name on OpenStreetMap. It's remembered only on that device.

## Where things are

| Path | What it does |
| --- | --- |
| `components/Dashboard.tsx` | Page layout, summary line, focus mode |
| `components/NextUp.tsx`, `TimerDisc.tsx` | The countdown disc and day ribbon |
| `components/Personal.tsx` | Check-in, top 3, brain dump, habits |
| `components/Info.tsx` | Calendar, inbox, weather, headlines |
| `lib/state.ts` | Synced data model, shared by browser and server |
| `lib/calendar.ts`, `email.ts`, `weather.ts`, `news.ts`, `traffic.ts` | Data sources |
| `lib/regions.ts` | Local papers per region |
| `lib/topics.ts`, `facts.ts` | Wikipedia topics and the daily field notes |
| `lib/journal.ts`, `components/Journal.tsx` | The logbook (its own table or key, next to the main state) |
| `lib/place.ts`, `geo.ts` | Where you are: saved city, device location or IP guess |
| `app/globals.css` | All styling and color tokens (light and dark) |
