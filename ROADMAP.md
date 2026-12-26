# Roadmap

What comes after version 2.0.0. Nothing here is built yet. The order can change.

## Next modules and features

- **Hours ahead.** The weather and the events of the next hours in one line.
- **House check.** Open windows, lights that are on and doors that are not locked, before the last one leaves.
- **Bin collection.** Which bin goes out, the evening before. The dates come from a calendar link of the waste company, or somebody enters them by hand: the bin, the first day and every how many weeks, with single days that are moved.
- **Departures.** The next buses and trains from the stop nearby.
- **Times of day.** The mirror shows something else in the morning than at night. Off until somebody switches it on.
- **The moving Christmas picture on a Raspberry Pi Zero 2 W.** It hangs the graphics chip after some hours, so animations are off. Find the cause.

## 1. Version numbers

The page **System** shows one version number, and what is new in it. The mirror software, the display and the page always carry the same one.

The number has three parts, for example `2.1.3`:

| Part | Goes up when | Example |
|---|---|---|
| First | the settings get a new form, or something that people use goes away | 2.1.3 becomes 3.0.0 |
| Second | something new comes | 2.1.3 becomes 2.2.0 |
| Third | something is repaired | 2.1.3 becomes 2.1.4 |

- The number stands in one place. The build writes it into all parts. Today it stands in `backend/package.json`, `remote_ui/package.json` and `display_app/pubspec.yaml`, and has to be changed in all three.
- Each released version gets a tag in git (`v2.1.0`) and an entry in `CHANGELOG.md`, in words for people at home.

## 2. Updates that the mirror offers

The mirror asks an update server once a day whether there is a newer version. The planned address is `update.flamingbattenberg.de`, if the system that runs there fits. To check first: what it can do today and what it expects.

- The mirror **offers** the update under **System** and on **Home**: the number, what is new, how long the mirror is dark. Nothing is installed until somebody presses the button.
- **Signed packages.** The mirror installs only what is signed with the key of the developer. The private key is not on the server, so somebody who takes over the server cannot send anything to the mirrors.
- An older version is not offered as an update, not even with a right signature.
- The mirror tries the new version with a copy of the settings before it changes anything. If the new version does not start, it goes back by itself, with its settings.
- The question to the server holds the version and the type of the device. No name, no settings, no number of the mirror.
- The daily question can be switched off. "Look now" is a button.
- Needs 1.

## 3. Messages to the mirror

Mum is on her way home. She writes "Home in 20 minutes" on her phone, and it is on the mirror.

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
