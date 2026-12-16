node --version
$Db = 'C:\Users\patri\AppData\Local\Temp\kasir-key-custody-validation-yrrJrK\data\kasir-sendiri.sqlite'
$env:KASIR_BACKUP_OPERATOR_PASSWORD = Read-Host 'Backup operator password'
$env:KASIR_BACKUP_DEVICE_SECRET = Read-Host 'Backup device secret'
node src/backup/cli.ts register-recovery-key `
  --db $Db `
  --username owner `
  --owner-decision-ref ADR-0019-BR-G4 `
  --recovery-public-key-file E:\owner-recovery-public.pem `
  --custody-attestation-file E:\recovery-custody.json
Write-Output "__KC_EXIT=$LASTEXITCODE"
