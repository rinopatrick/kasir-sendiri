node --version
$Db = 'C:\Users\patri\AppData\Local\Temp\kasir-key-custody-validation-yrrJrK\data\kasir-sendiri.sqlite'
$env:KASIR_BACKUP_OPERATOR_PASSWORD = Read-Host 'Backup operator password'
$env:KASIR_BACKUP_DEVICE_SECRET = Read-Host 'Backup device secret'
$ActiveRecoveryKeyEpochId = 'bke_de3861f5-bce3-4188-9162-6bdc323c3b26'
node src/backup/cli.ts retire-recovery-key `
  --db $Db `
  --username owner `
  --owner-decision-ref ADR-0019-BR-G4-RETIRE-001 `
  --key-epoch-id $ActiveRecoveryKeyEpochId `
  --outcome retired `
  --reason "Recovery key retired by owner decision."
Write-Output "__KC_EXIT=$LASTEXITCODE"
