# Off Your Mind — setup

Five files. No frameworks, no build step, no dependencies, nothing that expires.
Anyone who can host a folder of files can keep this running.

```
index.html   the app's shell and styling
app.js       all the logic
sw.js        makes it work offline
manifest.webmanifest + 3 png icons
```

---

## Step 1 — Put it online (free, ~10 minutes, once)

The app needs to live at an `https://` address. Two reasons: phones only allow
"Add to Home Screen" from a real website, and the encryption used by the 4-digit
codes is switched off by browsers on insecure pages.

**GitHub Pages** is the recommendation: free with no card, no expiry date, no
project to keep alive, and it has outlasted most of its competitors.

1. Make a free account at **github.com**.
2. Click **+** → **New repository**. Name it `todo`. Set it to **Public**. Create.
3. On the repository page click **Add file** → **Upload files**. Drag in all
   six files (`index.html`, `app.js`, `sw.js`, `manifest.webmanifest`,
   `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`). Click **Commit changes**.
4. Go to **Settings** → **Pages**. Under *Branch* choose **main** / **/ (root)**.
   Save.
5. Wait a minute, then reload that page. It will show your address:
   `https://yourname.github.io/todo/`

That link is the app. Bookmark it somewhere safe — it is the one thing you need
to reinstall on any future phone.

*Cloudflare Pages and Netlify work identically if you'd rather use those.*

## Step 2 — Install on the phones

**iPhone / iPad** — open the link in **Safari** (it must be Safari, not Chrome).
Tap the **Share** button → scroll → **Add to Home Screen** → Add.

**Android** — open the link in **Chrome**. Menu (⋮) → **Install app** (or
*Add to Home screen*).

It now behaves like a normal app: its own icon, no browser bars, opens with no
internet. Do this on every phone you want it on.

## Step 3 — Add the people, and set yourself up as admin

First screen asks who's using it. **Add yourself first.** Then gear icon →
*Admin* → **Make Ankit the admin**, and choose your 4 digits. That's the whole
setup — nothing to write down or store.

Now add your wife. When she sets her own code from her phone, the app quietly
stores a spare copy of her list's key that only your admin code can open. That
is what makes "issue a new code" work later.

### Who can read what — the plain version

- Her code, and only her code, opens her list day to day.
- **You can reach her list too**, because you hold the recovery key. The app says
  so on her own settings screen rather than claiming otherwise. If that isn't
  what you both want, turn admin off and forgotten codes become permanent
  instead. You can't have both; that's arithmetic, not a setting.
- Nobody else can — not from the other phone, not from the cloud copy, not from
  a stolen backup file.
- Locked lists re-lock themselves after five minutes away.

A 4-digit code is a real wall between two people sharing a home. It is not
protection against a determined technical attacker who has your files, since
there are only 10,000 possible codes.

### If someone forgets their code

Open your list → gear icon → *Admin* → **New code for Ayesha**. The app generates
fresh digits and shows them to you. Give them to her; her tasks are all still
there, untouched. She can change them to something memorable from her own
settings afterwards.

### The one code that has to be remembered

Yours. Nothing sits above the admin code, so if you forget it, every locked list
is unreachable — hers and your own. A backup file doesn't help, because a backup
of encrypted data is still encrypted.

Two things make this a small risk rather than a real one: pick digits you already
know by heart, and remember that a list doesn't have to be locked at all. If a
list holds nothing worth hiding, leave it without a code and none of this applies
to it.

## Step 4 — Turn on sync between phones (optional, ~15 minutes, once)

Skip this and the app works perfectly — each phone just keeps its own list.
Do it and both phones stay mirrored.

### Create the free Firebase project

1. Go to **console.firebase.google.com** → **Create a project**. Any name.
   Turn Google Analytics **off**. Create.
2. Left menu → **Build** → **Firestore Database** → **Create database** →
   choose a region near you → start in **production mode**.
3. Open the **Rules** tab, replace everything with this, and **Publish**:

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /spaces/{space} {
         allow read, write: if request.auth != null;
       }
     }
   }
   ```

4. Left menu → **Build** → **Authentication** → **Get started** →
   **Anonymous** → enable → Save. (This is what signs your phones in silently;
   there are no usernames or passwords anywhere.)
5. Click the **gear** → **Project settings** → scroll to **Your apps** →
   click the **web** icon `</>` → give it any nickname → Register app.
   You now see a code block. You need exactly two values from it:
   `apiKey` and `projectId`.

### Put them into the app

On **your** phone: gear icon → *Sync between phones* → paste the **Web API key**
and **Project ID** → **Save & sync now**. The status line should turn green and
read *Synced just now*.

Then tap **Copy space code** and send that code to yourself.

On the **second** phone: enter the *same* API key, the *same* project ID, and
paste the **space code** from the first phone. Save & sync now. Within seconds
both phones show the same lists.

That's it. Sync happens on every change, whenever you open the app, and once a
minute while it's open.

---

## What this costs

| | |
|---|---|
| The app | ₹0 |
| GitHub Pages hosting | ₹0, no card |
| Firebase Firestore | ₹0 — two people's to-do lists use well under 1% of the permanent free tier, and no card is required on the free plan |
| Optional custom domain | ~₹800/year if you ever want `ourlist.com` instead of the github.io address |

## What could break in ten years, and why you'll be fine

**Nothing needs updating.** There are no libraries, no npm packages, no
framework versions, no certificates to renew. Plain HTML, CSS and JavaScript
from 2015 still runs today; this will still run.

**If GitHub Pages ever disappears** — upload the same seven files anywhere else
and reinstall from the new link. Your data is on the phones, untouched.

**If Firebase ever disappears or starts charging** — the app keeps working
exactly as it does now. You lose mirroring between phones, nothing else. Each
phone still has its full list. Nobody can take that away because it never
depended on the server in the first place.

**If you lose a phone** — reinstall from the link, enter the same two Firebase
values and the same space code, and everything comes back.

**The one thing to actually do:** every few months, gear icon → **Save a backup
file**, and email it to yourself. That plain JSON file is readable by anything,
forever, with or without this app. It is the copy that genuinely cannot be taken
away from you.

## What this app deliberately does not do

**No reminders, no notifications.** A web app can only ping you while it is
actually open, which means a reminder you set could silently never arrive. A
reminder you cannot trust is worse than none at all, because you would stop
keeping the real ones elsewhere. So this is a capture list: the place the fifty
half-thoughts go so they stop rattling around. For the handful of things that
are genuinely time-critical, your phone's own alarms and reminders already work
properly, on a locked screen, with the app closed.

**No sub-tasks, tags, priorities, due dates, projects or streaks.** Every one of
those is a small tax you pay at the moment of writing something down, and the
whole point is that writing it down has to be effortless or you won't do it.

**No password for the app itself.** The 4-digit codes protect individual lists.
Getting into the app just shows you the list of names.

**No account, no email, no sign-up, no password reset flow.** There is nobody to
recover anything from, which is also why there's no company that can lose your
data or start charging you for it.

## Changing things later

Everything visual is in the `:root` block at the top of `index.html` — colours,
fonts, spacing. Change a hex value and every screen follows.

If you edit any file, also bump `CACHE = 'oym-v1'` to `'oym-v2'` in `sw.js`,
otherwise the phones will keep serving the old copy from their offline cache.
