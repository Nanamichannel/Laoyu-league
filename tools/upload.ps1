# 用 miniprogram-ci 上传体验版（需先在小程序后台生成「代码上传密钥」）
# 用法：$env:MINIPROGRAM_KEY='C:\path\private.wxXXXX.key'; .\tools\upload.ps1 -Version 1.2.1 -Desc "更新说明"
param(
  [string]$Version = '1.2.0',
  [string]$Desc = '',
  [string]$KeyPath = $env:MINIPROGRAM_KEY
)

$ErrorActionPreference = 'Stop'
if (-not $KeyPath) { throw '请先设置环境变量 MINIPROGRAM_KEY 指向上传密钥文件' }
if (-not (Test-Path $KeyPath)) { throw "找不到密钥文件：$KeyPath" }

$root = Resolve-Path (Join-Path $PSScriptRoot '..')
$env:npm_config_loglevel = 'error'

npx -y miniprogram-ci@2.1.31 upload `
  --appid wx72f19f5e0d52b35b `
  --pp $root `
  --pkp $KeyPath `
  --uv $Version `
  --ud $Desc `
  -r 1 `
  --threads 4 `
  --enable-es6 --enable-es7 --enable-minify
