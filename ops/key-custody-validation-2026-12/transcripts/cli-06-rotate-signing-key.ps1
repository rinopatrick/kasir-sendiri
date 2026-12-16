node --version
$Db = 'C:\Users\patri\AppData\Local\Temp\kasir-key-custody-validation-yrrJrK\data\kasir-sendiri.sqlite'
$env:KASIR_BACKUP_OPERATOR_PASSWORD = Read-Host 'Backup operator password'
$env:KASIR_BACKUP_DEVICE_SECRET = Read-Host 'Backup device secret'
node src/backup/cli.ts rotate-signing-key `
  --db $Db `
  --username owner `
  --owner-decision-ref ADR-0019-BK01-SIGNING-ROTATE-001 `
  --signing-public-key-file E:\next-owner-signing-public.pem `
  --reason "Scheduled owner signing-key rotation."
Write-Output "__KC_EXIT=$LASTEXITCODE"
