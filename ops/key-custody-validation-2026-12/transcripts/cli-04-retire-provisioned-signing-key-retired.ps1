node --version
$Db = 'C:\Users\patri\AppData\Local\Temp\kasir-key-custody-validation-yrrJrK\data\kasir-sendiri.sqlite'
$env:KASIR_BACKUP_OPERATOR_PASSWORD = Read-Host 'Backup operator password'
$env:KASIR_BACKUP_DEVICE_SECRET = Read-Host 'Backup device secret'
$ActiveSigningKeyEpochId = 'bke_c716aa5b-6c67-4c7c-a827-4c2fd8b42d43'
node src/backup/cli.ts retire-signing-key `
  --db $Db `
  --username owner `
  --owner-decision-ref ADR-0019-BK01-SIGNING-RETIRE-001 `
  --key-epoch-id $ActiveSigningKeyEpochId `
  --outcome retired `
  --reason "Signing key retired by owner decision."
Write-Output "__KC_EXIT=$LASTEXITCODE"
