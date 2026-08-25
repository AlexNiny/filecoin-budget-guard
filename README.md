# Filecoin Budget Guard

面向 Filecoin Onchain Cloud / Filecoin Pay 的本地预算控制面。它监控多个 Calibration 钱包的账户健康度，将 Runway、债务、锁仓和钱包余额交给可审计 JSON 策略，并执行 Discord 告警、受限充值和 fail-closed Guard 决策。

## 快速启动

需要 Node.js 22 或更高版本，不需要 Docker。

```bash
npm install
npm run setup
npm run dev
```

`npm run setup` 会：

- 生成管理员密码哈希、会话密钥和独立 Guard Token；
- 写入权限为 `0600` 的本地 `.env`；
- 初始化 `data/budget-guard.sqlite` 与 WAL 模式；
- 在终端显示一次管理员明文密码和 Guard Token。

生产运行：

```bash
npm run build
npm start
```

打开 [http://127.0.0.1:8787](http://127.0.0.1:8787)。生产构建由同一个 Fastify 进程提供 WebUI、REST API、调度器和静态资源。

## 配置钱包与 Discord

链固定为 Filecoin Calibration（chain ID `314159`）。主网或其他 chain ID 会在服务启动时被拒绝。

私钥和 Discord Webhook 不进入数据库。在 `.env` 中添加值：

```dotenv
CALIBRATION_WALLET_ALPHA_PRIVATE_KEY=0x...
DISCORD_BUDGET_ALERTS_WEBHOOK=https://discord.com/api/webhooks/...
```

启动时，系统会自动扫描 `CALIBRATION_WALLET_*_PRIVATE_KEY`，派生地址，并把尚未接入的钱包写入 SQLite 后立即加入监控。自动导入是幂等的，新钱包名称来自变量中的 `*`，且始终保持 Dry-run；只有在 WebUI 明确确认后才能启用真实自动化。可用 `AUTO_IMPORT_ENV_WALLETS=false` 关闭自动导入。

WebUI 仍可手动创建钱包并只保存变量名引用。系统会校验派生地址，但 API 永远不会返回私钥或完整 Webhook URL。如果同一变量对应的私钥被替换后派生出不同地址，系统会拒绝静默改绑并写入 critical 审计事件。

## 策略语义

内置三套可复制模板：

- Alert Only：14 天 warning；7 天或债务 critical；只告警。
- Balanced Guardian：30 天补足至 45 天；3 天或债务阻断；恢复到 7 天以上放行。
- Conservative Treasury：60 天补足至 90 天；14 天或债务阻断；恢复到 30 天以上放行。

策略是 `version: 1` 的 JSON DSL，条件仅支持嵌套 `all` / `any` 和 `lt/lte/eq/gte/gt`，动作仅支持：

- `discord.notify`
- `filecoinPay.topUpToRunway`
- `guard.setState`

金额在数据库和 API 中使用十进制字符串，内部计算全部使用 `bigint`。同一钱包的采样和交易被同一个串行锁保护。多个规则同时命中时，只选最高优先级充值动作，Guard 阻断优先，并把 Discord 消息合并。

充值金额严格按以下约束取最小值：需要金额、单次上限、当日剩余额度、钱包 tUSDFC 扣除保留额后的余额。tFIL gas 不足、金额太小、余额不足或达到当日上限时不会发送交易，只产生 critical 证据。

## Guard API

Guard 使用独立 Bearer Token，不接受管理员 Cookie：

```bash
curl -H "Authorization: Bearer $GUARD_TOKEN" \
  http://127.0.0.1:8787/api/v1/guard/wallets/WALLET_ID
```

返回字段包括 `allowed`、`reason`、`observedAt`、`expiresAt` 和 `snapshotId`。最新快照超过 90 秒、缺失，或监控 degraded 时自动 fail-closed。

Guard 只能约束主动调用此 API 的存储应用；它不能阻止其他持有同一私钥的系统直接发起链上操作。

## 验证

```bash
npm run check
npm test
npm run build
npm run test:e2e
```

Calibration 只读 smoke test：

```bash
SMOKE_WALLET_ADDRESS=0x... npm run smoke:read
```

最小写入 smoke test 必须使用专用测试钱包，并显式提供私钥与金额：

```bash
SMOKE_WALLET_ADDRESS=0x... \
SMOKE_PRIVATE_KEY=0x... \
SMOKE_AMOUNT_USDFC=0.01 \
npm run smoke:write
```

写测试使用 `depositWithPermit()` 并等待链上确认，不会修改 Operator allowance。

## API 概览

- `/api/v1/auth/*`
- `/api/v1/wallets/*`
- `/api/v1/policies/*` 与 `/:id/simulate`
- `/api/v1/templates` 与 `/:id/copy`
- `/api/v1/webhooks/*` 与 `/:id/test`
- `/api/v1/dashboard`
- `/api/v1/events`、`/api/v1/actions`
- `/api/v1/system`
- `/api/v1/guard/wallets/:walletId`

相关官方文档：[Filecoin Pay Overview](https://docs.filecoin.cloud/core-concepts/filecoin-pay-overview/)、[Payment Operations](https://docs.filecoin.cloud/developer-guides/payments/payment-operations/)、[Getting Started](https://docs.filecoin.cloud/getting-started/)、[Calibration Explorer](https://pay.filecoin.cloud/calibration)。

## v1 边界

- 仅 Calibration、tUSDFC 支付和 tFIL gas。
- 不支持提现、Rail 终止、主动结算或 Operator allowance 修改。
- 原始快照保留 90 天；默认 30 秒采样并带 jitter。
- RPC 连续失败三次后标记 degraded，暂停策略动作并尝试 Discord 告警。
