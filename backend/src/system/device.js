// What the computer is on which the backend runs.

const fs = require('fs-extra');

const detectSystemCapabilities = async () => {
  const platform = process.platform;
  const isLinux = platform === 'linux';
  const isMac = platform === 'darwin';
  const systemctlAvailable = isLinux
    ? (await fs.pathExists('/bin/systemctl') || await fs.pathExists('/usr/bin/systemctl'))
    : false;
  const isPi = isLinux && await fs.pathExists('/sys/firmware/devicetree/base/model')
    ? /raspberry pi/i.test((await fs.readFile('/sys/firmware/devicetree/base/model', 'utf8')).replace(/\0/g, ''))
    : false;

  return {
    platform,
    isLinux,
    isMac,
    isPi,
    systemctlAvailable,
    canRestartDisplay: Boolean(isLinux && systemctlAvailable),
    canReboot: Boolean(isLinux && systemctlAvailable && isPi),
    commandBackend: isLinux && systemctlAvailable ? 'systemd' : 'unsupported',
  };
};

module.exports = { detectSystemCapabilities };
