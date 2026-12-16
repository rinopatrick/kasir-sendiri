import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const fs = require('node:fs');
function shouldFail(path) {
  const target = process.env.KASIR_ENOSPC_TARGET ?? '';
  return target.length > 0 && typeof path === 'string' && path.includes(target);
}
function enospc() {
  return Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC', errno: -28, syscall: 'write' });
}
export const appendFile = fs.appendFile;
export const appendFileSync = fs.appendFileSync;
export const access = fs.access;
export const accessSync = fs.accessSync;
export const chown = fs.chown;
export const chownSync = fs.chownSync;
export const chmod = fs.chmod;
export const chmodSync = fs.chmodSync;
export const close = fs.close;
export const closeSync = fs.closeSync;
export const copyFile = fs.copyFile;
export const copyFileSync = fs.copyFileSync;
export const cp = fs.cp;
export const cpSync = fs.cpSync;
export const createReadStream = fs.createReadStream;
export const createWriteStream = fs.createWriteStream;
export const exists = fs.exists;
export const existsSync = fs.existsSync;
export const fchown = fs.fchown;
export const fchownSync = fs.fchownSync;
export const fchmod = fs.fchmod;
export const fchmodSync = fs.fchmodSync;
export const fdatasync = fs.fdatasync;
export const fdatasyncSync = fs.fdatasyncSync;
export const fstat = fs.fstat;
export const fstatSync = fs.fstatSync;
export const fsync = fs.fsync;
export const fsyncSync = fs.fsyncSync;
export const ftruncate = fs.ftruncate;
export const ftruncateSync = fs.ftruncateSync;
export const futimes = fs.futimes;
export const futimesSync = fs.futimesSync;
export const glob = fs.glob;
export const globSync = fs.globSync;
export const lchown = fs.lchown;
export const lchownSync = fs.lchownSync;
export const lchmod = fs.lchmod;
export const lchmodSync = fs.lchmodSync;
export const link = fs.link;
export const linkSync = fs.linkSync;
export const lstat = fs.lstat;
export const lstatSync = fs.lstatSync;
export const lutimes = fs.lutimes;
export const lutimesSync = fs.lutimesSync;
export const mkdir = fs.mkdir;
export function mkdirSync(path, options) {
  if (shouldFail(path)) throw enospc();
  return fs.mkdirSync(path, options);
}
export const mkdtemp = fs.mkdtemp;
export const mkdtempSync = fs.mkdtempSync;
export const mkdtempDisposableSync = fs.mkdtempDisposableSync;
export const open = fs.open;
export const openSync = fs.openSync;
export const openAsBlob = fs.openAsBlob;
export const openAsBlobSync = fs.openAsBlobSync;
export const readdir = fs.readdir;
export const readdirSync = fs.readdirSync;
export const read = fs.read;
export const readSync = fs.readSync;
export const readv = fs.readv;
export const readvSync = fs.readvSync;
export const readFile = fs.readFile;
export const readFileSync = fs.readFileSync;
export const readlink = fs.readlink;
export const readlinkSync = fs.readlinkSync;
export const realpath = fs.realpath;
export const realpathSync = fs.realpathSync;
export const rename = fs.rename;
export const renameSync = fs.renameSync;
export const rm = fs.rm;
export const rmSync = fs.rmSync;
export const rmdir = fs.rmdir;
export const rmdirSync = fs.rmdirSync;
export const stat = fs.stat;
export const statfs = fs.statfs;
export const statSync = fs.statSync;
export const statfsSync = fs.statfsSync;
export const symlink = fs.symlink;
export const symlinkSync = fs.symlinkSync;
export const truncate = fs.truncate;
export const truncateSync = fs.truncateSync;
export const unwatchFile = fs.unwatchFile;
export const unlink = fs.unlink;
export const unlinkSync = fs.unlinkSync;
export const utimes = fs.utimes;
export const utimesSync = fs.utimesSync;
export const watch = fs.watch;
export const watchFile = fs.watchFile;
export const writeFile = fs.writeFile;
export const write = fs.write;
export const writeSync = fs.writeSync;
export const writev = fs.writev;
export const writevSync = fs.writevSync;
export const Dirent = fs.Dirent;
export const Stats = fs.Stats;
export const ReadStream = fs.ReadStream;
export const WriteStream = fs.WriteStream;
export const FileReadStream = fs.FileReadStream;
export const FileWriteStream = fs.FileWriteStream;
export const Utf8Stream = fs.Utf8Stream;
export const _toUnixTimestamp = fs._toUnixTimestamp;
export const Dir = fs.Dir;
export const opendir = fs.opendir;
export const opendirSync = fs.opendirSync;
export const constants = fs.constants;
export const promises = fs.promises;
export function writeFileSync(path, data, options) {
  if (shouldFail(path)) {
    const prefix = Number(process.env.KASIR_ENOSPC_PREFIX_BYTES ?? 0);
    if (prefix > 0) {
      const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data ?? '');
      fs.writeFileSync(path, buffer.subarray(0, Math.min(prefix, buffer.length)), options);
    }
    throw enospc();
  }
  return fs.writeFileSync(path, data, options);
}
export default fs;
