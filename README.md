<img src="logo.svg" alt="" width="96">

# Mirrorial

Current version: `2.7.0`

Mirrorial is an open source smart mirror. A native Flutter app draws the mirror, a small Node.js backend holds the settings and asks the services, and a page in the browser sets everything up. There is no Chromium on the mirror, so a Raspberry Pi Zero 2 W with 512 MB is enough for it.

Developed by **Christoph Seiler | Flaming Battenberg**.

## Install it on a Raspberry Pi Zero 2 W

You need a Raspberry Pi Zero 2 W or a newer one, a memory card, a screen with HDMI, and a computer to write the card. You do not have to build anything.

**1. Write the card.** Use the [Raspberry Pi Imager](https://www.raspberrypi.com/software/) and choose your Raspberry Pi and **Raspberry Pi OS Lite (64-bit)**, which is under *Raspberry Pi OS (other)*. It has no desktop, because Mirrorial draws on the screen itself. Enter these under *Customisation* in the Imager:

- Hostname: `mirror`
- Your time zone and keyboard
- A user name and a password
- Your Wi-Fi. The Zero 2 W only knows 2.4 GHz
- Remote access: SSH switched on, with password authentication

**2. Start the Raspberry Pi.** Put the card in, connect the screen and then the power. The first start takes a few minutes.

**3. Connect to it.** There are two ways, and the rest is the same for both.

- *Without a keyboard at the mirror (headless).* On your computer, in the same Wi-Fi, open a terminal and type `ssh <user name>@mirror.local`. When the name is not found, take the address that your router shows for it.
- *With a keyboard at the mirror.* Log in on its screen.

**4. Install Mirrorial.**

```bash
VERSION=2.7.0
sudo apt update && sudo apt install -y git
git clone --branch v$VERSION https://github.com/fubl84/Mirrorial.git
cd Mirrorial
./scripts/install_linux.sh --archive https://updates.flamingbattenberg.de/mirrorial/$VERSION/mirrorial-$VERSION-arm64.tar.gz
```

The installer fetches what it needs, sets up the services and restarts the Raspberry Pi at the end. After that the mirror is on the screen, and it comes back by itself after every start. Keep the folder `Mirrorial`, because your settings are in it.

**5. Set it up.** Show the access code of your mirror:

```bash
cat ~/.config/mirrorial/access-token
```

Then open `http://mirror.local:3000` on a phone, tablet or computer in the same Wi-Fi and enter the code. The page lets you choose a PIN, and every other device needs only that one. Your place for the weather, the calendars and the tiles are all set there, and **System** turns the picture when your screen hangs upright.

Later versions come with a button under **System > Version and updates**. Other boards, building it yourself and updating by hand are under [Raspberry Pi and self-hosted deployment](#raspberry-pi-and-self-hosted-deployment).

## What is in it

- Clock, weather, calendar, routes with travel times, the departures of a stop, the bins, the next hours, pollen, UV and air quality, Home Assistant, a check of the house before you leave, and a daily brief for the family
- A settings page in German and English for phones, tablets and computers. It shows the real mirror while you change it
- Calendars by subscription link (iCal, webcal) and CalDAV, or straight from a Google account
- Up to three tiles that take turns at one place
- Notes for the family: write one on the settings page, and it stands on the mirror as handwriting until its time is over
- Notes from outside: phones that you let in write from wherever they are, encrypted, over a small server of your own. Off until you switch it on
- Times of day: in the morning only the tiles you need, at night a dark and quiet mirror. Off until you switch it on
- Undo for the last 20 saves, and a backup file
- Updates at the press of a button, signed by the developer. The mirror tries each one first and goes back by itself when it does not run
- A Christmas mode from 23 to 27 December, with lights at the clock, snow and a winter landscape along the bottom
- Birthdays of the household. Guests bring presents to the clock in the three days before, and on the day the whole mirror celebrates

## Architecture

1. `display_app/` is the Flutter app on the mirror. It reads what to show from the backend and draws it.
2. `backend/` is an Express server. It stores the settings, reads the calendars, asks the weather and travel services, builds the daily brief, and serves the settings page.
3. `remote_ui/` is the settings page, made with React and Vite. The live picture in it is the same Flutter app, built for the browser. `remote_ui/phone/` is the small page on which a phone writes from outside.
4. `relay/` passes the notes of such phones on. It runs on a server on the internet and not on the mirror, and only for those who want it.

`config.json` in the project folder holds the settings of the mirror. Everything else is in `~/.config/mirrorial`, outside the repository.

## The settings page

Open `http://<address of the mirror>:3000` in a browser in the same Wi-Fi. The page starts in the language of the browser, and **System** has the switch.

**The first device** needs the long access code of the mirror once. It is in the log of the first start and in a file on the mirror ([Security model](#security-model)). The page then offers to choose a PIN of at least six digits. You can put that off, and **Home** reminds you of it.

**Every other device** needs only the PIN. Or it scans the code under **System > Add a phone or tablet**. **System > PIN of your family** changes the PIN. If nobody remembers it, press *Forgotten the PIN?* and enter the access code.

| Menu | What is there |
|---|---|
| **Home** | The mirror as it looks now, what needs your attention, a note for the family, and what each tile shows |
| **Mirror** | The live picture. Move, swap and resize the tiles with a finger, the mouse or the arrow keys, add or remove them, and set each one up. Colours, text size, ready-made layouts, **Celebrations** and **Times of day** are here too |
| **Daily brief** | Questions of the mirror, the card now, in the evening and in the morning, why each line is there, your rules, and what may leave the house |
| **People and calendars** | Who lives here, whose calendar is whose, when which bin goes out, the places you go to and the stops near you |
| **Connections** | Every service with its key, and whether it works: Google Routes, OpenRouteService, Aviationstack, Google Calendar, Home Assistant, the weather and the AI |
| **System** | Language, time zone, how the screen hangs, switching off in the evening, restart, version and updates, backup file, earlier settings, notes from outside |

A tile is one thing on the mirror, for example the clock. What takes turns in one tile are **Slides**. The lamps and sensors of Home Assistant are **Smart Home Tiles** inside one tile of the mirror.

**Saving.** A change waits until you press *Save*. Until then the field, the menu and a bar at the bottom say that it is not saved. A change also survives a reload. Five things are stored at once: an answer to a question or a rule, a key, a new calendar with its link, a note for the mirror, and everything about the phones that may write from outside.

**Going back.** *Last changes* at the top of every page shows the last three saves and has *Undo*. **System > Earlier settings** has the last 20.

**Two devices.** When two people change different things, both are kept. When they change the same thing, the page asks which value is right.

### Backup file

**System > Backup file** puts all settings into one file, and loads such a file again. There are two kinds.

- **Without keys.** It has no keys, no passwords and no calendar links. When you load it on the same mirror, the stored ones stay. On another mirror you enter them again, and **Home** says which are missing.
- **With keys and passwords.** Whoever has this file can use your accounts. Keep it like a key to your house. The mirror asks for the PIN or the access code before it makes or loads such a file, also when you are logged in. The name of the file ends with `-with-keys`. When you load it, each key comes back together with the address it belongs to.

The access code, the PIN and the sign-in at Google are in neither of them. Before anything is loaded, the page shows what the file would change. Afterwards you can go back under *Earlier settings*. Keys that the file has replaced do not come back that way.

### Coming from version 1

The first start of version 2 carries all settings over. The old files stay in `before-admin/`, see [Going back to version 1](#going-back-to-version-1).

One setting needs your decision. In version 1 the trains and routes of a work calendar were looked up on the internet. In version 2 nothing of a work calendar leaves the house until you allow it, see [Work calendars](#work-calendars). If you want the delays and routes back, switch on *The AI may read it* at that calendar under **People and calendars**.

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

### Start everything on a Mac

```bash
./scripts/run_mac.sh
```

The first start makes a `config.json` from `configs/config.json.example`. The script stops whatever else uses the ports 3000 and 5173, and then starts:

- the backend on `http://localhost:3000`
- the settings page on `http://localhost:5173`, which passes its questions on to the backend
- the Flutter macOS display app

## Manual component commands

If you want to run parts separately:

### Backend

```bash
cd backend
npm install
npm start
```

### Settings page

```bash
cd remote_ui
npm install
npm run dev
```

The page shows boxes in the place of the live picture until `scripts/build_preview.sh` has built it.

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

## Where the settings are

The settings page writes all of these files. You do not have to touch them. When you change one by hand, the next save on the page keeps your change.

| File | What is in it |
|---|---|
| `config.json` in the project folder | Tiles and layouts, colours, language, services, rules of the daily brief |
| `~/.config/mirrorial/household.json` | People, places, whose calendar is whose, the dates of the bins |
| `~/.config/mirrorial/calendar-sources.json` | The calendars, without their links |
| `~/.config/mirrorial/secrets.json` | Keys, passwords and calendar links (mode 600) |
| `~/.config/mirrorial/notes.json` | The notes that are on the mirror now. They are in no backup file |
| `~/.config/mirrorial/phones.json` | The phones that may write from outside, the address of the relay and the private keys of the mirror (mode 600). In no backup file and in no earlier settings |
| `~/.config/mirrorial/phone-notes.json` | Which notes from outside have come and which answers are still on their way, so that a note does not come twice (mode 600) |
| `~/.config/mirrorial/access-token` | The access token of the settings page (mode 600) |
| `~/.config/mirrorial/pin.json` | A hash of the PIN, not the PIN itself (mode 600) |
| `~/.config/mirrorial/pin-tries` | How many wrong PINs there were, and how long the next try has to wait |
| `~/.config/mirrorial/accounts/google-account.json` | The sign-in at Google |
| `~/.config/mirrorial/history/` | The last 20 states, and the last one of each of seven days before them |
| `~/.config/mirrorial/before-admin/` | The files of version 1 |
| `~/.config/mirrorial/cache/` | What the calendars and services have answered, and what the brief remembers |

At every start the server deletes five files of earlier versions from its cache folder: `context.json`, `daily-brief-debug.json`, `transport-live.json`, `routing.json` and `travel-time-debug.json`. Nothing reads them any more, and they hold titles of calendar events and addresses.

## Raspberry Pi and self-hosted deployment

Support tiers:

- Supported: Raspberry Pi Zero 2 W or newer on Raspberry Pi OS Trixie 64-bit, tested and verified
- Experimental: Raspberry Pi Zero 2 W or newer on Raspberry Pi OS Bookworm 64-bit, not tested recently but expected to work
- Experimental: other Debian-family Linux boards with `apt`, `systemd`, DRM/KMS, and `arm64` or `amd64`

### 1. Build the archive somewhere else

A small mirror cannot build itself. The settings page and the display need more memory for that than a Raspberry Pi Zero 2 W has. So another computer or GitHub builds one archive with the settings page, the live picture and the display, all from one commit.

For a released version on a Raspberry Pi this is done already: its package is on the update server, and [the guide at the top](#install-it-on-a-raspberry-pi-zero-2-w) uses it. Build your own for another commit, for changes of your own, or for a board with `amd64`.

- **On GitHub.** Open the *Actions* tab, run *Archive for the mirror* with `arm64`, and download the `.zip`. You need write access to the repository.
- **On a PC with Flutter.** Run `./scripts/build_archive.sh arm64`. The archive is `dist/mirrorial-<commit>-arm64.tar.gz`.

### 2. Install

On the mirror, in a clone of the repository that stands at the same commit:

```bash
./scripts/install_linux.sh --no-reboot --archive /path/to/the/archive
```

The archive can be the `.tar.gz`, the `.zip` of GitHub, or an address that begins with `https://`. The installer finds out which board it runs on, installs the packages and `flutter-pi`, takes the page and the display from the archive, registers the services and checks whether they answer. It asks nothing.

| Option | |
|---|---|
| `--dry-run` | Only shows the steps |
| `--no-reboot` | Does not restart the device at the end |
| `--profile PROFILE` | `rpi-trixie`, `rpi-bookworm` or `generic-debian-drm` instead of what it finds out |
| `--skip-engine` | Leaves out `flutter-pi` |
| `--skip-health-check` | Leaves out the last check |

Without `--archive` the device builds everything itself. That is for larger boards. On a small one it takes very long or runs out of memory.

### 3. Update

**On the settings page.** Once a day the mirror asks `updates.flamingbattenberg.de` for the newest version. **System > Version and updates** offers it with what is new, and *Install* does the rest:

1. It downloads the package and takes it only when it is the one that the developer has signed.
2. It starts the new backend beside the old one, with a copy of the settings and without a network. The mirror goes on meanwhile.
3. It keeps the settings, changes to the new version and restarts the backend and the display. That is the dark time of about two minutes.
4. It watches both for a minute. When one of them does not answer, draws nothing or ends, the old version and the old settings come back.

A power cut in the middle does no harm: the mirror goes back to the old version at the next start, or stays with the new one when that was confirmed already. A version that somebody does not like can be left again with *Go back*, as long as both versions keep their settings in the same form.

During step 3 and 4 the mirror takes no changes, because the settings of before could still come back. The page keeps what was changed and says so.

The versions lie in `~/.local/share/mirrorial`, each in a folder of its own. The services start the one behind the link `current`, and `register_services.sh` sets that up. A mirror from before version 2.3 needs one update by hand for it. `config.json` stays in the clone of the repository, so do not delete that folder.

**By hand**, to any commit. On the mirror:

```bash
git fetch
git checkout <commit of the archive>
./scripts/update.sh /path/to/the/archive
```

`update.sh` installs the packages of the backend, checks whether the stored settings can be carried over, puts the page and the display in their places, restarts the backend, waits for its answer and then restarts the display. An archive of another commit is refused. Until the restart the mirror goes on as before, whatever fails. From then on the mirror runs the clone, also when it had a version from the settings page. When its backend does not answer, that version comes back, as long as both keep their settings in the same form. Otherwise the script says what to do.

### The scripts

| Script | What it does |
|---|---|
| `install_linux.sh` | Installs everything. `install_pi.sh` and `setup.sh` are its old names |
| `update.sh` | Brings an installed mirror to the commit that is checked out |
| `build_archive.sh` | Builds the archive for a mirror, on a PC or on GitHub |
| `install_archive.sh` | Puts the page and the display of an archive in their places, without a restart |
| `settings-from-before.sh` | Puts back the settings of version 1 |
| `check_health.sh` | Says whether the services run |
| `register_services.sh` | Registers the backend, the display and the updater. It can be run again at any time and does not change the version. When somebody has changed the files of the services by hand, it changes nothing and says where these lines belong |
| `install_deps.sh`, `install_engine.sh`, `build_display.sh`, `setup_swap.sh` | Single steps of the installer |
| `release/` | For the developer, see [Publishing a version](#publishing-a-version) |
| `build_preview.sh` | Builds the live picture of the settings page |
| `run_mac.sh`, `check_display.sh`, `flutterw.sh` | For development |

### Going back to version 1

The first start of version 2 keeps the files of version 1 in `~/.config/mirrorial/before-admin/`. To go back:

1. Run `scripts/settings-from-before.sh` while version 2 is still there. It says from which day the old settings are and asks. Everything that was changed since then is lost: settings, keys, calendars and answers to the brief.
2. Put version 1 back and start it. A version 2 that starts in between carries the settings over again.

The script stops the service `mirror-backend` itself. A backend that somebody started by hand has to be stopped first. The script finds it on port 3000, or on `PORT`, and then changes nothing. When `before-admin/` is deleted, there is nothing to go back to.

## Testing and verification

### Backend

```bash
cd backend
npm test
```

This includes tests over HTTP that start the real app on a free port. They use a data folder and a config file of their own (`MIRRORIAL_DATA_DIR`, `MIRRORIAL_CONFIG_PATH`), so they never touch your settings. Node.js 20 or newer.

### Settings page

```bash
cd remote_ui
npm run lint
npm run build
npm test
```

`npm run build:phone` builds the page for phones outside into `relay/dist/`. A mirror does not need it.

The tests open the page in Chrome or Chromium. They start the real backend with an invented family, so `npm ci` has to run in `backend/` first. The live picture is only tested after `npm run build` and `scripts/build_preview.sh`. `remote_ui/test/helpers/browser.js` says how the same tests run in WebKit, the engine of every browser on iPhone and iPad. `npm run pictures -- <folder>` takes a picture of every page, in both languages and for phone, tablet and computer.

### Relay

```bash
cd relay
npm test
```

This needs Node.js 24 or newer, and `npm ci` in `backend/` and `remote_ui/` before. The tests of the settings page that need a relay are left out on an older Node.js.

### Display and scripts

```bash
./scripts/check_display.sh
node --test scripts/test/
```

### Continuous integration

`.github/workflows/ci.yml` runs all of this on every push to `main`, `master` and `improvement/**` branches and on pull requests, with the page in Chrome and in WebKit. `npm audit` is reported but does not fail the build.

A new kind of tile is described in [MODULE_DEVELOPMENT.md](./MODULE_DEVELOPMENT.md).

## Publishing a version

This is for the developer, on a computer with Flutter. A mirror takes an update only with a signature of a key in `backend/src/updates/trust.js`. As long as there is none, it takes nothing.

**The key, once.** `node scripts/release/make_key.js <path outside the project>` writes the private key and prints the public one. The public one goes into `KEYS` in `trust.js`. The private one never leaves the computer, except for a copy in a safe place. Whoever has it can send an update to every mirror, and without it no mirror takes one any more. For a new key, both stand in `KEYS` until every mirror has a version that knows the new one.

**The number** has three parts. It stands in `backend/package.json`, and `set_version.sh` writes it into all the others.

| Part | Goes up when | Example |
|---|---|---|
| First | the settings get a new form, or something that people use goes away | 2.1.3 becomes 3.0.0 |
| Second | something new comes | 2.1.3 becomes 2.2.0 |
| Third | something is repaired | 2.1.3 becomes 2.1.4 |

**A new setting inside a tile.** *Go back* starts the older version with the settings of now, as long as both have the same `VERSION` in `backend/src/settings/migrate.js`. Look at what the older version does with the new setting: when it would throw it away at the next save, raise `VERSION` too, also when nothing has to be carried over. Then the page offers no way back over this border. If `VERSION` has to stay, the way back must be closed otherwise.

**Each version:**

1. `scripts/release/set_version.sh 2.4.0`
2. Write what is new into `CHANGELOG.md` and `CHANGELOG.de.md`, in words for people at home. The mirror shows both. `node --test scripts/test/` says when something is missing.
3. Commit, and set the tag: `git tag v2.4.0`
4. `scripts/release/build_package.sh arm64` makes `dist/mirrorial-2.4.0-arm64.tar.gz`: a whole Mirrorial, ready to run. The mirror builds and fetches nothing. Without a key in `KEYS` of this commit it refuses.
5. `MIRRORIAL_SIGNING_KEY=<private key> node scripts/release/sign.js` writes `dist/latest.json`. When a version needs a newer Node.js or cannot follow on every older version, change `NEEDS` in this file first.
6. `MIRRORIAL_UPDATES_TARGET=user@host:/path scripts/release/publish.sh --dry-run`, and then without `--dry-run`. An upload key that is locked to this folder with `rrsync` is enough, and then the path is `/`. It checks everything as a mirror does, uploads the package first and `latest.json` last, and reads both back from the outside.

The server needs no program, only a folder that is readable over https. An older version cannot be sent as an update. To take a bad version back, publish the good one with a higher number.

## Project structure

```text
Mirrorial/
├── backend/         # Express API, settings, calendars, services, daily brief
├── display_app/     # Flutter mirror display
├── remote_ui/       # Settings page (React, Vite), and the page for phones outside
├── relay/           # Passes notes from outside on. For a server on the internet, not for the mirror
├── scripts/         # Setup, run, verification, and deployment helpers
├── configs/         # Example configuration files
├── LICENSE          # MIT license
└── README.md        # Project overview
```

## Open source

Mirrorial is open source and released under the [MIT License](./LICENSE).

If you use, modify, or extend it, keep the license terms with the project and review integration credentials carefully before deploying on a public or shared system.

## Connecting calendars

The recommended way is a calendar subscription link. It works with any provider and needs no developer account.

1. In your calendar app, copy the subscription link. Google calls it "Secret address in iCal format". Apple, Outlook and Nextcloud have a link for a published or shared calendar. Links that start with `webcal://` work as they are.
2. In **People and calendars**, press *Add* at the calendars, paste the link and say whose calendar it is. The mirror reads it once before it takes it.
3. Optional: enter your own email addresses in the row of the calendar. Events that you have declined are then hidden.

CalDAV accounts (Nextcloud, iCloud, Fastmail and others) work in the same place with a user name and a password. A Google account can be connected directly under **Connections > Google Calendar**. That needs a client ID of your own: [GOOGLE_AUTH_SETUP.md](./GOOGLE_AUTH_SETUP.md).

Anyone who has a subscription link can read the calendar. The mirror keeps it with the keys. Neither the settings page nor the display gets it back. The page only says from which server the calendar comes.

### Work calendars

A calendar can be marked as *Work calendar*. Next to it is the switch *The AI may read it*. It is off until you turn it on.

While it is off, nothing from this calendar leaves the house:

- The AI does not get its events. It does not get the copy of such an event in another calendar either.
- No map is asked for the way to its appointments.
- No timetable is asked about its trains and flights.

The events are still on the mirror and in the daily brief, with the time and the place from the calendar. What is missing is the time to leave, the delay and the platform. An appointment that is also in a family calendar is looked up as if it were only there.

With the switch on, the calendar is treated like the others. What may leave the house then depends on the choice under **Daily brief**.

Until you have said whose a calendar is, it counts as a work calendar when a word in its name begins with *Arbeit*, *Dienst*, *Büro*, *Praxis*, *Schicht*, *Work*, *Office*, *Job*, *Business* or *Shift*.

## Christmas on the mirror

It comes and goes by itself. **Mirror > Celebrations** on the settings page switches it off, chooses one of two looks (a winter village in the moonlight or paper lanterns), changes the days (a range may go over New Year), and shows it for two minutes on any day. It never covers a word: what reaches into the landscape gets shorter for these days. The settings are `festive.christmas` in `config.json`.

The picture stands still. **Animations** on the same page (`festive.animations`, for Christmas and birthdays) makes snow fall and the lights twinkle. It is also what lets a note write itself. It is off at first: on a Raspberry Pi Zero 2 W the moving picture has hung the graphics chip after some hours, and the mirror restarted or stayed dark. What follows is told with animations. Without them the tree is dark or lit, and the greeting is there at once.

On 24 December the tree stands dark all day. At 18:00 by the clock of the mirror its lamps come on from the bottom to the top, then the star, and "Frohe Weihnachten" (or "Merry Christmas") is written in the free room of the mirror, or above the landscape when there is none. It stays until midnight. A mirror that is switched on later shows it at once. *Show it on the mirror now* plays it on any day. When 24 December is not one of the chosen days, nothing of this happens.

## Birthdays on the mirror

In the three days before a birthday, guests bring presents to the free space beside the time: a mouse walks in with one, a robin carries one by its bow, balloons let one down. The presents stay and become more every day. A line above them says whose birthday it is and in how many days. Without space beside the time they stand in a free room of the mirror, and when there is none the tiles get a little lower. They never cover a word.

On the birthday all presents are there, and "Alles Gute, Mia!" is written in gold in the largest free room. Every tile wears something of its own: a cake with burning candles, a garland, balloons, paper streamers with confetti, gold glitter or a paper plane. Each of them keeps away from the words. When a line gets longer, the decoration beside it goes and comes back where there is room. At every full hour from 7 to 21, and at midnight, a mouse climbs on a present and blows out the candles, three small fireworks go up, and the greeting is written anew. That takes 17 seconds. At midnight the mirror is decorated and the greeting is written first, and the candles are blown out ten seconds later.

The age is on the cake and below the name only when *Show the age on the birthday* is on for that person. Several people share one greeting. When their names would be too small to read, the greetings take turns. On a birthday at Christmas both are on the mirror, and from 18:00 on Christmas Eve the two greetings take turns.

Without **Animations** nobody comes to the presents and nothing happens at the full hour. The presents appear at the same times, and the greeting and the decorations stand still.

It needs the birthday of a person under **People and calendars**, and *The mirror may name this person* there. Somebody who was born on 29 February is celebrated on 1 March in years without that day. When several people have their birthday on one day, the line names all of them.

**Mirror > Celebrations** lists the next birthdays, says who has none entered, and switches the mode off (`festive.birthday.enabled` in `config.json`). *Show it on the mirror now* plays the three days before in two minutes, with the name of whoever is next, or the birthday itself with two of the moments of a full hour. The birthdays in the note of the daily brief have a switch of their own, under **Daily brief**.

## Times of day

In the morning the mirror shows only what you need, by day everything, and at night it is dark and quiet. It is off until you switch it on under **Mirror > Times of day**. Then the page says what is seen at each time, when it begins and how dark the night is, beside the mirror as it looks then. **Home** has a link to it as long as it is in use.

- The morning begins at 05:00 without the calendar and Home Assistant, the day at 11:00 with everything, and the night at 21:30 with the clock and the daily brief at half the light. All of it can be changed. Every tile keeps its place, and Slides leave out a slide that is not seen.
- At night nothing moves, and the mirror draws about one or two pictures a minute. A black screen still glows a little in a dark room. Only switching off is really dark, and you set that in **System**.
- At Christmas and on a birthday the night begins at midnight, so nobody misses the evening. After that nothing festive is there until the morning.
- *Show this for one hour* shows one of the times at once, for example the night during a film. It ends by itself, and any phone can end it earlier.
- A Raspberry Pi has no clock of its own. Until it has the time from the internet, the mirror shows everything.

The settings are `scenes` in `config.json`, and `seen` at each tile.

## Notes on the mirror

Somebody writes a note under **Write on the mirror** on **Home**, and it stands on the mirror as handwriting, with the name and in the colour of whoever wrote it. It is there at once and needs no *Save*. A person whose name may not be on the mirror can write too, and the note then has no name.

- A note has up to 140 letters and five signs: a heart, a smile, a sun, a star and a cup of coffee. Pictures from a phone become the closest one of them, or are left out.
- It stays for 30 minutes, two hours, until midnight or until 20:00 on the next day. The page says when that is, and *Take away* ends it earlier.
- The newest note is large, and the one before it small, where there is room for both. More of them take turns. There can be 20.
- The tile **Notes** has to be on the mirror. **Home** offers a place while there is none. Without a note nothing is seen of it, and Slides leave it out.
- With **Animations** under **Mirror > Celebrations** a note can write itself, letter by letter, once and in at most three seconds. Then nothing moves any more. Without them it stands there at once, and so it does at night.
- A note survives a restart and an update. It is in no backup file and in no earlier settings.

### Notes from outside

A phone that is not at home can write a note too, and it is one of the same list. The phone needs no app, only a page that stays on its Home Screen. This is off until you switch it on under **System > Notes from outside**, and until then the mirror opens no connection for it.

1. The notes pass through a relay, a small server of your own on the internet, or one of somebody you trust. The page leads you through it: you rent a small server with Ubuntu 24.04 or Debian 13, let an internet name point at it, and run one command there that the page has ready for you. At its end the command shows an address like `https://notes.example.org/#word`, and you enter that on the page. If somebody has given you such an address, you can start with it. [relay/README.md](./relay/README.md) has the details, also for a server that already does other things.
2. **Add** asks whose phone it is and for the PIN, and shows a code. Scan it with the camera of the phone. On an iPhone or iPad the page first goes to the Home Screen, because only there it keeps its key.
3. The phone shows a number with six digits. Compare it with the one on the settings page and press *Yes, let it in*.

- The phone can write notes, take its own ones away and see since when they are on the mirror. It can do nothing else. It does not see the notes of others, and it cannot open the settings page.
- One phone can write ten notes in an hour, and all together 30. A phone that is removed is out at once, also with what still waits at the relay.
- Is the mirror off, the note waits at the relay until its time is over.
- *New address* gives the mirror new keys. Then every phone has to be added again.
- When you switch it off or take another relay, the relay of before deletes everything that it has about this mirror, also notes that still wait there. If it does not confirm that, the page says so, and the relay deletes it by itself after 90 days. After switching off, the list of phones stays on the mirror, and they can write again when you switch it on.

The words are encrypted on the phone and opened on the mirror (HPKE, RFC 9180), and each phone signs with a key of its own. The relay sees the internet addresses of the mirror and the phones, when somebody writes, from which phone and until when, but not the words. Whoever runs the relay also gives out the page on which you write, and could change it. **So send no passwords this way.**

The handwriting is [Caveat](https://github.com/googlefonts/caveat), and the signs are from [Noto Emoji](https://github.com/googlefonts/noto-emoji), both under the SIL Open Font License. `scripts/make_note_fonts.py` cuts them down to what the notes need.

## The next hours

The tile **Hours ahead** shows the weather and the events of the next hours on one time line. There is nothing to set.

- **How many hours.** The width decides: 4 in the smallest tile, up to 12 in a wide one. With large text one column stands for two or three hours. It then shows the temperature at its beginning, the worst weather in it and the highest chance of rain.
- **Rain.** The chance only stands there from 50 percent.
- **Events.** They are those of the calendar tile, without the ones that last all day. A line that fades out goes on before or after these hours. What has no room is counted, for example "+2 more".
- **The place** is that of the first weather tile, first upright and then sideways. When there are weather tiles for several places, its name stands above the hours. Without a weather tile there are only the events.
- **OpenWeatherMap** gives the weather in steps of three hours, so the hours in between are estimated. Open-Meteo knows each hour.

## Pollen, UV and air

The tile **Pollen, UV and air** says in the morning what is raised today, for example "Birch pollen high", "UV 7 around 13:00" or "Air poor". When nothing is, one quiet line says so.

- **What you choose.** Which kinds of pollen matter to you (alder, birch, grass, mugwort, ragweed and olive), and whether you want UV and the air quality.
- **The place** is that of the first weather tile, first upright and then sideways. Without a weather tile there is no place, and the tile says so. The name of the place is not shown.
- **What counts as raised.** Pollen from *moderate* on, as the mean of the whole day, with the thresholds of MeteoSwiss, and for olives those of the Spanish network REA. UV from 3 on, where the WHO begins to advise protection. The air from *poor* on in the European Air Quality Index. *Moderate* is grey, and everything above is amber. All the numbers and where they are from stand in [`backend/src/air/levels.js`](backend/src/air/levels.js).
- **The time of day.** UV and air only count for the hours that are left today, so in the evening the sun is no longer mentioned.
- **Outside Europe** nobody forecasts the pollen, so the tile only shows UV and air there.
- **The answers** are a forecast and no measurement at your door. Each place is asked for every two hours. When the last answer is older than six hours, the tile says from when it is, and after a day it shows none.

The **daily brief** says in its dim note what is *high* or worse, until 17:00 and only when this tile is on the mirror. Any other note goes first.

## Departures

The tile **Departures** shows which buses, trams and trains leave next from one stop. For a second stop, put a second tile on the mirror.

- **The stop.** Search it by its name, or choose one near your home. All its platforms count, and both directions.
- **The walk.** Say how many minutes it takes to get there. The first departure that you can still reach stands out, and what you cannot reach any more is dim or gone. With 0 every departure counts.
- **Lines.** All of them, or only some lines and directions. You choose from what leaves there now or on the morning of the next working day. A line that only runs at night can be chosen at night.
- **Times.** "in 7 min", and from an hour on the time of day. A delay is shown when there is live data. A time without it is the one of the timetable and says so. What is cancelled stays there and says so too.
- **Between two answers** the mirror counts down by its own clock. When the last answer is older than 15 minutes, the tile says from when it is.

The times come from [Transitous](https://transitous.org/), which is free, needs no key and is run by volunteers. So each stop is asked for at most every five minutes, and only while a mirror or the live picture shows the tile. How complete the times are depends on the region.

## House check

The tile **House check** says what is still open, unlocked or on, for whoever leaves the house. It needs Home Assistant, uses the same connection as the Smart Home Tiles, and only looks. It never switches anything.

- **What it checks.** Tick whole groups, such as all windows, doors, locks or lights, and take single ones out again. The stove socket and other single devices come from the search. Each thing can have its own name on the mirror. A window that you add to Home Assistant later is not ticked by itself. The group then says "8 of 9".
- **When everything is in order** there is one quiet line. It names only what is checked. With only the windows ticked it says "Windows closed" and nothing about the lights.
- **Otherwise** the open points are listed, the most important first: smoke, gas and water, then what is not locked, then what is open, then what does not answer, then what is on. When there is little room, the lights become one line, for example "5 lights on". What still has no room is counted.
- **What does not answer is never in order.** That counts for a sensor that is unavailable, for one that was deleted in Home Assistant, and for a state that the mirror does not know. While the connection is lost, the tile says that and shows no old values. When the network goes away without a sign, this can take up to a minute.

Two things the mirror cannot know. A sensor with an empty battery counts as in order until Home Assistant itself says that it is unavailable. How long that takes depends on the sensor. And a group that you have made in Home Assistant hides a member that does not answer, so tick the single sensors and not only the group. The tile helps you to remember. It is no alarm system.

## The bins

The tile **Bins** shows on which day which bin is collected. The daily brief says from 17:00 the evening before what has to go out, for example "Restmüll und Papier rausstellen", also when the tile is not on the mirror. Both take the dates from the card **Bins** under **People and calendars**. There are two ways, and one family can use both.

- **A calendar link.** Many waste companies have one, often called iCal or ICS. *Add a calendar link* on the card adds it. For a calendar that is on the mirror already, choose *Nobody, just for information* and then *Bins*.
- **By hand.** Enter the name of the bin, one day on which it is collected, and every how many weeks. For a single date, such as the Christmas trees in January, choose *Only once*. When a single date moves, for example because of a public holiday, press *This date moves* and choose the new day, or say that there is no collection.

A bin that is in the calendar and entered by hand is shown once on that day, and the calendar counts. The colour comes from the name, and a bin entered by hand can have another one.

Dates entered by hand are not in the calendar tile, and an AI never gets them. The tile knows them for the next eight weeks. A calendar link is read for the next two weeks, so its later dates come onto the tile when their time is near.

## The daily brief

The brief shows at most three lines and one dim note. Each line is one calendar event that somebody has to act on: a single appointment, a clash, a pick-up that nobody is free for, a journey, the bins. What repeats every week is routine and stays silent until something about it changes. When there is nothing to say, the next event within six days takes the place of a line. Without one the mirror shows no card at all, and Slides skip it.

Everything on it comes from the calendars, from an answer of the family, or from a live source whose answer is still fresh. Mirrorial does not guess. Whose event it is, where it takes place and whether it is a journey is only said when the calendar, its owner or a rule says so. A time to leave appears only when the address was found with street and number, and an exact minute only with live data. A line disappears when it is over, and a delay or a countdown when it is too old. The display asks for the card once a minute. When the backend does not answer, it keeps the last lines for up to two hours, but not past midnight, and the note for five minutes.

The card is built after every calendar sync and answered from memory, so a slow or missing source never delays it. After a restart without a network the last known calendar is shown, and when the calendars have not been read for six hours, or one of them never, the note says so.

**Who an event is about.** Say under **People and calendars** whose calendar is whose. In a calendar of everybody a name in the title counts. An event in a calendar of nobody stays without a name. When an answer would change the card, the page **Daily brief** asks for it, and the menu shows how many questions are open. One tap answers, and every answer can be undone. A person can have other names in the calendar, with commas between them: with "Jonas, Joni" both name him, and the mirror prints the first. Words like *Physio* and the e-mail addresses of a person work in the same way.

**Plans.** An event with the status "tentative" in the calendar, or with a rule that says so, gets "(not fixed yet)" behind its title. It clashes with nothing, has no time to leave, is not looked up outside, and nobody is said to be away because of it. An invitation that somebody has not answered yet is no such plan, and neither is a title that only sounds like one.

**Rules.** An answer or a rule applies to one event, to a series, or to words in the title. It can name the people, say that something is not fixed yet, hide or pin an event, give a place, things to take along or a means of travel. It can also hold one sentence of your own with up to 50 characters, which the mirror shows word for word on the line of the event. Things from a rule and things from the notes of the event are shown together. The word lists of version 1 (always show, never show, routine) and the keywords in a profile are read as rules as well. A rule of version 1 may hold free text that was written for an AI. Only a short list of things and a reminder that was always to be shown go to the mirror. The rest is kept with the rule, and the list of rules shows it. *Your rules* on the page **Daily brief** shows where each one comes from and when it applies next, and changes, switches off or deletes it.

**Why is this here?** The page draws the card as the mirror shows it now, this evening, tomorrow morning or at any other time. For each line it says what it rests on, and for every other event of today and tomorrow why it is not shown. *Something is wrong* corrects an event with the same form as a question.

### What is asked outside

*What may leave the house* on the page **Daily brief** has four choices. They count for the maps and timetables as well, also without an AI. *Titles only* is the choice of a new mirror.

| Question | Asked at | Asked with |
|---|---|---|
| Weather, official warnings, holidays | Open-Meteo or OpenWeatherMap, Bright Sky (DWD), OpenHolidays. The position of the home is rounded to about a kilometre | every choice |
| Pollen, UV and air quality, only while the tile **Pollen, UV and air** is on a mirror | Open-Meteo, with the position of the weather tile, rounded to about a kilometre | every choice, also *Nothing*. Take the tile off the mirror when you do not want that |
| The town of a weather tile, when you look for it | Open-Meteo, with the name as you typed it | every choice |
| A route that you put on the mirror yourself, in the tile **Routes** | Google Routes or openrouteservice, with your key | every choice, also *Nothing*. Take the route off the mirror when you do not want that |
| What leaves at the stop of the tile **Departures** | Transitous, with the position of the stop | every choice, also *Nothing*. Take the tile off the mirror when you do not want that |
| A stop, when you look for it by its name | Transitous, with the name as you typed it. For nearer hits first it gets the position of the home, rounded to about ten kilometres | every choice. With *Nothing* without the home |
| The stops near the home, when you choose one | Transitous, with a box around the home. Its position is rounded to about a kilometre | all but *Nothing* |
| Where an address of the home, a member or a place is, when you save it or look for it | Open-Meteo and Transitous, with the address as you typed it | all but *Nothing* |
| The route to the home or to a place of yours | Transitous, or Google Routes and openrouteservice with your key | all but *Nothing* |
| Trains and flights by their number, and their stations | Transitous, or Aviationstack with your key | *Titles only*, *Everything in an event* |
| Addresses in calendar events, and the route there | the same as for your own places | *Everything in an event* |

A [work calendar](#work-calendars) is left out of the last three until you allow it. Titles, notes and names are not sent to any of these services. The update server is asked once a day with the version of the mirror and the type of its processor, until you switch that off under **System**. A request names Mirrorial, its version and the address of this project, because Transitous wants to know who asks.

The data comes from [Open-Meteo](https://open-meteo.com/), for pollen, UV and air with the forecasts of the [Copernicus Atmosphere Monitoring Service](https://atmosphere.copernicus.eu/) (CAMS ENSEMBLE), the [Deutscher Wetterdienst](https://www.dwd.de/) by way of [Bright Sky](https://brightsky.dev/), the [OpenHolidays API](https://www.openholidaysapi.org/), [Transitous](https://transitous.org/sources/) and, with your key, Google Maps, [openrouteservice.org by HeiGIT](https://openrouteservice.org/), [aviationstack](https://aviationstack.com/) and OpenWeatherMap.

### What a language model may read

This part is optional: without a model, or while it does not answer, the card is complete. If you switch it on (**Daily brief > AI and privacy**), it reads the events of the next eight days for what software cannot find: things to take along ("Bitte Regenkleidung einpacken"), an earlier time to meet, and whether it takes place outside. It also guesses who has to go. That guess only comes first when the page asks you, and never reaches the mirror.

The model never writes for the mirror. It copies words, and only words that stand in the event and really ask for a thing or name a meeting time are used, as the calendar has them. It has no say in which lines appear.

| What may leave the house | What the model gets to read |
|---|---|
| *Everything in an event* | Title, notes and place of an event |
| *Titles only* | Only the title of an event in a calendar of everybody that names nobody of the household |
| *Only your own places* | Nothing |
| *Nothing* | Nothing |

A model that runs on this device, or on a computer whose address ends with `.local`, reads title, notes and place of an event. Only with *Only your own places* it reads nothing either.

With every choice:

- A [work calendar](#work-calendars) is not read until you allow it. Calendars that are only information are never read.
- The members are called M1, M2 and so on, wherever their names or nicknames stand, also inside a longer word. People named with Frau, Herr, Familie, Dr., Mr and the like are called P1, P2 and so on.
- Mail addresses, links, phone numbers, booking codes, passwords and numbers with five or more digits are cut out.
- **Not covered:** the name of somebody else without such a word in front ("Party bei Karl", "Tante Rosi"), "Fr Kaiser" without a full stop (Fr is also Friday), a name of three letters that is glued to the end of an unusual word ("omamia"), and what a sentence says about your life. If that is too much, switch the model off or run one on this device.

An event is read once. What was found is kept in `cache/brief-readings.json` on the device (mode 600), so a restart asks nothing again. After an error the model is asked again after 15 minutes, then after an hour, then once a day. **Connections** says whether the model answers and what went wrong last.

### Choosing an AI provider

Under **Connections > AI** pick OpenAI, Anthropic, Google or *Your own server*. That is anything that speaks the OpenAI chat protocol, for example Ollama or LM Studio, and needs its address. The list of models has the current ones, and you can type any other. The mirror tests a new key with one tiny request before it stores it, and *Test now* does the same later. The row says in plain words what is wrong, for example a wrong key, an unknown model or an account without credit.

Mirrorial asks each provider for schema-checked JSON when it supports it and falls back to plain JSON when it does not (for example with older models or small local models).

Whether a model reads well enough can be tried with your own key. All events in this trial are invented:

```bash
node backend/scripts/briefTrial.js --read --provider anthropic --model claude-haiku-5-5 --key-file ~/anthropic.key
```

It prints how much the model found, what it got wrong, how long it took and what it cost, next to the least that Mirrorial expects. `--words` writes a page on which you compare texts of a model with those of the software without knowing which is which. `--dry-run` shows both without a key. The options are explained at the top of the script.

## Security model

The backend API is protected by an access token. The settings page calls it the access code, and people at home use a PIN in its place.

- **Where the token is.** On first start the backend creates `~/.config/mirrorial/access-token` (mode 600) and prints it in the log. You can also set your own with the `MIRRORIAL_ACCESS_TOKEN` environment variable (at least 16 characters).
- **The PIN.** A family chooses it on the page. It opens the login of a new device, a backup file with keys, **System > Add a phone or tablet**, and a change of the PIN. The access token still works in the same fields. The first PIN needs the access token, so nobody in the Wi-Fi can choose one before you. Easy ones like `123456` and birthdays from **People and calendars** are refused. The API takes the PIN only in these places and never as a token.
- **Wrong PINs.** After five wrong ones in a row the next try waits 15 minutes, then 30, then 1, 2, 4, 8 and 24 hours. The access token works all the time and ends the wait. Devices that are logged in are counted apart from all others, so a stranger in the Wi-Fi cannot lock you out. Such a person can only make new devices wait, and **System > Add a phone or tablet** brings those in all the same. A restart, a power cut or a wrong clock gives no new tries.
- **Where the PIN is.** The mirror keeps a slow salted hash of it in `~/.config/mirrorial/pin.json`. It is in no backup file and in no earlier state. To remove the PIN, delete that file.
- **Settings page.** The browser keeps neither the PIN nor the token. It keeps a key that the mirror derives from the token, which opens the page but not what asks for the PIN. The fields for the PIN and the token are no password fields, so that the browser does not offer to save them. One may have saved it at the page of an earlier version: delete that entry, or make a new token.
- **A lost phone or laptop.** It stays logged in, and it cannot be logged out alone. Make a new token (see below), and every device has to log in again. The PIN stays the same, so change it too if somebody could know it.
- **The mirror itself.** Requests from the same machine (the Flutter display on `127.0.0.1`) work without a token. They are only trusted when there is no proxy header and neither `Host` nor `Origin` is a DNS name. Set `MIRRORIAL_TRUST_LOCAL=false` to disable this.
- **Reverse proxy.** A proxy on the same machine is never treated as local, because it adds `X-Forwarded-*` headers, so clients behind it always need the token. If the settings page is served from a hostname, list it in `MIRRORIAL_ALLOWED_ORIGINS` (comma separated) so the browser may call the API.
- **Lost token.** No device shows it. Read the file on the Pi, or delete it and restart the backend to generate a new one.
- **Stored keys.** The backend never sends a key, a password or a calendar link to the browser. The page only shows that one is stored and for which server. Each one goes only to the address it was entered for. With another address you enter it again. The one way out is a backup file *With keys and passwords*, which needs the PIN or the access token once more.
- **Phones outside.** They reach only the relay, and never this API. The mirror asks the relay and checks everything again that comes from there: the signature, that it is new, its end and the clock. A phone is let in with a code that is good for ten minutes and one phone, and only after somebody at home has compared its number. Details are under [Notes from outside](#notes-from-outside).
- **Removed keys.** Files that the mirror has put aside can still hold a removed key. The page says so when you remove one, and **System > Old copies** deletes them.
- **Outbound URLs.** LLM, Home Assistant and calendar URLs must be `http(s)`, may not contain credentials, and may not point to link-local/cloud-metadata addresses.
- **Wrong tokens.** After 10 wrong tokens from one address within 5 minutes the token is blocked for that address for a while, even the right one. A device that is logged in goes on, and the PIN works.
- **Errors.** A request that cannot be read (broken JSON, too large) is answered with a short JSON message, never with a stack trace.
- **A display on another device.** It needs the token: build it with `--dart-define=DISPLAY_ACCESS_TOKEN=...` or start it with `MIRRORIAL_ACCESS_TOKEN` set. The token is deliberately not read from `config.json`, which the settings page can read.

### Environment variables

| Variable | Meaning | Default |
|---|---|---|
| `PORT` | Backend port | `3000` |
| `MIRRORIAL_ACCESS_TOKEN` | Access token (min. 16 characters) | generated, stored in `~/.config/mirrorial/access-token` |
| `MIRRORIAL_TRUST_LOCAL` | `false` = even requests from this machine need the token | `true` |
| `MIRRORIAL_ALLOWED_ORIGINS` | Extra browser origins (comma separated) allowed to call the API, e.g. the host name the settings page is served from | none |
| `MIRRORIAL_DATA_DIR` | Where everything but `config.json` is kept | `~/.config/mirrorial` |
| `MIRRORIAL_CONFIG_PATH` | Location of `config.json`. The service names it | `config.json` in the project root |
| `MIRRORIAL_APPS_DIR` | Where the versions from updates lie | `~/.local/share/mirrorial` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Optional defaults for the direct Google connection | none |

On an installed mirror they belong into a file of their own, which no update touches:

```bash
sudo systemctl edit mirror-backend
```

```ini
[Service]
Environment=PORT=8080
```

`sudo systemctl restart mirror-backend` makes them count. The updater takes them from there too. It cannot see variables from an `EnvironmentFile=`, so with one of those the page offers no updates.

### Time zone

**System > Time zone** is on *Automatic* at first. That is the time zone of the device (`system.timezone` is empty or `auto`). The old default `UTC` also means the device's zone on a device that is not set to UTC (write `Etc/UTC` if you really want UTC). Set the zone of the Pi itself (`timedatectl set-timezone Europe/Berlin`): "today" and "tomorrow" in the brief follow it.

## Developer

Mirrorial is developed by **Christoph Seiler | Flaming Battenberg**.
