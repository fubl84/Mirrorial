# Mirrorial

Current release target: `v1.0`

Mirrorial is an open source smart mirror platform built around a native Flutter display, a lightweight Node.js backend, and a browser-based remote configuration UI. The project is designed to avoid the usual Chromium-heavy smart mirror stack and instead focus on a faster, lower-overhead display pipeline that fits Raspberry Pi and desktop development workflows.

Developed by **Christoph Seiler | Flaming Battenberg**.

## What Mirrorial includes

- `display_app/`: Flutter display application for the mirror surface
- `backend/`: Express-based API, config service, OAuth handler, and proxy layer
- `remote_ui/`: React + Vite control panel for remote configuration
- `scripts/`: setup, verification, and local development helper scripts
- `configs/config.json.example`: starter configuration template

## Current feature set

- Native Flutter display app with configurable mirror modules
- Remote web UI for layout and integration settings
- Config-driven grid layout for mirror widgets
- Clock, weather, calendar, Home Assistant, daily brief, and travel time modules
- Calendar subscriptions (iCal / webcal links) and CalDAV sync through one backend calendar pipeline, with optional direct Google Calendar
- Household-aware Daily Brief
- A Christmas mode from 23 to 27 December: lights at the clock, snow, and a winter landscape along the bottom
- Birthdays of the household: guests bring presents to the clock in the three days before, and on the day the whole mirror celebrates
- Google Calendar OAuth flow handled by the backend for advanced self-hosted setups
- Runtime cache and account storage outside the repository in `~/.config/mirrorial`
- macOS development workflow for running backend, UI, and display together
- Raspberry Pi oriented unattended install path for self-hosted deployment

## Architecture

Mirrorial is split into three cooperating parts:

1. The Flutter display app renders the mirror UI and reacts to configuration changes.
2. The backend serves APIs, hosts the built remote UI, persists runtime state, and handles integrations such as Google Calendar.
3. The remote UI provides the browser-based control surface for editing layout, theme, and service settings.

The backend reads the project-level `config.json` and keeps user-specific runtime data under `~/.config/mirrorial`, including secrets, connected accounts, and caches.

## Quick start for local development

### Requirements

- Node.js and npm
- Flutter SDK available to the repo wrapper
- For macOS display development: Xcode and CocoaPods

If Flutter is not on your `PATH`, Mirrorial looks for it in one of these places:

- `$HOME/flutter`
- `$FLUTTER_SDK_PATH`
- `./.local/flutter`

More details: [FLUTTER_SETUP.md](./FLUTTER_SETUP.md)

### 1. Create the config file

From the repository root:

```bash
cp configs/config.json.example config.json
```

### 2. Start the full macOS development stack

From the repository root:

```bash
./scripts/run_mac.sh
```

This starts:

- the backend on `http://localhost:3000`
- the remote UI on `http://localhost:5173`, which passes its questions on to the backend
- the Flutter macOS display app

## Manual component commands

If you want to run parts separately:

### Backend

```bash
cd backend
npm install
npm start
```

### Remote UI

```bash
cd remote_ui
npm install
npm run dev
```

### Display app

Use the wrapper rather than calling `flutter` directly:

```bash
./scripts/flutterw.sh --version
./scripts/check_display.sh
```

To run the macOS display app directly:

```bash
cd display_app
../scripts/flutterw.sh pub get
../scripts/flutterw.sh run -d macos --dart-define=LOCAL_CONFIG_PATH="$(pwd)/../config.json"
```

## Configuration and integrations

Mirrorial uses a root-level `config.json` for system, theme, layout, and module configuration. The example file already contains a sample grid layout with modules for:

- clock
- weather
- daily brief
- calendar
- Home Assistant

Additional travel settings, calendar sources, birthday behavior, and household metadata are configured in the Remote UI and normalized by the backend for older config files.

Google Calendar setup is documented here:

- [GOOGLE_AUTH_SETUP.md](./GOOGLE_AUTH_SETUP.md)
- [GOOGLE_ROUTES_SETUP.md](./GOOGLE_ROUTES_SETUP.md)

Runtime data is stored outside the repository, primarily in:

- `~/.config/mirrorial/secrets.json`
- `~/.config/mirrorial/accounts/google-account.json`
- `~/.config/mirrorial/cache/`

At every start the server deletes three files of earlier versions from its cache folder: `context.json`, `daily-brief-debug.json` and `transport-live.json`. Nothing reads them any more, and they hold the titles of calendar entries.

## Raspberry Pi and self-hosted deployment

The repository includes Linux-oriented setup and maintenance scripts in `scripts/`, including:

- `scripts/install_linux.sh`
- `scripts/install_pi.sh`
- `scripts/setup.sh`
- `scripts/install_deps.sh`
- `scripts/install_engine.sh`
- `scripts/register_services.sh`
- `scripts/check_health.sh`

Installer profile selection is automatic. The entrypoint detects the host and chooses the best matching install profile.

Support tiers:

- Supported: Raspberry Pi Zero 2 W or newer on Raspberry Pi OS Trixie 64-bit, tested and verified
- Experimental: Raspberry Pi Zero 2 W or newer on Raspberry Pi OS Bookworm 64-bit, not tested recently but expected to work
- Experimental: other Debian-family Linux boards with `apt`, `systemd`, DRM/KMS, and `arm64` or `amd64`

Recommended installer command from a freshly cloned repo:

```bash
./scripts/install_linux.sh --no-reboot
```

On low-memory boards such as the Raspberry Pi Zero 2 W, a prebuilt display bundle is strongly recommended over an on-device release build:

```bash
./scripts/install_linux.sh --no-reboot --display-bundle /path/to/mirrorial-display-bundle-arm64-flutterpi.tar.gz
```

GitHub Actions artifact downloads can also be passed directly as `.zip` files:

```bash
./scripts/install_linux.sh --no-reboot --display-bundle /path/to/mirrorial-display-bundle-arm64-flutterpi.zip
```

Compatibility wrappers remain available:

```bash
./scripts/install_pi.sh --no-reboot
./scripts/setup.sh --no-reboot
```

Use `--dry-run` to inspect the steps first. Use `--profile` to force a detected profile when needed. The installer is designed to run unattended, install dependencies, build the remote UI and display bundle, register services, and run a health check.

For the display pipeline, Mirrorial uses `flutter-pi` plus the project-local `flutterpi_tool build` workflow to produce the deployable bundle. The Linux installer pins the Flutter SDK used for that build to a known-compatible version instead of following the latest Flutter stable release.

### Prebuilt display bundles

The recommended deployment workflow for slower boards is:

1. Build and package `display_app/bundle` on a stronger machine.
2. Copy or publish the resulting `.tar.gz` archive, or the `.zip` downloaded from GitHub Actions.
3. Pass that archive to `scripts/install_linux.sh --display-bundle ...` on the target device.

Build and package the bundle on the stronger machine:

```bash
./scripts/package_display_bundle.sh
```

That writes a `.tar.gz` archive under `./dist/` by default.

If you already have a freshly built `display_app/bundle`, package it without rebuilding:

```bash
./scripts/package_display_bundle.sh --skip-build
```

Install from a local archive on the target device:

```bash
./scripts/install_linux.sh --no-reboot --display-bundle /absolute/path/to/mirrorial-display-bundle-arm64-flutterpi.tar.gz
# or the GitHub Actions artifact download:
./scripts/install_linux.sh --no-reboot --display-bundle /absolute/path/to/mirrorial-display-bundle-arm64-flutterpi.zip
```

Install from a remote archive URL on the target device:

```bash
./scripts/install_linux.sh --no-reboot --display-bundle https://example.com/mirrorial-display-bundle-arm64-flutterpi.tar.gz
```

On-device display builds remain available, but they are experimental on very small boards and may take a long time due to swap pressure.

### GitHub Actions option

The repository can also prepare the prebuilt display bundle in GitHub Actions.

Included workflow:

- `.github/workflows/build-display-bundle.yml`

Behavior:

- manual trigger only via `workflow_dispatch`
- builds the `arm64` flutter-pi bundle on `ubuntu-24.04-arm`
- uploads `mirrorial-display-bundle-arm64-flutterpi.tar.gz` as a workflow artifact

Recommended usage:

1. Open the `Actions` tab in GitHub.
2. Run `Build Display Bundle`.
3. Download the uploaded artifact.
4. Copy the downloaded `.zip` or the contained `.tar.gz` to the target Pi, or host it somewhere reachable.
5. Install with:

```bash
./scripts/install_linux.sh --no-reboot --display-bundle /absolute/path/to/mirrorial-display-bundle-arm64-flutterpi.zip
```

For public repositories, standard GitHub-hosted runners are free to use, and `workflow_dispatch` runs can only be started by users with write access. See GitHub's billing docs for current details: [GitHub Actions billing](https://docs.github.com/en/billing/managing-billing-for-github-actions/about-billing-for-github-actions), [GitHub-hosted runners reference](https://docs.github.com/en/actions/reference/runners/github-hosted-runners).

### Going back to the version without the new settings page

The first start of the version with the new settings page carries the settings over. The files from before stay in `before-admin/` in the data folder, `~/.config/mirrorial`. To go back:

1. Run `scripts/settings-from-before.sh` while the new version is still there. It says from which day the old settings are and asks. Everything that was changed since then is lost: settings, keys, calendars and answers to the brief.
2. Put the old version back and start it. A new version that starts in between carries the settings over again.

The script stops the service `mirror-backend` itself. A backend that somebody started by hand has to be stopped first. The script finds it on port 3000, or on `PORT`, and then changes nothing. When `before-admin/` is deleted, there is nothing to go back to.

## Testing and verification

### Backend tests

```bash
cd backend
npm test
```

Includes HTTP-level tests that start the real app on a random port. They use their own temporary data directory and config
file (`MIRRORIAL_DATA_DIR`, `MIRRORIAL_CONFIG_PATH`), so they never touch your `config.json` or `~/.config/mirrorial`.

### Remote UI

```bash
cd remote_ui
npm run lint    # errors fail, warnings are listed
npm run build
npm test
```

The page tests open the page in Chrome or Chromium. They start the real backend with an invented family, so `npm ci` has to run in `backend/` first. The live picture is only tested after `npm run build` and `scripts/build_preview.sh`. `remote_ui/test/helpers/browser.js` says how the same tests run in WebKit, the engine of every browser on iPhone and iPad.

### Flutter validation

```bash
./scripts/check_display.sh
# or, from display_app/:  flutter analyze && flutter test
```

### Continuous integration

`.github/workflows/ci.yml` runs all of the above on every push to `main`, `master` and `improvement/**` branches and on pull
requests. `npm audit` is reported but does not fail the build.

## Project structure

```text
Mirrorial/
├── backend/         # Express API, OAuth, config, caching, integrations
├── display_app/     # Flutter mirror display
├── remote_ui/       # React/Vite remote control interface
├── scripts/         # Setup, run, verification, and deployment helpers
├── configs/         # Example configuration files
├── LICENSE          # MIT license
└── README.md        # Project overview
```

## Open source

Mirrorial is open source and released under the [MIT License](./LICENSE).

If you use, modify, or extend it, keep the license terms with the project and review integration credentials carefully before deploying on a public or shared system.

## Connecting calendars

The recommended way is a **calendar subscription link**, which works with any provider and needs no developer account:

1. In your calendar app, copy the iCal / subscription link (Google: "Secret address in iCal format", Apple/Outlook/Nextcloud: the published or shared calendar link). Links starting with `webcal://` work as they are.
2. In the Remote UI open **Integrations > Calendars**, add an ICS feed, paste the link and press **Test this link**. It shows the calendar name and the next events before you save.
3. Optional: enter your own e-mail address(es) for that calendar so events you declined are hidden.

CalDAV accounts (Nextcloud, iCloud, Fastmail, ...) are available as well. The direct Google connection is kept as an optional advanced setup.

Treat a subscription link like a password: anyone with it can read the calendar. Mirrorial stores it on the device and shows it in the Remote UI and to the display app (as the event link). It is not hidden from anyone who has the access token.

## Christmas on the mirror

It comes and goes by itself. **System → Celebrations** in the Remote UI switches it off, chooses one of two looks (a winter village in the moonlight or paper lanterns), changes the days (a range may go over New Year), and shows it for two minutes on any day. It never covers a word: what reaches into the landscape gets shorter for these days. The settings are `festive.christmas` in `config.json`.

On 24 December the tree stands dark all day. At 18:00 by the clock of the mirror its lamps come on from the bottom to the top, then the star, and "Frohe Weihnachten" (or "Merry Christmas") is written in the free room of the mirror, or above the landscape when there is none. It stays until midnight. A mirror that is switched on later shows it at once. *Show the moment of Christmas Eve* plays it on any day. When 24 December is not one of the chosen days, nothing of this happens.

## Birthdays on the mirror

In the three days before a birthday, guests bring presents to the free space beside the time: a mouse walks in with one, a robin carries one by its bow, balloons let one down. The presents stay and become more every day. A line above them says whose birthday it is and in how many days. Without space beside the time they stand in a free room of the mirror, and when there is none the modules get a little lower. They never cover a word.

On the birthday all presents are there, and "Alles Gute, Mia!" is written in gold in the largest free room. Every module wears something of its own: a cake with burning candles, a garland, balloons, paper streamers with confetti, gold glitter or a paper plane. Each of them keeps away from the words. When a line gets longer, the decoration beside it goes and comes back where there is room. At every full hour from 7 to 21, and at midnight, a mouse climbs on a present and blows out the candles, three small fireworks go up, and the greeting is written anew. That takes 17 seconds. At midnight the mirror is decorated and the greeting is written first, and the candles are blown out ten seconds later.

The age is on the cake and below the name only when *The age may be shown* is on for that person. Several people share one greeting. When their names would be too small to read, the greetings take turns. On a birthday at Christmas both are on the mirror, and from 18:00 on Christmas Eve the two greetings take turns.

It needs the birthday of a person under **Household**, and *Show on the mirror* there. Somebody who was born on 29 February is celebrated on 1 March in years without that day. When several people have their birthday on one day, the line names all of them.

**System → Celebrations** lists the next birthdays, says who has none entered, and switches the mode off (`festive.birthday.enabled` in `config.json`). *Show the days before a birthday* plays all three days in two minutes, with the name of whoever is next. *Show a birthday* shows the day for two minutes, with two of the moments of a full hour. The birthdays in the note of the daily brief have their own switch, under **Daily brief**.

## The daily brief

The brief shows at most three lines and one dim note. Each line is one calendar entry that somebody has to act on: a single appointment, a clash, a pick-up that nobody is free for, a journey, the bins. What repeats every week is routine and stays silent until something about it changes. When there is nothing to say, the next entry within six days takes the place of a line. Without one the mirror shows no card at all, and a rotator skips it.

Everything on it comes from the calendars, from an answer of the family, or from a live source whose answer is still fresh. Mirrorial does not guess. Whose entry it is, where it takes place and whether it is a journey is only said when the calendar, its owner or a rule says so. A time to leave appears only when the address was found with street and number, and an exact minute only with live data. A line disappears when it is over, and a delay or a countdown when it is too old. The display asks for the card once a minute. When the backend does not answer, it keeps the last lines for up to two hours, but not past midnight, and the note for five minutes.

The card is built after every calendar sync and answered from memory, so a slow or missing source never delays it. After a restart without a network the last known calendar is shown, and when the calendars have not been read for six hours, or one of them never, the note says so.

**Who an entry is about.** Assign the calendars to the members of the household. In a shared calendar a name in the title counts. An entry in a calendar of nobody stays without a name. When an answer would change the card, the **Daily brief** page of the Remote UI asks for it, and the menu shows how many questions are open. One tap answers, the page shows the card before and after, and every answer can be undone. The page also asks whose calendar is whose. In **Household** a person can have several nicknames with commas between them: with "Jonas, Joni" both name him, and the mirror prints the first. Words like *Physio* and the e-mail addresses of a person work in the same way.

**Plans.** An entry with the status "tentative" in the calendar, or with a rule that says so, gets "(not fixed yet)" behind its title. It clashes with nothing, has no time to leave, is not looked up outside, and nobody is said to be away because of it. An invitation that somebody has not answered yet is no such plan, and neither is a title that only sounds like one.

**Rules.** An answer or a rule applies to one entry, to a series, or to words in the title. It can name the people, say that something is not fixed yet, hide or pin an entry, give a place, things to take along or a means of travel. It can also hold one sentence of your own with up to 50 characters, which the mirror shows word for word on the line of the entry. Things from a rule and things from the notes of the entry are shown together. The word lists of earlier versions (always show, never show, routine) and the keywords in a profile are read as rules as well. A rule of an earlier version may hold free text that was written for an AI. Only a short list of things and a reminder that was always to be shown go to the mirror. The rest is kept with the rule, and the list of rules shows it. The list of rules on the **Daily brief** page shows where each one comes from and how many entries it hits, and changes, switches off or deletes it. Saving the other settings does not touch them.

**Why is this here?** The **Daily brief** page draws the card as the mirror shows it now, this evening, tomorrow morning or at any other time. For each line it says what it rests on, and for every other entry of today and tomorrow why it is not shown. *This is wrong* corrects an entry with the same form as a question.

### What is asked outside

| Question | Asked at | With the privacy mode |
|---|---|---|
| Weather, official warnings, holidays | Open-Meteo, Bright Sky (DWD), OpenHolidays. The position of the home is rounded to about a kilometre | every mode |
| Roughly where an address is, when you save it for the home, a member or a place | Open-Meteo, with the address as you typed it | every mode |
| The door of the home or of a saved place, and the way there | Transitous, or Google Routes and openrouteservice with your key | all but *local only* |
| Trains and flights by their number, and their stations | Transitous, or aviationstack with your key | *Titles only*, *Everything* |
| Addresses in calendar entries, and the way there | as above | *Everything* |

Titles, notes and names are not sent to any of them. A request names Mirrorial, its version and the address of this project, because Transitous wants to know who asks.

### What a language model may read

This part is optional: without a model, or while it does not answer, the card is complete. If you switch one on, it reads the entries of the next eight days for what software cannot find: things to take along ("Bitte Regenkleidung einpacken"), an earlier time to meet, and whether it takes place outside. It also guesses who has to go. That guess only comes first when the admin asks you, and never reaches the mirror.

The model never writes for the mirror. It copies words, and only words that stand in the entry and really ask for a thing or name a meeting time are used, as the calendar has them. It has no say in which lines appear.

| Privacy mode | What the model gets to read |
|---|---|
| *Everything* | Title, notes and place of an entry |
| *Titles only* | Only the title of an entry in a shared calendar that names nobody of the household |
| *Local only* | Nothing, unless the model runs on this device or on a computer whose address ends with `.local` (*Custom / local*). Then as in *Everything* |
| *Off* | Nothing |

In every mode:

- Calendars marked as work, and those that are only shown as information, are not read. An entry that is in a work calendar as well is not read either. Until you have said whose a calendar is, it counts as work when a word in its name begins like *Arbeit*, *Dienst*, *Büro*, *Praxis*, *Schicht*, *Work*, *Office*, *Job*, *Business* or *Shift*.
- The members are called M1, M2 and so on, wherever their names or nicknames stand, also inside a longer word. People named with Frau, Herr, Familie, Dr., Mr and the like are called P1, P2 and so on.
- Mail addresses, links, phone numbers, booking codes, passwords and numbers with five or more digits are cut out.
- **Not covered:** the name of somebody else without such a word in front ("Party bei Karl", "Tante Rosi"), "Fr Kaiser" without a full stop (Fr is also Friday), a name of three letters that is glued to the end of an unusual word ("omamia"), and what a sentence says about your life. If that is too much, switch the model off or run one on this device.

An entry is read once. What was found is kept in `cache/brief-readings.json` on the device (mode 600), so a restart asks nothing again. After an error the model is asked again after 15 minutes, then after an hour, then once a day. `GET /api/brief/sources` says how many entries it has read today and what went wrong last.

### Choosing an AI provider

Under **Daily brief > AI and privacy** pick OpenAI, Anthropic, Google, or *Custom / local* (anything that speaks the OpenAI chat protocol, e.g. Ollama or LM Studio; set the address of the server). The model field suggests current model names, and you can type any other. Press **Test connection** after entering the key: it sends one tiny request with what is on screen, says in plain words what is wrong (wrong key, unknown model, no credit, unreachable server), and shows whether the provider returned structured JSON and how many tokens it used.

Mirrorial asks each provider for schema-checked JSON when it supports it and falls back to plain JSON when it does not (for example with older models or small local models).

Whether a model reads well enough can be tried with your own key. All entries in this trial are invented:

```bash
node backend/scripts/briefTrial.js --read --provider anthropic --model claude-haiku-5-5 --key-file ~/anthropic.key
```

It prints how much the model found, what it got wrong, how long it took and what it cost, next to the least that Mirrorial expects. `--words` writes a page on which you compare texts of a model with those of the software without knowing which is which. `--dry-run` shows both without a key. The options are explained at the top of the script.

## Security model

The backend API is protected by an access token.

- **Where the token is.** On first start the backend creates `~/.config/mirrorial/access-token` (mode 600) and prints it in the log. You can also set your own with the `MIRRORIAL_ACCESS_TOKEN` environment variable (at least 16 characters).
- **Remote UI.** Open the remote UI from another device and it asks for the token. The browser does not keep the token. It keeps a key that the mirror derives from it, which opens the remote UI but not what asks for the token again: a backup file with keys, and **System > Add a phone or tablet**. Its fields for the token are no password fields, so that the browser does not offer to save it. One may have saved it at the page of an earlier version: delete that entry, or make a new token.
- **A lost phone or laptop.** It stays logged in, and it cannot be logged out alone. Make a new token (see below), and every device has to log in again.
- **The mirror itself.** Requests from the same machine (the Flutter display on `127.0.0.1`) work without a token. They are only trusted when there is no proxy header and neither `Host` nor `Origin` is a DNS name. Set `MIRRORIAL_TRUST_LOCAL=false` to disable this.
- **Reverse proxy.** A proxy on the same machine is never treated as local, because it adds `X-Forwarded-*` headers, so clients behind it always need the token. If the remote UI is served from a hostname, list it in `MIRRORIAL_ALLOWED_ORIGINS` (comma separated) so the browser may call the API.
- **Lost token.** No logged-in device shows it. Read the file on the Pi, or delete it and restart the backend to generate a new one.
- **Stored keys.** An API key (LLM, routing) is only sent to the endpoint it was entered for. If you change the provider or base URL, enter the key again. The Home Assistant token is never sent to the browser. The UI shows only whether one is stored.
- **Outbound URLs.** LLM, Home Assistant and calendar URLs must be `http(s)`, may not contain credentials, and may not point to link-local/cloud-metadata addresses.
- **Wrong tokens.** After 10 wrong tokens from one address within 5 minutes that address is blocked for a while, even with the right token. A device that is logged in goes on.
- **Errors.** A request that cannot be read (broken JSON, too large) is answered with a short JSON message, never with a stack trace.
- **A display on another device.** It needs the token: build it with `--dart-define=DISPLAY_ACCESS_TOKEN=...` or start it with `MIRRORIAL_ACCESS_TOKEN` set. The token is deliberately not read from `config.json`, which the remote UI can read.

### Environment variables

| Variable | Meaning | Default |
|---|---|---|
| `PORT` | Backend port | `3000` |
| `MIRRORIAL_ACCESS_TOKEN` | Access token (min. 16 characters) | generated, stored in `~/.config/mirrorial/access-token` |
| `MIRRORIAL_TRUST_LOCAL` | `false` = even requests from this machine need the token | `true` |
| `MIRRORIAL_ALLOWED_ORIGINS` | Extra browser origins (comma separated) allowed to call the API, e.g. the host name the remote UI is served from | none |
| `MIRRORIAL_DATA_DIR` | Where secrets, caches and the household file are kept | `~/.config/mirrorial` |
| `MIRRORIAL_CONFIG_PATH` | Location of `config.json` | `config.json` in the project root |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Optional defaults for the direct Google connection | none |

### Time zone

`system.timezone` empty or `auto` means the time zone of the device. The old default `UTC` also means the device's zone on a device that is not set to UTC (write `Etc/UTC` if you really want UTC). Set the zone of the Pi itself (`timedatectl set-timezone Europe/Berlin`): "today" and "tomorrow" in the brief follow it.


## Developer

Mirrorial is developed by **Christoph Seiler | Flaming Battenberg**.
