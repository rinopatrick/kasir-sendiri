node --version
$Db = 'C:\Users\patri\AppData\Local\Temp\kasir-key-custody-validation-yrrJrK\data\kasir-sendiri.sqlite'
$env:KASIR_BACKUP_OPERATOR_PASSWORD = Read-Host 'Backup operator password'
$env:KASIR_BACKUP_DEVICE_SECRET = Read-Host 'Backup device secret'
node src/backup/cli.ts rotate-recovery-key `
  --db $Db `
  --username owner `
  --owner-decision-ref ADR-0019-BR-G4-ROTATE-001 `
  --recovery-public-key-file E:\next-owner-recovery-public.pem `
  --custody-attestation-file E:\next-recovery-custody.json `
  --reason "A recovery copy was lost and the key custody margin is being restored."
Write-Output "__KC_EXIT=$LASTEXITCODE"
