# Off Your Mind — setup

One list. Type a task, cross it off, it clears itself the next day. That's it.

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

The app needs an `https://` address, because phones only allow "Add to Home
Screen" from a real website.

**GitHub Pages** is the recommendation: free with no card, no expiry, nothing to
keep alive, and it has outlasted most of its competitors.

1. Make a free account at **github.com**.
2. Click **+** → **New repository**. Name it `todo`. Set it **Public**
   (Pages is only free on public repos). Create.
3. **Add file** → **Upload files**. Drag in the **seven files themselves, not the
   folder** — `index.html` has to sit at the top level. Commit changes.
4. **Settings** → **Pages**. Under *Branch* choose **main** / **/ (root)**. Save.
5. Wait a minute, reload. It shows your address:
   `https://yourname.github.io/todo/`

Bookmark that link. It's the one thing you need to reinstall on any future phone.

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

The **moon / sun button** top right switches between light and dark. Before you
ever tap it, the app follows your phone's own day/night setting. Once you tap, it
stays where you put it.

There are no other controls, no settings screen, and nothing to configure.

---

## Each phone keeps its own list

There's no account and no server, so the phones don't talk to each other. Your
list is yours; hers is hers. Nothing to set up, nothing that can break, nothing
anyone else can read.

## Your tasks live only on the phone

There's no cloud copy and no export. If you lose the phone, replace it, delete
the app, or clear the browser data, the list goes with it.

For a list of things that clear themselves in a day, that's usually the right
trade. Just don't put anything in here that you'd be upset to lose.

## What this costs

| | |
|---|---|
| The app | ₹0 |
| GitHub Pages hosting | ₹0, no card |
| Running costs | none — there is no server |
| Optional custom domain | ~₹800/year if you ever want a nicer address |

## What could break in ten years

**Nothing needs updating.** No libraries, no packages, no framework versions, no
certificates. Plain HTML, CSS and JavaScript from 2015 still runs today; this
will still run.

**If GitHub Pages ever disappears** — upload the same seven files anywhere else
and reinstall from the new link. Your tasks stay on the phone, untouched.

**There is no maintenance.** Nothing to renew, nothing to pay, nobody to notify.
Leave it alone and it keeps working.

## What this app deliberately does not do

**No reminders or notifications.** A web app can only ping you while it's
actually open, so a reminder could silently never arrive. A reminder you can't
trust is worse than none, because you'd stop keeping the real ones elsewhere.
This is a capture list — the place the fifty half-thoughts go so they stop
rattling around. For genuinely time-critical things, your phone's own alarms
already work properly on a locked screen.

**No accounts, profiles, sync, or codes.** One list, no sign-in, nothing to
forget.

**No sub-tasks, tags, priorities, due dates, projects or streaks.** Every one of
those is a small tax you pay at the moment of writing something down, and the
whole point is that writing it down has to be effortless or you won't do it.

## Changing things later

Every colour lives in the two blocks at the top of `index.html` — `:root` for
light, `:root[data-theme="dark"]` for dark. Change a hex value and every screen
follows.

If you edit any file, also bump `CACHE = 'oym-v5'` to `'oym-v6'` in `sw.js`, or
the phones will keep serving the old copy from their offline cache.

Keep the `oym-` at the start of that name. When it updates, the app clears only
its own old copies, which it finds by that name. Other apps at the same web
address keep theirs in the same place, and up to `oym-v4` an update wiped them
too (fixed December 27, 2026).
