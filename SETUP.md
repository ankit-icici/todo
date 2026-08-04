# Off Your Mind — setup

One shared list. Whoever picks up the phone adds their tasks; cross them off and
they clear themselves the next day. That's the whole app.

Seven files. No frameworks, no build step, no dependencies, no accounts, no
server, nothing that expires.

```
index.html   the app's shell and styling
app.js       all the logic
sw.js        makes it work offline
manifest.webmanifest
icon-192.png  icon-512.png  apple-touch-icon.png
```

---

## Step 1 — Put it online (free, ~10 minutes, once)

The app needs to live at an `https://` address, because phones only allow
"Add to Home Screen" from a real website.

**GitHub Pages** is the recommendation: free with no card, no expiry, nothing to
keep alive, and it has outlasted most of its competitors.

1. Make a free account at **github.com**.
2. Click **+** → **New repository**. Name it `todo`. Set it to **Public**
   (Pages is only free on public repos). Create.
3. Click **Add file** → **Upload files**. Drag in the **seven files themselves,
   not the folder** — `index.html` has to sit at the top level. Commit changes.
4. **Settings** → **Pages**. Under *Branch* choose **main** / **/ (root)**. Save.
5. Wait a minute, reload that page. It shows your address:
   `https://yourname.github.io/todo/`

Bookmark that link somewhere safe. It's the one thing you need in order to
reinstall on any future phone.

*Cloudflare Pages and Netlify work identically if you'd rather use those.*

## Step 2 — Install on the phones

**iPhone / iPad** — open the link in **Safari** (must be Safari, not Chrome).
**Share** → scroll → **Add to Home Screen** → Add.

**Android** — open the link in **Chrome**. Menu (⋮) → **Install app**.

It now behaves like any other app: its own icon, no browser bars, opens with no
internet. Do this on every phone you want it on.

## Step 3 — Use it

Type a task, press enter. Tap the circle to cross it off — it strikes through,
drops into *Done · clearing*, and removes itself 24 hours later. Tap the circle
again if you crossed something off by mistake. The bin icon deletes immediately.

Gear icon → **Appearance** → *Match phone*, *Light*, or *Dark*. Match phone
follows your phone's own day/night setting and switches with it.

---

## Each phone keeps its own list

There is no account and no server, so the phones don't talk to each other.
Your phone's list is yours; hers is hers. Nothing to set up, nothing that can
break, nothing anyone can read.

If you ever do want a task on the other phone, gear → **Save a backup file**,
send her the file, and she restores it from her own settings. Restoring adds only
what's missing, so it's safe to do repeatedly.

## What this costs

| | |
|---|---|
| The app | ₹0 |
| GitHub Pages hosting | ₹0, no card |
| Running costs | none — there is no server |
| Optional custom domain | ~₹800/year if you ever want a nicer address |

## What could break in ten years, and why you'll be fine

**Nothing needs updating.** No libraries, no packages, no framework versions, no
certificates. Plain HTML, CSS and JavaScript written in 2015 still runs today;
this will still run.

**If GitHub Pages ever disappears** — upload the same seven files anywhere else
and reinstall from the new link. Your tasks are on the phone, untouched.

**If you lose or replace the phone** — reinstall from the link and restore your
last backup file.

**The one thing to actually do:** every few months, gear icon → **Save a backup
file**, and email it to yourself. That plain JSON file is readable by anything,
forever, with or without this app. Since there's no server, it's also the only
copy other than the phone itself.

## What this app deliberately does not do

**No reminders or notifications.** A web app can only ping you while it's
actually open, so a reminder you set could silently never arrive. A reminder you
can't trust is worse than none, because you'd stop keeping the real ones
elsewhere. This is a capture list — the place the fifty half-thoughts go so they
stop rattling around. For genuinely time-critical things, your phone's own alarms
already work properly on a locked screen.

**No accounts, profiles, or codes.** One list, no sign-in, nothing to forget.

**No sub-tasks, tags, priorities, due dates, projects or streaks.** Every one of
those is a small tax you pay at the moment of writing something down, and the
whole point is that writing it down has to be effortless or you won't do it.

## Changing things later

Every colour lives in the two blocks at the top of `index.html` — `:root` for
light, `:root[data-theme="dark"]` for dark. Change a hex value and every screen
follows.

If you edit any file, also bump `CACHE = 'oym-v3'` to `'oym-v4'` in `sw.js`, or
the phones will keep serving the old copy from their offline cache.
