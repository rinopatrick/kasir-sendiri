node --version
$Db = 'C:\Users\patri\AppData\Local\Temp\kasir-key-custody-validation-yrrJrK\data\kasir-sendiri.sqlite'
$env:KASIR_BACKUP_OPERATOR_PASSWORD = Read-Host 'Backup operator password'
$env:KASIR_BACKUP_DEVICE_SECRET = Read-Host 'Backup device secret'
$ActiveSigningKeyEpochId = 'bke_5f3136a1-78d7-4ead-97f5-69baadb3ab65'
node src/backup/cli.ts retire-signing-key `
  --db $Db `
  --username owner `
  --owner-decision-ref ADR-0019-BK01-SIGNING-COMPROMISE-001 `
  --key-epoch-id $ActiveSigningKeyEpochId `
  --outcome compromised `
  --reason "Signing private key custody may have been exposed outside owner control."
Write-Output "__KC_EXIT=$LASTEXITCODE"
