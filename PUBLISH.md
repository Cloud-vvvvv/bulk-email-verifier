# 发布步骤（Wei 确认后执行，本文件不含任何账号凭据）

状态：**本地已建好，未发布。** 账号 v-cloud，收款/KYC 情况以 Console 实测为准。

## 1. 推送代码（二选一）
- A. Apify CLI：`npm i -g apify-cli` → `apify login`（Wei 本人输 token）→ 本目录 `apify push`
- B. GitHub：把本目录推到 Wei 的 GitHub 仓库，Console 里 Create Actor → From Git repository

## 2. Console 配置
- Actor 设置：内存 256 MB（actor.json 已默认），超时 3600s
- 先用默认输入（user@gmail.com / info@company.com / someone@gmial.com / test@mailinator.com）跑一次，确认 dataset 有 4 行：gmail 应为 valid、info@ 应为 risky（role-based）、gmial 应给出 typoSuggestion、mailinator 应为 risky（disposable）
- 再跑一组含明显语法错误（如 `not-an-email`）的输入，确认该行 dnsChecked=false 且未产生 email-verified 计费事件

## 3. Monetization（Pay-per-event）
- Console → Actor → Monetization → Pay per event
- 新建事件名必须与代码一致：`email-verified`
- 定价（每封已做 DNS 检查的邮件；语法错误行不计费、重复地址去重后不计费、DNS 超时的 unknown 行计费）：
  - Free 档 $0.0003/封（**$0.30 / 1,000 封**）
  - Bronze $0.00027（$0.27 / 1k），Silver $0.00024（$0.24 / 1k），Gold $0.0002（$0.20 / 1k）
- 保留 `apify-actor-start` 默认事件价即可
- 利润公式：0.8 × 事件收入 − 平台成本；本 Actor 256MB、纯 DNS 且同域名有缓存，单封算力成本可忽略
- 只有付费计划用户的运行计入收益；免费用户不产生收入也不扣成本
- 提现：PayPal/Wise $20 起、月结，须先完成 KYC 身份验证

## 定价依据（竞品对照，2026-11-30 口径）
- BounceVerify：Free $0.89/1k、Gold $0.65/1k；累计 9,685 用户、近 30 天 3,135 用户（dev.to 数据，2026-11-30）
- subimpact lite：$0.25/1k
- 本 Actor Free $0.30/1k、Gold $0.20/1k：明显低于 BounceVerify，Gold 档低于 subimpact lite；Free 档略高于 subimpact lite，靠「语法错误免费 + 诚实标注无 SMTP + typo 建议」做差异化，不打纯价格战
- 注意：竞品数字为调研时点快照，发布前应在 Store 页面复核一遍现价再定稿

## 4. Store 上架
- 标题/描述已写在 actor.json 与 README（英文营销文案，关键词 email verifier / email validator / bounce check）
- 标题与描述已明确标注 No SMTP / syntax+DNS only，不宣称能验证邮箱存在——这是诚实定位，也是与夸大宣传竞品的区隔，勿在上架时改掉
- 分类建议：Lead generation / Marketing / Developer tools
- 发布到 Store 后用付费账号视角检查定价展示；观察 2 周运行量与搜索词

## 风险与诚实预期
- Store 已有 10 万+ Actor；email verifier 是成熟品类（BounceVerify 近 30 天 3,135 用户说明有真实需求），但头部竞品已有口碑与存量用户，新 Actor 冷启动靠低价 + 诚实定位，未必能分到流量
- 中位数开发者收入接近 $0；本 Actor 定位是「低价长尾 + 与已有 4 个 Actor 互相导流」，不是收入承诺
- 一次性域名列表为内嵌 80+ 常见域名快照，会随时间过期；若有真实用户量，再考虑定期更新列表
- 纯公开 DNS 查询，无登录态、不调用第三方验证 API、不违反目标站条款；不做 SMTP 探活，不宣称邮箱存在
