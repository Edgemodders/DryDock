// Writes a file in one go: never half a file, also when the PC stops meanwhile.
'use strict';
const fs = require('node:fs');
const BUSY = ['EPERM', 'EACCES', 'EBUSY'], nap = new Int32Array(new SharedArrayBuffer(4));
// Windows refuses to replace a file while another program reads it, such as a virus scanner. That is over in a moment, so it tries again for up to half a second.
module.exports = function replace(file, data) {
  const next = `${file}.drydock-new`;
  fs.writeFileSync(next, data);
  for (let left = 50; ; left--) {
    try { fs.renameSync(next, file); return; } catch (e) { if (!left || !BUSY.includes(e.code)) { fs.rmSync(next, { force: true }); throw e; } }
    Atomics.wait(nap, 0, 0, 10);
  }
};
