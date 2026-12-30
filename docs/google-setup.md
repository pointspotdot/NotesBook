# Google setup

NotesBook reads your calendars and tasks with a **Google Cloud project of your own**: one project and one OAuth
client, for all your Google accounts. Nobody else's server is involved, and it's free. You do this once; it takes
about fifteen minutes.

## 1. Create the project

1. Go to <https://console.cloud.google.com/> and sign in with your (personal) Google account.
2. Use the project picker at the top, then **New project**. Name it, for example, `notesbook`. No organization.

If you also use a Google Workspace account (work, school, an association), create the project with your personal
account anyway: then it doesn't belong to the Workspace organization, so its admin policies don't apply to the
project itself. They may still apply when the Workspace account signs in: see step 7.

## 2. Turn on the APIs

**APIs & Services → Library**. Search for each and click **Enable**:

- Google Calendar API
- Google Tasks API

## 3. The consent screen

**Google Auth Platform** (called **APIs & Services → OAuth consent screen** in older consoles):

- **Branding:** only three boxes need filling in. Google may ask for them one at a time the first time, under **Get
  started**; later they're on the **Branding** page:
  - **App name:** `NotesBook`, or any name you'll recognise.
  - **User support email:** choose your own address from the list.
  - **Developer contact information:** your own address again. Google writes there if something changes in the project.
  - **All the rest:** leave it empty. The **logo**, the **App domain** links (home page, privacy policy, terms of service)
    and the **Authorized domains** are for apps that Google verifies, and yours doesn't need that (see step 5). A logo
    may even start a verification. Then **Save**.
- **Audience:** **External**, so that any of your accounts can sign in.
- **Data access (scopes):** add these:
  - `https://www.googleapis.com/auth/calendar.events.readonly` (read your events)
  - `https://www.googleapis.com/auth/calendar.calendarlist.readonly` (the list of your calendars, for the settings page)
  - `https://www.googleapis.com/auth/calendar.events` (add events), only if you want your appointments, your
    period or your workouts in a calendar
  - `https://www.googleapis.com/auth/tasks` (read your tasks, tick and untick them, add and edit them)
- **Audience → Test users:** add each Google account you'll sign in with. This matters while the app is in
  "Testing" (see step 5).

## 4. The desktop client

**Clients** (or **APIs & Services → Credentials → Create credentials → OAuth client ID**):

- **Application type:** **Desktop app**. Name: `NotesBook`.
- **Download the JSON file** of the new client. The setup page loads it and fills in the client ID and secret.
  Later you can change them on the settings page, under **General**.

Google itself says that a desktop app's "secret" isn't really secret. NotesBook still keeps it only in its settings
file on your PC, never in the vault, and never shows it on the settings page.

## 5. Leave the app in Testing, or publish it

**Publishing isn't required.** A new app starts in **Testing**, and NotesBook does everything there. Choose what suits
you, and change it whenever you like:

- **Leave it in Testing:** there is nothing to do here. Only the accounts under **Test users** can sign in (up to 100),
  and Google ends each sign-in after **7 days**, so you sign in again every week. NotesBook tells you when.
- **Publish it ("In production"):** the sign-ins don't end after 7 days. It doesn't put NotesBook in any store, and
  gives no one access to your calendars or tasks.

To publish it: **Audience → Publishing status → Publish app**, and confirm. An app used only by its own developer doesn't need
Google's verification. The status shows "In production", maybe with "Needs verification": you can ignore that; it
only limits the app to 100 users.

If you publish after signing in, sign in again once, so the new sign-in doesn't expire.

## 6. Sign in

On the settings page, **Getting started** (or **Accounts → Google**) → **Sign in**. The browser opens Google's sign-in:

- Choose the right Google account.
- **"Google hasn't verified this app"** is expected, because the app is yours and unverified: **Continue** (or
  **Advanced → Go to NotesBook**).
- Allow **every** permission: calendar events, the list of calendars, and tasks. If you untick one, the account
  shows **Missing permission** on the settings page: use **Grant permission** and allow them all.

Sign-ins are kept in `%LOCALAPPDATA%\notesbook-os\tokens\<account>.json`, on this PC only, encrypted by Windows for
your user: another user of the PC, a backup or a copy of the file can't read them. They don't move with **Export
settings**: on another PC, each account signs in again.

## Signing in again

An account has to sign in again when:

- the app is in **Testing** (step 5): every 7 days;
- you removed NotesBook's access in your Google account, or changed your Google password;
- a new version of NotesBook needs a new permission.

The tray icon turns amber, and a Windows notification names the account. Right-click the tray icon → **Accounts** →
**<account>: Sign in**, or use **Sign in** on the settings page (**Accounts → Google**). While the app is in Testing, a
connected account also shows there when its sign-in expires.

## Adding another Google account

Settings page → **Accounts → Google** → **Add account**: choose a short name (letters, digits, `-` and `_`), then sign
in with
that Google account. Its calendars and task lists appear on the **Calendars** and **Tasks** screens, all off, and its
**Tasks** switch starts off.

While the app is in **Testing**, Google only lets test users sign in: first add the account's address under **Google
Auth Platform → Audience → Test users**, or the sign-in is refused with "Access blocked". A Workspace account may also
need its admin (step 7).

**Remove**, beside the account on the same screen, first lists the calendars and task lists that use it, then revokes and deletes its
sign-in and removes its settings. Nothing changes in Google or in the vault.

## 7. Workspace accounts: what the admin may need to allow

If a Workspace account can't sign in ("Access blocked", "admin_policy_enforced" or "This app is blocked"), a
Workspace admin has to allow the app in the **Admin console**:

- **Security → Access and data control → API controls → Manage Third-Party App Access → Configure new app**: search
  for the OAuth **client ID** from step 4, select it, and set it to **Trusted** (or at least "Limited", allowing the
  Calendar and Tasks scopes) for your user or organizational unit.
- Under **API controls**, check that the **Google Calendar** and **Google Tasks** services aren't restricted for
  third-party apps, or that the app above is trusted.
- Check that **Apps → Google Workspace → Tasks** is **ON** for your user (it can be turned off per organizational
  unit).

If you're the admin, you can do this yourself. Otherwise, send them the client ID and the three scopes from step 3.

## Starting over

To remove NotesBook's access: <https://myaccount.google.com/permissions> → NotesBook → **Remove access**. Then, on the
settings page, the account shows **Sign in needed**; or remove it there with **Remove**. The only account can't be removed; **Disconnect** signs it out.
