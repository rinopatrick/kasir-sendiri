import { copyProtectedBackupToUsb, verifyCopiedBackupPackage } from './lib/backup-copy.ts';
import { parseOpsArgs, required, writeJsonEvidence } from './lib/cli.ts';

try {
  const args = parseOpsArgs(process.argv.slice(2));
  const backupRoot = required(args, 'backup-root');
  const usbRoot = required(args, 'usb-root');
  const result = copyProtectedBackupToUsb({
    backupRoot,
    usbRoot,
    backupId: args['backup-id'],
    operatorLabel: args['operator-label'],
  });
  const verification = verifyCopiedBackupPackage({ copyPackageDirectory: result.copyPackageDirectory });
  console.log('\nROTASI USB BACKUP PROTECTED');
  console.log(`PASS | backup terbaru disalin | ${result.backupId}`);
  console.log(`PASS | lokasi paket USB | ${result.copyPackageDirectory}`);
  console.log(`PASS | receipt checksum | ${result.receiptPath}`);
  for (const file of result.copiedFiles) console.log(`PASS | ${file.fileName} | ${file.bytes} bytes | sha256 ${file.sha256}`);
  console.log(`PASS | verifikasi ulang checksum USB | manifest=${verification.manifestHashMatch} payload=${verification.payloadHashMatch} signature=${verification.signatureBytesMatch}`);
  console.log('\nBATAS AMAN: tidak ada snapshot .sqlite plaintext yang disalin. Jangan copy file database manual ke USB.');
  if (args.report) {
    writeJsonEvidence(args.report, { kind: 'usb-rotation-report', result, verification });
    console.log(`Evidence JSON ditulis: ${args.report}`);
  }
} catch (error) {
  console.error('\nROTASI USB BACKUP PROTECTED');
  console.error(`FAIL | ${error instanceof Error ? error.message : String(error)}`);
  console.error('STOP. Jangan memakai copy manual .sqlite atau mengedit file backup. Perbaiki media/path lalu ulangi lane resmi.');
  process.exitCode = 1;
}
