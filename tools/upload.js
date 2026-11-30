#!/usr/bin/env node
// 上传体验版（CI）：node tools/upload.js <版本号> [说明] [--dry-run]
// 需要环境变量 MINIPROGRAM_KEY 指向小程序后台下载的代码上传密钥
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const APPID = 'wx72f19f5e0d52b35b';
const argv = process.argv.slice(2);
const dryRun = argv.indexOf('--dry-run') >= 0;
const version = argv.filter(function (a) { return a.indexOf('--') !== 0; })[0];
const desc = argv.filter(function (a) { return a.indexOf('--') !== 0; })[1] || '';
const keyPath = process.env.MINIPROGRAM_KEY;

if (!version) {
  console.error('用法: node tools/upload.js <版本号> [说明] [--dry-run]');
  process.exit(2);
}
if (!keyPath) {
  console.error('请先设置环境变量 MINIPROGRAM_KEY（代码上传密钥路径）');
  process.exit(2);
}
if (!fs.existsSync(keyPath)) {
  console.error('找不到密钥文件: ' + keyPath);
  process.exit(2);
}

const root = path.join(__dirname, '..');
const args = [
  '-y', 'miniprogram-ci@2.1.31', 'upload',
  '--appid', APPID,
  '--pp', root,
  '--pkp', keyPath,
  '--uv', version,
  '--ud', desc,
  '-r', '1',
  '--threads', '4',
  '--enable-es6',
  '--enable-es7',
  '--enable-minify'
];

if (dryRun) {
  console.log('npx ' + args.join(' '));
  process.exit(0);
}

// Windows 下不能直接 spawn .cmd，改为用 node 执行 npm 自带的 npx-cli.js（参数数组传递，避免中文转义问题）
function resolveNpxCli() {
  const candidates = [
    path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js'),
    path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npx-cli.js')
  ];
  for (let i = 0; i < candidates.length; i++) {
    if (fs.existsSync(candidates[i])) return candidates[i];
  }
  return '';
}

const npxCli = resolveNpxCli();
const res = npxCli
  ? spawnSync(process.execPath, [npxCli].concat(args), {
      stdio: 'inherit',
      env: Object.assign({}, process.env, { npm_config_loglevel: 'error' })
    })
  : spawnSync('npx', args, {
      stdio: 'inherit',
      shell: true,
      env: Object.assign({}, process.env, { npm_config_loglevel: 'error' })
    });

process.exit(res.status === null ? 1 : res.status);
