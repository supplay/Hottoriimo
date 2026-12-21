param([Parameter(Mandatory)][string]$AppId, [Parameter(Mandatory)][string]$Branch, [string]$Region = "ap-northeast-1")

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
npm.cmd --prefix $root run build
if ($LASTEXITCODE) { throw "Build failed" }
$distPath = "$root\dist"
$zipPath = "$root\deploy_fs.zip"

# Python を使って / 区切りの正しい zip を作成する
# (PowerShell の Compress-Archive は \ 区切りになり Amplify の Linux サーバーが
#  assets/ サブディレクトリを認識できず 404 になるため)
if (Test-Path $zipPath) { Remove-Item $zipPath }
python "$root\make_zip.py"
if ($LASTEXITCODE) { throw "Packaging failed" }
Write-Host "zip created: $zipPath ($([Math]::Round((Get-Item $zipPath).Length/1KB)) KB)"

$r = aws amplify create-deployment --app-id $AppId --branch-name $Branch --region $Region | ConvertFrom-Json
Write-Host "jobId: $($r.jobId)"

Invoke-WebRequest -Uri $r.zipUploadUrl -Method PUT -InFile $zipPath -ContentType "application/zip" -UseBasicParsing | Out-Null
Write-Host "uploaded"

aws amplify start-deployment --app-id $AppId --branch-name $Branch --job-id $r.jobId --region $Region
