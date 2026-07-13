# Sites 部署说明

仓库中的 `apps/dsa-sites` 是现有 Vite WebUI 的 Sites 发布适配层。它不会复制业务页面源码，而是在构建时读取根目录 `static/` 中已经通过测试的 Web 产物，并由 Cloudflare Worker 提供 SPA 深链回退与 API 代理。

## 发布前验证

先构建并验证现有 WebUI：

```bash
cd apps/dsa-web
npm ci
npm run lint
npm run test
npm run build
```

再构建 Sites 适配层：

```bash
cd ../dsa-sites
npm ci
npm run lint
npm run build
```

## API 连接

Sites 运行时不直接承载仓库中的 Python/FastAPI 服务。完整分析、配置、回测、通知和持久化功能需要一套可从公网 HTTPS 访问的后端，并在 Sites 的运行时环境中设置：

```text
API_ORIGIN=https://your-api.example.com
```

浏览器始终请求 Sites 同源的 `/api/*`，Worker 再转发到 `API_ORIGIN`，因此 API 地址和凭据不会编译进前端包。

未设置 `API_ORIGIN` 时，站点会以安全的只读空状态打开：首页、导航和组合页可正常渲染；需要真实后端的写入或分析请求会返回明确的 `503 api_proxy_not_configured`，不会伪造分析结果。

后端应继续按现有部署文档配置认证，并只允许受信任的代理来源。若后端自身还会被直接访问，仍需保留 HTTPS、强密码和访问控制。
