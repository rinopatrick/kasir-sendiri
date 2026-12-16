node --version
$Db = 'C:\Users\patri\AppData\Local\Temp\kasir-key-custody-validation-yrrJrK\data\kasir-sendiri.sqlite'
$env:KASIR_BACKUP_OPERATOR_PASSWORD = Read-Host 'Backup operator password'
$env:KASIR_BACKUP_DEVICE_SECRET = Read-Host 'Backup device secret'
Remove-Item Env:KASIR_BACKUP_OPERATOR_PASSWORD
Remove-Item Env:KASIR_BACKUP_DEVICE_SECRET
Write-Output "ENV_PASSWORD_PRESENT=$((Test-Path Env:KASIR_BACKUP_OPERATOR_PASSWORD).ToString())"
Write-Output "ENV_DEVICE_SECRET_PRESENT=$((Test-Path Env:KASIR_BACKUP_DEVICE_SECRET).ToString())"
Write-Output "__KC_EXIT=$LASTEXITCODE"
