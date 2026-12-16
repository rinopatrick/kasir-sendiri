node --version
$Db = 'C:\Users\patri\AppData\Local\Temp\kasir-key-custody-validation-yrrJrK\data\kasir-sendiri.sqlite'
$env:KASIR_BACKUP_OPERATOR_PASSWORD = Read-Host 'Backup operator password'
$env:KASIR_BACKUP_DEVICE_SECRET = Read-Host 'Backup device secret'
$ActiveRecoveryKeyEpochId = 'bke_4b86d020-c788-49a7-96aa-4a189a1ad024'
node src/backup/cli.ts retire-recovery-key `
  --db $Db `
  --username owner `
  --owner-decision-ref ADR-0019-BR-G4-COMPROMISE-001 `
  --key-epoch-id $ActiveRecoveryKeyEpochId `
  --outcome compromised `
  --reason "Recovery private key custody may have been exposed outside owner control."
Write-Output "__KC_EXIT=$LASTEXITCODE"
