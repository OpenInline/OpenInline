const fs = require("node:fs");

function readKey() {
  const file = process.env.OPENINLINE_BENCH_KEY_FILE;
  if (!file) throw Error("Set OPENINLINE_BENCH_KEY_FILE to the test key file path");
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  } catch {
    throw Error("Cannot open the file specified by OPENINLINE_BENCH_KEY_FILE");
  }
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.uid !== process.getuid() || stat.mode & 0o077)
      throw Error("Expected an owner-only test key file");
    const key = fs.readFileSync(fd, "utf8").trim();
    if (!key || /\s/.test(key)) throw Error("Invalid test key file");
    return key;
  } finally {
    fs.closeSync(fd);
  }
}

module.exports = { readKey };
