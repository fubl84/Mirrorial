// Whether the time is right. A Pi has no clock of its own: it starts with the time at which it was switched off. systemd writes this
// file as soon as the time has come from the internet. As `clockIsSureProvider` in display_app/lib/services/day_scene.dart.

const fs = require('fs');

const isClockSure = (folder) => !fs.existsSync(folder) || fs.existsSync(`${folder}/synchronized`);

module.exports = { isClockSure };
