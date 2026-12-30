# Roadmap

What comes after version 2.4.0. What is built already stands in [CHANGELOG.md](CHANGELOG.md). The order can change.

## Next modules and features

- **Pollen, UV and air quality.** From Open-Meteo, without a key, as a quiet tile and as a line in the daily brief when a value is high.
- **Lists.** Shopping and things to do, from Home Assistant or written on the settings page.
- **Headlines.** One to three from a feed that the family chooses, without moving text.
- **The screen sleeps and wakes.** By the time of day or when somebody comes, without switching the mirror off.
- **Modules of other developers.** Added with a link to their repository. They run in a closed box and see nothing of the family. A project page lists them.
- **The moving Christmas picture on a Raspberry Pi Zero 2 W.** It hangs the graphics chip after some hours, so animations are off. Find the cause.

## Messages to the mirror

Mum is on her way home. She writes "Home in 20 minutes" on her phone, and it is on the mirror.

Notes that are written at home on the settings page are there since version 2.4.0. This is the way for phones from outside, into the same list.

**For the family**
- Off until somebody switches it on under **System**.
- A phone is added there, with a code for its camera and after the PIN of the family. Each phone has a name, and each can be removed alone.
- The phone opens a small page. She writes the message, and chooses how long it stays and whether it moves.
- The mirror shows who sent it. It goes when its time is over, or when somebody at home takes it away.
- A mirror that is off shows the message at its next start, if its time is not over.

**Safety**
- The relay runs on a server of the developer. The mirror itself opens the connection to it, so nothing in the router at home has to be opened.
- Each mirror gets a long random address, at least 128 bits. **The address alone opens nothing.** Each phone also has a key of its own, and every message is signed with it.
- The messages are encrypted from the phone to the mirror. The relay cannot read them, and it keeps them only until they are delivered or their time is over.
- The mirror takes text only, with a limit for the length and for how many come in an hour. No links, no pictures, no commands. A message cannot change a setting.
- The answer of the relay is the same for a wrong address and for a wrong key, so nobody can search for mirrors.
- A new address can be made at any time. Then the old one is dead.
- Before it is released, somebody who did not build it tries to break in.
- To decide: how long a message may be, and whether answers go back to the phone.

## Far ahead: backup in the cloud

The mirror puts its backup file into a storage of the family by itself, so that a broken memory card costs nothing.

- Off until somebody switches it on under **System**. Once a day, and only when something has changed. The last few files are kept.
- **Encrypted on the mirror**, before the file leaves the house. The storage never sees a setting or a key. Without the family's password for the backup nobody can open the file, so the page says clearly that it has to be kept.
- A new mirror can load the backup in its first steps.
- **First kind: storage that needs only an address and a login.** WebDAV (Nextcloud and many providers) and S3. That also covers a server of one's own, and the developer has to register nothing.
- **Second kind: Google Drive and others with "Sign in with ...".** The developer has to register Mirrorial there once, for all users. For Google Drive the permission that shows Mirrorial only its own files should be enough. To check then: what Google asks for before such an app is open to everybody.
