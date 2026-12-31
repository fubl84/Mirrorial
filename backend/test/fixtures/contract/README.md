# The contract of the new admin

What backend, page and display agreed on, shown with one invented family. Tests on both sides read these files, and `backend/test/contract.test.js` keeps them true. A change here is a change for everybody: change the file, the test and this text together, and say so in your report.

| File | What it is |
|---|---|
| `before.json` | `{ config, household, sources, secrets, calendarCache }`: the five files of a mirror of today, as today's backend writes them |
| `after.json` | the same five files in version 2, as they lie on the mirror. A backend that starts with them answers `settings.json` |
| `settings.json` | the answer of `GET /api/settings` for `after.json` |
| `display.json` | what `forDisplay` makes of `settings.json` |
| `state.json` | one answer of `GET /api/state` |
| `scenes.json` | which time of day the display shows, and when. Read by the tests of the display. `starts` as in the settings, `now` with the minutes that are left |
| `answers.json` | short examples of the other routes that page and backend are built against at the same time |
| `weather.json` | the same for `GET /api/display/weather`. Played by `backend/test/httpWeather.test.js`, and read by the tests of the display |
| `air.json` | the same for pollen, UV and air. Played by `backend/test/httpAir.test.js`, and read by the tests of the display. Its clock stands at 18 April 2026, 07:02 in Berlin, when the birches flower |
| `departures.json` | the same for the departures and for what the page asks to choose a stop and its lines. Played by `backend/test/httpDepartures.test.js`, and read by the tests of the display |
| `notes.json` | one note from sending to taking away, for the page and for the display. Played by `backend/test/httpNotes.test.js`, and read by the tests of the display |
| `backup.json`, `calendars.json` | examples of the routes for the backup file and for adding a calendar. A text in `<>` stands for something long. `backend/test/contractAnswers.test.js` plays them |

Everything secret in the files begins with `geheim-`. A test for leaks searches an answer for this word. The clock of the family stands at 18 March 2026, 07:02 in Berlin.

## Settings

**All settings are one tree.** The `value` of a section is cut out of it and keeps its place, so a setting has the same path in the file, in the section and in `homes.js`. No path is in two sections. A page can lay all values over each other, work on one tree and cut the sections out again for the save.

| Root of the tree | File |
|---|---|
| `system`, `theme`, `festive`, `scenes`, `services`, `modules`, `layouts` | `config.json` |
| `household` | `household.json` |
| `sources` | the list in `calendar-sources.json` |

- Every key is always there. A save sends the whole `value` of each section that it changes. A key that is missing or unknown is an error, not a gap.
- `revision` is `sha256(JSON.stringify(value with sorted keys))` in hex, the first 16 characters. Lists keep their order. The page only sends it back.
- `system.timezone` is `''` for "as the mirror". The old `UTC` means the same (`time/zone.js`) and becomes `''`. Somebody who wants UTC has `Etc/UTC`.
- `system.updates.daily` says whether the mirror asks for updates by itself. It is on until somebody switches it off. A file from before version 2.3 does not have it. The display gets nothing of it, so it does not change `shown`.
- `gridLayouts`, `gridLayout`, `shown`, `festive.tryOut` and `scenes.now` are written for the display. They are in no section and are never read back.

**Modules.**
- `modules[id].config` has only what the type has in `moduleTypes[type].config`, which is also what a new part starts with. A type that the backend does not know keeps its config as it is.
- A place in `layouts` always names a module. A module may stand in no place: it is set up, but not on the mirror.
- `modules[id].seen` is `{ morning, day, night }`: at which times of day the part is seen. A new one has the `seen` of its type in `moduleTypes`. `module_rotator` has none, it is seen when one of its pages is.
- The pages of a part that takes turns are modules too. There are at most three, and none of them takes turns itself.
- Weather: `location` is the name of the place, `displayName` the name on the mirror. `''` means the town of `location`, which is the text before the first comma. `lat` and `lon` are both numbers or both `null`. With `null` the place is only a text and is looked up.
- Departures: `stop` is `{ name, town, lat, lon }`. A `name` of `''` stands for no stop, and then `lat` and `lon` are `null`. There is no id, because the ids of stops change with every timetable. In `lines` is `{ id, to }` for each chosen line: `id` is its name, `to` the ends in the chosen directions. `[]` in `to` is every direction, and `[]` in `lines` is every line.
- Air: `pollen` has a switch for each kind, `uv` and `air` one each. All are on at first. There is no place in it, because it is the one of the weather part.
- House check: `things` is `[{ entityId, name }]`, at most 200. `name` is `''` for the one from Home Assistant. What a thing is does not stand there, because Home Assistant says it. The form offers all windows with one press, but it stores each of them by itself: one that is gone from Home Assistant is then still missed.
- `size` is what a new part gets, `smallest` where the handle stops. Both are in cells of the grid, 24 x 48 upright and 30 x 20 sideways. They are help for the page and no rule: an older part may be smaller, and the backend does not refuse it. The smallest ones were drawn with the real display.

**Times of day.** `scenes` is `{ enabled, starts: { morning, day, night }, nightLight }`. There are always these three. `nightLight` is 70, 50 or 30 percent.
- It is the time that began last. No end is stored, so there is no gap and no overlap. Each begins after the one before it, counted from the morning, so `night` can be after midnight. Another order is refused with `out_of_range` at `/scenes/starts/<time>`.
- `after.json` is from before and knows none of it. Then they are switched off, and `forDisplay` gives the display the same as before.

**Calendars.**
- The number of a calendar is `<source>` for a link and `<source>:<hash>` for a calendar of a CalDAV account. The hash is `sha256(path)` in hex, the first 8 characters. The path is `new URL(href, link of the account).pathname`, as the server writes it. Google calendars keep their number.
- `services.calendars.colors[number]` is the colour. A colour at `<source>` of a CalDAV account counts for each of its calendars that has none. The list of all calendars with their names is `GET /api/calendars`, as today with the new numbers.
- A link is a password. It stands in no number, no name (a calendar without a name is called like its host), no `htmlLink`, and in no `id` of an entry. Today it stands in all four, the last one for entries without a `UID`.

**Bins.** `household.bins` are the dates of a waste company that has no calendar. They belong to the household and not to a part, so the brief reminds of them without a part, and two parts show the same.
- A bin is `{ id, name, color, first, everyWeeks, moved }`. `first` is the first collection, and `everyWeeks` (1 to 8) says how many weeks lie between two of them. With `everyWeeks: 0` there is only the one on `first`, and `moved` does not count. `color` is `''` for the usual colour of its name.
- `moved` is `[{ from, to }]`: the collection of `from` is on the day `to`. `to: ''` means that it is cancelled. A `from` that is no collection, because `first` has changed since then, does not count.
- `backend/src/settings/bins.mjs` works out the dates, for the backend and for the page. A file without `bins` has none.
- A calendar can name the dates as well: `calendarRoles[number]` is then `{ role: 'info', info: 'bins' }`. The same bin on the same day is shown once.

## Secrets

`secrets.json` is `{ version: 2, secrets: { [name]: { value, address, user } } }`, all three texts, `''` when there is none. A name that is not there is not stored.

- `address` belongs to `homeAssistant`, `routes.openrouteservice` (`''` is the public server), `ai.custom` and `calendar.<source>`. For a calendar the `address` is the link, `user` and `value` are the login.
- `GET /api/settings` says `false` or `{ host, user }` for each name of section 12 of the design and for each calendar source. `host` is the whole address, for a calendar only the host.
- An `address` without `http://` or `https://` gets it: `http` for a thing at home (a name without a dot, `.local`, a number, a port), else `https`.
- `PUT /api/secrets/:name` with a new `address` and no `value` is refused with `key_missing`. `value: ''` says that the new address needs no key.
- PUT and DELETE answer `{ secrets: { [name]: false | { host, user } } }`, so the page can lay it over what it has.

## Updates

`GET /api/updates` answers all that the page shows of versions, and each of the three buttons below answers the same:

```json
{ "version": "2.3.0", "news": [{ "version": "2.3.0", "date": "2026-12-30", "de": [{ "title": "", "text": "" }], "en": [{ "title": "", "text": "" }] }],
  "askedAt": "2027-01-10T11:00:00.000Z", "problem": null,
  "offer": { "version": "2.4.0", "releasedAt": "2027-01-10T10:00:00Z", "size": 25600000, "news": [] }, "hindrance": null,
  "job": { "kind": "update", "from": "2.3.0", "to": "2.4.0", "phase": "loading", "share": 0.4, "startedAt": "2027-01-10T11:01:00.000Z", "endedAt": null, "code": null },
  "before": { "version": "2.2.0" } }
```

- `news` is about the version that runs. `offer.news` has every version between that one and the offer, the newest first. `askedAt`, `offer`, `job` and `before` can be `null`.
- `askedAt` is when the last answer came that counts. `problem` is why the question after it brought nothing: `network`, `not_signed` or `unreadable`. A server that answers with 4xx or 5xx was reached, so that is `unreadable`. It changes neither `askedAt` nor the offer. Only `not_signed` can also come without a question: after an update that does not know the key of the last answer any more, and then there is no offer. An older version than the one that is known already takes no offer away.
- `hindrance` is why this mirror cannot take the offer, and `null` without one: `not_set_up`, `no_package`, `needs_node`, `needs_version` or `no_room`. `offer.size` is `null` with `no_package`.
- `job` is the update that is under way or the last one, also after a restart. One that nobody works on any more has `failed` with `cut_off`. `kind` is `update` or `back`. `phase` goes through `waiting`, `loading`, `checking`, `trying`, `changing`, `watching` and ends with `done` or `failed`. `back` has no `loading` and no `checking`. `share` is a number only while it is `loading`. `startedAt` is another one for each job and does not change during it. In `changing` the backend is away for a while. At the end `endedAt` is set, and `version` is `to` after `done` and `from` after `failed`.
- `code` of a job that has `failed`: `network`, `damaged`, `not_signed`, `no_room`, `no_offer`, `not_set_up`, `trial_failed`, `backend_failed`, `display_failed`, `cut_off` or `failed`. In every case the mirror runs with the version and the settings that it had.
- `before` is the version to go back to. It is there only when it can read the settings of now.

**What is saved during an update.** From `changing` on until it is decided the settings of before can still come back. So everything that is stored is refused with 503 and the code `updating`, and can be sent again after some minutes: settings, keys, the PIN, calendars, answers to the brief, Google, the backup file, an earlier state, and "show it now". Reading, the login, tests, these three buttons and what the display sends go on.

| Route | Answer |
|---|---|
| `POST /api/updates/ask` | 200 within a minute, also when the server is silent |
| `POST /api/updates/install` with `{ version }` | 202, 409 `no_offer`, 409 `busy`, or 400 with the hindrance as `code` |
| `POST /api/updates/back` | 202, 409 `no_offer`, 409 `busy` or 400 `not_set_up` |

## The login

A person types the PIN of the family or the access code of the mirror. A device keeps neither of them. It keeps a key that the mirror makes from the access code (`deviceKeyOf` in `security/access.js`), so somebody who finds a device that is logged in cannot read them there. The key is never made from the PIN, because six digits could be guessed from it. Scripts and a display on another device go on with the access code. It and the key are sent as `Authorization: Bearer ...`. The PIN is not taken there.

- The key opens every route. Only where a `code` is asked for in the body, it does not count. **`code` is always the PIN or the access code**: at the login, for a new device, for the PIN itself, and for the backup file with keys.
- `GET /api/security/status` answers `{ authenticated, method, authRequired, hasPin }`, also to a stranger. `method` is `token` for the access code, `device` for the key, `local` for the mirror itself, otherwise `null`. For `token` and `device` the answer has `deviceKey` too. It is the same key each time, so a device that has lost the answer asks again. A device that still keeps the access code gets its key like this.
- `POST /api/security/login` with `{ code }` answers `{ deviceKey }`. It is the one of these routes that needs no login.
- `POST /api/security/device-key` with `{ code }` answers `{ deviceKey }`, for the picture that a new phone scans.
- `POST /api/security/pin` with `{ code, pin }` answers `{ hasPin: true }`. It is for the first PIN and for another one. A PIN has 6 to 12 digits, and spaces are left out. 422 is `pin_short`, `pin_long`, `pin_digits`, `pin_simple` or `pin_birthday`.
- The mirror stores nothing for the key. Another access code makes another key, so all devices have to log in again, and the PIN stays. One device alone cannot be logged out.
- The address in the picture is `<mirror>/#access=<key>`. The page also takes the access code there.

**A `code` that is refused.** Never 401, because that means that the login has ended.

| Status, `code` | Meaning |
|---|---|
| 403 `code_wrong` | Wrong. For six to twelve digits the answer has `triesLeft`, and `waitSeconds` when it was the last one |
| 403 `code_short` | Fewer than six digits. That is no try |
| 429 `pin_locked` | Not checked, because there were too many wrong PINs. `waitSeconds` says how long. The access code works |
| 403 `no_pin` | The mirror has no PIN, or cannot read it. That is no try |
| 429 `too_many_tries` | Ten wrong access codes from this address within five minutes. The PIN works |
| 503 `cannot_write` | The mirror cannot write the try down, so it does not check the PIN. The access code works |

- After five wrong PINs in a row the next one waits 15 minutes, then 30, then 1, 2, 4, 8 and 24 hours. The right one sets the count back, and so does the access code. Devices that are logged in have a count of their own (`home`), and all others share one (`strangers`).
- The count is in `pin-tries`, and `security/pinTries.js` says how it outlives a restart, a power cut, a full disk and a wrong clock. The hash is in `pin.json`. Neither is in a backup, an earlier state or an answer.

## Two functions

```js
// backend/src/settings/migrate.js. Pure. `config` comes without gridLayouts, gridLayout and shown: whoever writes the file adds them.
toVersion2({ config, household, sources, secrets, calendarCache }) -> { config, household, sources, secrets, calendarCache }

// backend/src/settings/forDisplay.mjs. Pure, for Node and the browser. Takes the tree or config.json of version 2.
forDisplay({ system, theme, festive, scenes, modules, layouts }, { homeAssistant } = {}) -> { system, theme, festive, scenes, gridLayouts, gridLayout, shown }
```

- `toVersion2` has to look at the file itself for the settings of a second module of a type. `normalizeConfig` gives every module of a type the settings of the first one.
- `homeAssistant` is the stored secret `{ address, value }`. Only the backend has it. Then the Smart Home Tiles and the house check get `url` and `token` too.
- `shown` is FNV-1a with 32 bits over the UTF-8 bytes of the same JSON with sorted keys, as 8 hex characters. It covers the whole result, but not `url`, `token`, `festive.tryOut`, `scenes.now` and `scenes: null`. So the page gets the same `shown` as the backend and can compare it with the one in `GET /api/state`. (`crypto.subtle` does not exist on a plain `http://` page.)
- `scenes` is `null` when the times of day are switched off. Otherwise each part in `gridLayouts` has its `seen`, and Slides have what at least one of their pages has. `config.json` has the stored `scenes` at the same place, so the display also looks at `enabled`.
- A place whose module does not exist stays empty on the wall and in the live picture. The page can have one for a moment, while it puts two changes together. A save still refuses it with `no_such`.
- `system.rotation` goes through as stored. The live picture is not turned, so `LiveMirror` sets it to 0.

## Answers

- **A path** in an answer is a place in the tree: `/household/members/member_4/birthdate`. In a list of things the `id` stands for the position, for a tile the `entityId`. `~` and `/` in a name are written `~0` and `~1`, as in a JSON Pointer.
- **Codes of a refused value** (422 of `PUT /api/settings`): `missing` (also the name of a person or a saved place that is empty), `unknown`, `wrong_type`, `out_of_range`, `too_long`, `not_a_choice`, `unreadable` (a time, a day, a colour, an address), `twice` (an id, an e-mail address), `no_such` (a place without its module, a page without its module).
- **States.** A number names one state of the mirror, and the first in the list is the present one. Undo is `POST /api/history/<the one before>/restore`. `newest` is the number of the present state, in every answer that can change it. A save that changes nothing makes no state. A restored state gets a new number.
- `changes` says what made this state. `kind` is `added`, `removed` or `changed`. `name` is the name of the person, place, calendar or tile in the path, of a rule of the brief its words, `module` the type of the module, otherwise `''`. The page makes the words. `secrets` names the keys that were replaced or removed after this state, and going back does not bring them back. `cause` is `{ kind: 'backup' | 'restore', at }` when a backup file or an earlier state replaced everything. `at` is when the file or that state was made, `null` for a file that does not say it. For any other save `cause` is `null`.
- The mirror keeps the last 20 states, and of the days before them the last state of each, seven at most.
- 200 of a save has the sections that were sent and every other one that changed with them: a calendar that is removed also goes from its people. 409 has the sections that were sent. After going back it is the sections that changed. A calendar in them can be one that the page has not seen yet: then its name is missing in `secrets`, and the page reads the settings again.
- **Show it now.** `POST /api/festive/try-out` with `{ mode, look, animations }` shows a festive mode on the wall for two minutes. `mode` is one of `TRY_OUT_MODES` in `config/festive.js`. `look` and `animations` can be left out, then it is as the settings are. The answer is `{ success, until }`, and 400 `not_a_choice` for anything else. It is no save: it makes no state, and no revision changes.
- **One hour of a time of day.** `POST /api/scenes/now` with `{ scene }` shows `morning`, `day` or `night` for one hour, as it is saved, and `{ scene: null }` ends it. The answer is `{ success, until }`, and 400 `not_a_choice` for anything else. `until` is `null` after the end, and when the times of day are switched off. It is no save either.
- Every other error is `{ error, details, code }`. 401 is only about the login (see there): `code_missing`, `code_wrong`. `too_many_requests` (429) can come from any route that is limited, `failed` (500) from every route, and so can `card_full` (507): the memory card has no room, and nothing was changed.
- **Codes of a refused key** (422 of `PUT /api/secrets/:name` and `POST /api/calendars`): `key_missing`, `model_missing` (AI without a model), `address`, `wrong_type`, `too_long`, `unknown` (this key has no address), and what the service says: `auth`, `limit`, `network`, `format`, `not_found`, `too_large`. 404 is `no_such_key`, 409 `changed`: somebody else changed the key during the test. `{ untested: true }` in the body stores it without asking the service. Line breaks and invisible characters that came along with a copied key are left out.

## Old copies

A removed key is gone from the settings, and older copies of them can still hold it. `oldCopies` in the answer of `DELETE /api/secrets/:name` names those in which it stands, `[]` for none and `null` when they could not be read. The page has to say so, because the key itself stays valid until its service ends it.
- `GET /api/settings/old-copies` lists all copies, `DELETE /api/settings/old-copies/:name` deletes one for good and answers with the others. 404 is `no_such_copy`.
- `kind` is `before` (the settings from before the update), `after` (the settings that somebody had when the older ones came back) or `damaged` (a file that could not be read). `at` is when the copy was made.
- `scripts/settings-from-before.sh` goes back to `before-admin`. When that is deleted, there is no way back to the version from before the update that keeps the settings. The page says this before it deletes.
- The backup files that somebody has downloaded are not in the list.

## Backup file

The normal file has all settings and no key, no link and no login. A page loads it with `GET /api/backup`.

The file with keys is made only for somebody who types the PIN or the access code. Being logged in is not enough.
- `POST /api/backup/with-keys` with `{ code }`. The code is in the body, because an address is written to the log. What happens with a wrong one stands under "The login". An empty field is no try.
- The name of the file ends in `-with-keys.json`. It stands in `Content-Disposition`.
- Each key is in the file together with its address, as in `secrets.json`. The access code and the PIN are never in a file, and neither is the sign-in at Google: after loading, Google is connected again.

Loading has two steps, both `POST /api/backup`.
1. `{ file, check: true }` changes nothing. `changes` is as in the history. `secrets` says for each key in the file `new`, `replaced` or `same`.
2. `{ file, newest }` with the `newest` of step 1. If somebody saved in between, nothing is loaded: 409 with the answer of `GET /api/history`. The answer has the sections and the keys that are different now.

A file with keys needs `code` in both steps. Stored keys that are not in the file stay. Loading is one state, so it can be undone, but the keys do not come back. A file that is refused changes nothing. An odd value in it is no reason to refuse it, and what it does not know yet gets the usual value. `system.backendUrl` stays as it is on this mirror.

## The mirror as a whole

- `POST /api/system/restart-display`, `reboot` and `shutdown` answer `{ success, message }` once the command has started. The answer to `reboot` can get lost, because the mirror is already on its way down. 400 `not_here`: this device cannot do that, for example the computer of a developer. 400 `no_such_command` for any other name. Five commands a minute, then 429.
- `GET /api/system/capabilities` says with `canRestartDisplay` and `canReboot` (also for `shutdown`) which of them there are, and with `timeZone` which zone counts while `system.timezone` is `''`.

## Adding a calendar

`POST /api/calendars` asks the calendar first and then stores everything that was said about it as one state.
- `address` is the link, `user` and `value` are the login. `type` is `ics` or `caldav`. Without it the mirror finds out what is behind the link. `name`, `color`, `ownerEmails`, `people` (ids of the persons whose calendar it is), `role`, `info`, `work` and `mayLeave` can be left out. `untested: true` stores it without asking.
- `name` in the answer is what the calendar calls itself, `''` without a name. It is stored as the name when the request has none. An account, and a calendar without a name, is called like its server.
- A CalDAV account can have several calendars. `people` and `role` then count for each of them. With `untested` nobody knows yet which ones there are, so for an account `people` and `role` are not stored: `sections.people` in the answer shows it, and the page has to ask again when the calendars are there.
- `id` is the number that the calendar gets, `calendar_` with 8 to 16 hexadecimal digits. The page makes one for each calendar that somebody adds, and sends the same one when it asks again. The mirror then has that calendar once, as it was asked for last. Without this an answer that gets lost adds two: Chrome sends a request again by itself when the connection breaks. Without `id` the mirror makes one.
- 422 `already_there`: another calendar has this link with this user.
- The paths of a refused value start at the calendar: `/color`, `/role`, `/people/member_9`.

## Reading the calendars

- `GET /api/calendars` answers with what the last read has brought and asks no server. `isReading` says that a read is on its way: after a save that is about calendars, or by the clock of the mirror. `lastSyncedAt` is the time of the last one, `null` before the first.
- `POST /api/calendars/read` reads all of them now and gives the same answer.
- `POST /api/calendars/:source/test` reads one calendar by link with what is stored for it: `{ entries, next }`, the number of entries of the next 14 days and the first of them as `{ title, start, isAllDay }` or `null`. 422 has a code from the list above, or `no_link`. 404 is `no_such_calendar`.
- A source with `status: 'error'` has a `code`, for Google also `signed_out`. Its calendars stay in the list with their names. Without a Google account there is no source `google`, and only the chosen calendars stay.

## State

- `state` of a connection: `works`, `not_asked` (ready, no answer yet), `problem`, `key_unused` (key saved, service switched off), `no_key`, `off` (needs no key and is not used). `code` is only there for `problem`: `auth` (refuses the key), `limit`, `network`, `format`, `not_found`, as in `live/errors.js`, and `signed_out` for Google.
- What happened last counts. For the ways that is the card on the wall and the daily brief together. The mirror's own limit for a day is no `problem`: the service works.
- An answer or a failure only counts for the key it came for, for the AI also for the model. A key that was tested and stored `works`, one that was stored with `untested` is `not_asked`.
- `ai` with a server of one's own is `no_key` until it has an address. It needs no key.
- A service without a key is `off` while nothing asks for it, for example `transitous` without a train in the calendar.
- `googleCalendar` is `no_key` without an account. Nobody has to sign in again who never signed in.
- `homeAssistant` is asked by `GET /api/state` itself, because nobody else remembers its answer: at the first look and then every five minutes. After `auth` it is left alone until there is another key, because Home Assistant takes it for an attempt to break in.
- `POST /api/connections/:id/test` asks the service now, with what is stored, and always answers 200: `{ works, code, connection }`. `connection` is the row as it is now. A key that is not used can be tested too, and stays `key_unused`. 422 `key_missing` without a key.
- `GET /api/auth/google/status` has the rest about the Google account: `email`, `redirectUri` as it counts, `clientConfigured`, `tokenStatus.refreshTokenExpiresAt`, and `onDevice: { clientId, clientSecret, redirectUri }` for what a `GOOGLE_*` variable on the device has fixed. `POST /api/auth/google/init` takes `{ language }`. The window posts `{ type: 'mirrorial-google-auth', success, payload }` to the page that opened it, with `payload.email` or `payload.code`: `not_set_up`, `expired`, `cancelled`, `client`, `failed_at_google`.
- `weather` and `ai` are the service that is chosen. The other eight ids are always the same service.
- `mirror.width` and `height` are as the display reports them, before the turn. `mirror.lastSeenAt` and `shown` are from its last question for the card with `shown` in it, and `null` before the first one. `startedAt` is the start of the backend. Times are ISO texts in UTC.
- `mirror.now` is `{ scene, until }` while a time of day is shown for one hour, so that every phone sees it and can end it. Otherwise it is `null`.
- The question for the card arrives in `display/http.js`, and `state/http.js` answers with it. Both get the memory for it from 1A as `things.signs`: `note({ shown })`, `last() -> { lastSeenAt, shown }`. It is kept in memory only. `registerDisplayRoutes` runs before the brief, so it can note the question and pass it on with `next()`.
- `things.weather` says how the weather service is doing: `state() -> Promise<{ state, code, lastAnswerAt }>` for the row, and `test()` asks for a public place now and gives the same. `weather/http.js` adds it, and it is registered before `state/http.js`.
- `versions.backend` is the commit that the backend was started from, `admin` and `display` are the ones in their `version.json`. `null` when nobody knows it. `name` is the version in `backend/package.json`.
- `hasPin` says whether the family has chosen a PIN.
- The wall sends the `shown` of the settings that it has drawn. After a change it asks at once, so the page need not wait for the next minute.

## What the display asks each minute

`GET /api/display/context` answers `{ schema, card, birthdays, bins, events, brief, activeTrip, generatedAt }`. The display counts the days itself with its own clock, so it can go on for days when the backend is away.
- `bins` is `[{ day, name, color }]`, the next day first: today and the days after it, from calendars and by hand. `day` is `YYYY-MM-DD`, `color` always a colour that can be seen on black, unless the family chose another one. Dates by hand are there for the next eight weeks, those of a calendar as far as it is read, which is two weeks.
- `birthdays` is `[{ name, day, turning }]`, `events` changes when the calendars do. `brief` and `activeTrip` are for a display of an earlier version.

## Notes for the mirror

A note is written on the page and stands on the mirror at once, until its time is over or somebody takes it away. It is no save: it stands in no section, in no earlier state and in no backup file. The notes lie in `notes.json` beside the settings (`backend/src/notes/store.js` says what is in one), so they survive a restart and an update.
- `POST /api/notes` with `{ id, text, from, lasts, writesItself }`. The page makes the `id`, `note_` with 8 to 16 hexadecimal digits, and the same one twice is one note. `from` is the id of a person or `null`, `lasts` one of `half_hour`, `two_hours`, `today` and `tomorrow` (until 20:00). The time counts from sending, by the clock of the mirror.
- This, `GET /api/notes` and `DELETE /api/notes/:id` answer the same: `{ notes, ends, most }`, the newest note first. `ends` says for each of the four when a note would end that is sent now. `name` and `color` in `from` are as they were when it was sent. `name` is empty when the name of this person may not be on the mirror.
- `backend/src/notes/text.mjs` makes the text such that the mirror can write it, for the backend and for the page: at most 140 letters and five signs. Letters that nobody sees or that turn the direction around are left out, other pictures become the sign that comes closest or are left out. The text is never read as anything but text.
- 400 `missing` (nothing is left of the text), `too_long`, `not_a_choice`, `no_such_person`, `unreadable`. 409 `too_many_notes`: 20 are there, and `most` says so.
- While the mirror does not know the time, `ends` is `null`, and so are `sent` and `until` of a note that comes then. No note is deleted in that time, and the display gets only the ones that came in it: any other may be over.
- `GET /api/display/notes?after=<tag>&wait=<seconds>` is for the display. With the `tag` of the last answer it answers when there is something else to show, or after `wait` seconds, at most 50. The live picture asks without both. The display takes a note away by itself when `until` has come.
- `POST /api/display/notes/:id/shown` says that a note is on the glass. `writes` is `true` once, for a note that is to write itself. So a display that starts again shows it and does not write it again.

## Weather

`GET /api/display/weather?lat&lon`, or `?q` with the name of a place that has no coordinates. The backend asks the service that is chosen in Connections, and all parts with the same place share one answer for 30 minutes.
- `at` is when the service gave the answer. While it is silent the last answer stays for 12 hours, and from the first hour on `isOld` is true. The display keeps it for 12 hours too, so a restart of the backend does not take it off the wall.
- `kind` is one of `clear`, `partly_cloudy`, `cloudy`, `fog`, `rain`, `rain_showers`, `snow`, `snow_showers`, `storm`. The one table for the numbers of the services is `weather/kinds.js`. With `isNight` there is a moon in the place of the sun.
- `hours` are the next 24 and begin with the present one. `rain` is how likely rain or snow is in that hour, in percent, and `null` when nobody knows. `days` begins with today at the place, as `YYYY-MM-DD`. OpenWeather gives steps of three hours for five days: the hours in between are estimated, and of today there is only the rest. `feelsLike` can be `null`.
- 404 `not_found`: nobody knows the place. 400 `unreadable`: there is no place in the question. 503 with `key_missing`, `auth`, `limit`, `network` or `format`: there is no weather, and why.

## Pollen, UV and air

`GET /api/display/air?lat&lon`, or `?q`, as for the weather. The backend asks Open-Meteo at most every two hours for a place, however many parts, displays and pages show it.
- `raised` is `[{ what, level, isHigh }]`: only what has to be told today, the high ones first. The display leaves out what its settings do not want. The numbers behind the levels and where they are from stand in `air/levels.js`.
- `what` is `alder`, `birch`, `grass`, `mugwort`, `ragweed`, `olive`, `uv` or `air`. `level` is `moderate`, `high` or `very_high` for pollen, `extreme` too for UV, and `poor`, `very_poor` or `extremely_poor` for the air.
- UV also has its `value` and `at`, the hour in which it is the highest from now on, and `isNow` when that is the present hour. The sun and the air that are over are not told any more. The pollen of a day count for the whole of it.
- `hasPollen` is false where nobody knows them, which is everywhere outside Europe.
- `at` is when Open-Meteo gave the answer. `isOld` is true after 6 hours without a new one, and after 24 hours there is none. `until` is midnight at the place: a display that has lost the backend must not tell the values of yesterday.
- 400, 404 and 503 as for the weather.

## Departures

`POST /api/display/departures` with `{ stop, lines }`, as they stand in the settings of the part. It is no GET, because the address of a question stands in the log, and where the stop is says where somebody lives. For the same reason no answer repeats it. The backend asks Transitous at most every five minutes for a stop, however many parts, displays and pages show it.
- `departures` is `[{ line, to, at, planned, isLive, isCancelled, platform }]`, the next one first, as far as twelve hours ahead. `at` is when it leaves, `planned` what the timetable says. They are the same when `isLive` is false, which means that nobody has said anything about a delay. A cancelled one has its planned time. `platform` is there for trains only, and `''` when nobody knows it.
- `at` of the answer is when Transitous gave it, `isOld` is true after 15 minutes without a new one. The display counts the minutes itself and drops what has left. It asks again after `nextIn` seconds, because before that nothing can be new.
- 400 `unreadable`: there is no stop in the question. 503 `network`, with `nextIn`: there never was an answer.

`POST /api/departures/lines` with `{ stop }` is for the page: `[{ line, ways }]`, what leaves there now or on the next working morning. Each way has the ends of one direction, the most frequent one first. `POST /api/departures/stops` with `{ text }` are the stops of that name, those of the own town first, and without a text the ones around the home, with `meters`. When nothing may leave the house there are none around the home, and the search still works.
