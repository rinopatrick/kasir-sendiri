node --version
$Db = 'C:\Users\patri\AppData\Local\Temp\kasir-key-custody-validation-yrrJrK\data\kasir-sendiri.sqlite'
$env:KASIR_BACKUP_OPERATOR_PASSWORD = Read-Host 'Backup operator password'
$env:KASIR_BACKUP_DEVICE_SECRET = Read-Host 'Backup device secret'
$ActiveSigningPublicKeyFingerprint = '0000000000000000000000000000000000000000000000000000000000000000'
node src/backup/cli.ts export-signing-key `
  --db $Db `
  --username owner `
  --owner-decision-ref ADR-0019-BK01-EXPORT-001 `
  --signing-key-output-file E:\kasir-evidence-signing-key.pem `
  --confirm-fingerprint $ActiveSigningPublicKeyFingerprint
Write-Output "__KC_EXIT=$LASTEXITCODE"
