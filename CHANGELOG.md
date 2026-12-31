# What is new

## 2.7.0 (31 December 2026)

**A server of your own for notes from outside.** Under **System > Notes from outside** three steps now lead you to it. You rent a small server and let a name point at it. The page gives you the one command that sets it up, and at its end stands the address that you enter on the page. After that the server updates itself once a week. It takes only versions signed by the project, and goes back to the one before when a new one does not run. If somebody has given you an address already, you go straight to the last step. When you switch notes from outside off or take another server, the server of before deletes everything that it has about your mirror. The page tells you if it does not confirm that.

## 2.6.0 (31 December 2026)

**Pollen, UV and air quality.** The new tile *Pollen, UV and air* says what is raised today, for example *Birch pollen high* or *UV 7 around 13:00*. When nothing is, one quiet line says so. You choose which kinds of pollen matter to you, and whether you want UV and the air. The place is the one of your weather tile. The pollen are only known in Europe. High values also stand in the daily brief while the tile is on the mirror.

## 2.5.0 (30 December 2026)

**Notes from outside.** A phone that you have let in can write a note from anywhere, for example on the way home. It needs no app, only a page that stays on its Home Screen. Under **System > Notes from outside** you add a phone with a code for its camera and your PIN, and you can remove each one again. The words are encrypted on the phone and opened on the mirror. It is off until you switch it on, and it needs the address of a relay, a small server that passes the notes on. Send no passwords this way.

**Weather.** The sun of a clear day has its rays around it again, and when snow stops the mirror no longer calls it rain.

## 2.4.0 (30 December 2026)

**Notes on the mirror.** Write a note on *Home*, and it stands on the mirror as handwriting, with your name and in your colour. It is there at once and needs no *Save*. You choose whether it stays for 30 minutes, two hours, today or until 20:00 tomorrow, and you can take it away earlier. The new tile *Notes* needs a place on the mirror, and *Home* offers one. Without a note nothing is seen of it.

**A note can write itself.** Letter by letter, once, in at most three seconds. This needs *Animations* under *Mirror > Celebrations*. Without them, and at night, the note is there at once.

## 2.3.3 (30 December 2026)

**Smart Home tiles.** A thermostat now shows how warm it is. Until now it showed its mode, for example *heat*. On a German mirror the states are in German, and a contact at a window or a door says *open* and *closed*, not *on* and *off*.

**Weather from OpenWeatherMap.** It now has the next hours and days too. Until now both stayed empty. Of today it only knows the hours that are left.

**A new logo.** An M that is folded in the middle, with its mirror image on the right.

## 2.3.2 (29 December 2026)

**Tidy margins.** *Hours ahead* now has the same space on the left as on the right. The Smart Home tiles fill the whole width, or stand on the left, in the middle or on the right. In the daily brief the texts are no longer pushed in on the left, and *Middle* is really the middle.

**Slides.** The alignment of a page now counts there too. Until now it did nothing for most pages.

## 2.3.1 (29 December 2026)

**Updates.** After a start the display says that its picture is there. When the backend was not awake yet, nobody heard it, and an update could have been taken back for no reason. Now the display says it again until it has been heard.

## 2.3.0 (29 December 2026)

**Updates at the press of a button.** The mirror says when there is a new version, with what is new in it, and installs it when you press *Install* under **System > Version and updates**. It takes a few minutes, and for about two of them the mirror is dark. All settings stay. Nothing is installed by itself, and the daily look for a new version can be switched off. A mirror that is installed already needs one last update by hand for this.

**A new version has to prove itself.** The mirror takes only what the developer has signed, and tries it with a copy of your settings before it changes anything. When the new version does not start, draws nothing or stops in the first minute, the mirror goes back to the one before by itself, with your settings. A power cut in the middle does no harm. If you do not like the new version, you can go back yourself.

## 2.2.0 (26 December 2026)

**Times of day.** In the morning the mirror shows only what you need, by day everything, and at night it is dark and quiet. You choose which tiles are seen at each time, when it begins and how dark the night is, and every tile keeps its place. A button shows one of them for an hour, for example the night during a film. At Christmas and on birthdays the night begins at midnight. It is off until you switch it on under **Mirror > Times of day**.

## 2.1.0 (26 December 2026)

**Bins.** A new tile shows which bin is collected when. The dates come from a calendar link of the waste company, or you enter them by hand under **People and calendars**: the bin, one day and every how many weeks, or only once, for example for the Christmas tree. A single date can move or be cancelled. The daily brief reminds you the evening before, and when several bins go out, one line names them all.

**Hours ahead.** A new tile puts the weather and the calendar on one time line. It begins with this hour, and each hour has its weather, its temperature and the chance of rain when rain is likely. Below them each event goes from its start to its end. A wider tile shows more hours, up to twelve.

**Departures.** A new tile shows when the next buses, trams and trains leave from your stop, with delays and cancellations where they are known. Say how long the walk is, and the first one that you can still reach stands out. You can choose single lines and directions. The times come from Transitous, without a key.

**House check.** A new tile says what is still open, unlocked or on before you leave: windows, doors, locks, the garage, lights and single devices from Home Assistant. Smoke, gas and water come first. When everything is in order there is one quiet line, and a sensor that does not answer never counts as in order. Whole groups are chosen with one press.

**Weather symbols.** At night there is a moon in the place of the sun, and rain can be told from clouds from far away.

**Privacy.** The log of the backend no longer has what stands behind the "?" of an address, for example an address that somebody has searched for.

## 2.0.0 (26 December 2026)

**The settings page is new.** It is in German and English, made for phones, tablets and computers, and shows the real mirror while you change it. Every save can be undone, and a backup file holds all settings, with or without the keys. A PIN of your family replaces the long access code.

**The daily brief is new.** It tells you what matters today: when to leave, what to take along, who takes over. The rules on the mirror do most of it. An AI is only asked about the notes of an entry, and only if you allow it.

**Festive days.** Christmas from 23 to 27 December, and the birthdays of your household. They stand still until you switch on *Animations* under **Mirror > Celebrations**. On a Raspberry Pi Zero 2 W the moving picture can crash the mirror.

**Home Assistant tiles.** They have their own names, order and colours.

**Before you update.** The settings get a new form. Version 1 cannot read it, so make a backup first. `config.json` and the other files from before are kept.
