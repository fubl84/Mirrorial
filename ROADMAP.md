# Roadmap

What comes after version 2.5.0. What is built already stands in [CHANGELOG.md](CHANGELOG.md). The order can change.

## Next modules and features

- **Pollen, UV and air quality.** From Open-Meteo, without a key, as a quiet tile and as a line in the daily brief when a value is high.
- **Lists.** Shopping and things to do, from Home Assistant or written on the settings page.
- **Headlines.** One to three from a feed that the family chooses, without moving text.
- **The screen sleeps and wakes.** By the time of day or when somebody comes, without switching the mirror off.
- **Notes from outside: Face ID and fingerprint.** Only if it turns out that phones forget their key after some weeks. Then a passkey takes its place.
- **Modules of other developers.** Added with a link to their repository. They run in a closed box and see nothing of the family. A project page lists them.
- **The moving Christmas picture on a Raspberry Pi Zero 2 W.** It hangs the graphics chip after some hours, so animations are off. Find the cause.

## Far ahead: backup in the cloud

The mirror puts its backup file into a storage of the family by itself, so that a broken memory card costs nothing.

- Off until somebody switches it on under **System**. Once a day, and only when something has changed. The last few files are kept.
- **Encrypted on the mirror**, before the file leaves the house. The storage never sees a setting or a key. Without the family's password for the backup nobody can open the file, so the page says clearly that it has to be kept.
- A new mirror can load the backup in its first steps.
- **First kind: storage that needs only an address and a login.** WebDAV (Nextcloud and many providers) and S3. That also covers a server of one's own, and the developer has to register nothing.
- **Second kind: Google Drive and others with "Sign in with ...".** The developer has to register Mirrorial there once, for all users. For Google Drive the permission that shows Mirrorial only its own files should be enough. To check then: what Google asks for before such an app is open to everybody.
