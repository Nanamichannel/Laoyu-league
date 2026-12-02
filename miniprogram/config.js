// 头像服务配置：留空则退回「仅本机存储」模式。
// 填好后记得在 微信公众平台 → 开发管理 → 服务器域名 里配置：
//   request 合法域名   : https://你的域名
//   uploadFile 合法域名: https://你的域名
module.exports = {
  // 例：'https://league.example.com'（必须 HTTPS、必须已备案）
  API_BASE: '',
  // 微信云开发环境 ID（例：'laoyu-prod-3gkxxxx'）。填了就不走 API_BASE，直接用云数据库
  CLOUD_ENV: 'dbsyps-d4gmdz5ntff583e25',
  // 与服务器环境变量 UPLOAD_TOKEN 保持一致，防止陌生人往你的服务器传图
  UPLOAD_TOKEN: ''
};
