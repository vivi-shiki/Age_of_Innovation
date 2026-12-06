# 从 BGA 日志生成开局种子

在项目根目录运行：

```powershell
npm run bga:seed -- "E:\work\innovation\bga_logs\bga_table_949786771_raw.json" "E:\work\innovation\bga_logs\949786771.seed.json"
```

支持原始 `.json` 和 `.json.gz`。输出文件已存在时拒绝覆盖；原始日志保持不变。只有完整校验成功才写出结果。

输出包含 `seed`、`config`、`players`（BGA 玩家 ID 与项目座位的对应关系）和提示。种子本身只含开局配置，不含玩家个人资料或完整原始日志。

## 在项目里使用

本地试玩页面现有「随机种子」输入框可以粘贴输出的 `seed` 字段。开局设置必须与 `config.options` 相同；不一致会显示错误。

949786771 的设置：4 人、基础地图 `aoi-base`、普通轮抽、逆蛇形、开启派系强化包、关闭 DIY 平衡、关闭过去与未来扩展。座位依次为 seiya0731、Sertuy、DonChisciotte96、Kira1701。

程序使用已有引擎入口：

```ts
const generated = generateBgaSeed(raw);
const initial = createGame(generated.config.options, generated.seed);
// 已转换的指令仍用原有 replay({options, seed, moves, ...})，不注入 GameState。
```

`generateBgaSeed` 位于 `apps/backend/src/import/bgaSeed.ts`；`createSetupSeed`、`decodeSetupSeed`、`validateSetupSeedConfig` 从 `@aoi/engine/aoi` 导出。

## 还原范围

恢复轮抽前的地图、起始座位与顺序、四类轮抽池、书本行动、六轮计分及末轮附加计分、能力板位置和创新板位置。BGA 快照已经选走的轮抽板归属会被重置，随后由行动指令重新选择。玩家初始资源、建筑和决策均由本地引擎正常生成。

这是带 `aoi-setup-v1:` 前缀的配置种子，是对已知布局的可逆编码，不是反推原来的 32 位随机数。普通字符串仍走原随机算法。

## 输入要求与限制

- BGA 原始导出必须包含 `initial_state` 和 `raw_logs.data.data`，不能只提供裁剪后的核心事件。
- 目前转换器支持已核对的 `g_10.1.0 / m_10.0.0`、普通轮抽模式 5、3—5 人；实际样本验证覆盖现有 74 局四人局。
- 快照必须处于轮抽阶段 `gamestate.id = 151`（此时 BGA 的 `current_round` 已为 1）。必须保留所有轮抽候选、48 个能力板实例、创新板、计分板、完整地图，以及 `firstPlayerChosen` 和首次完整轮抽事件。
- 引擎配置种子不支持两人中立派系、固定组合、全摆轮抽、扩展或 DIY。未知板块、地图、数量、版本或计分排列会报错，不会用随机配置填补。
- 该功能只解决「从同一个开局开始」的问题。BGA 的结果通知还需要转换为本地 `Move`，之后逐步核对资源、棋盘和最终分数。未实现 BGA 撤销事件转换。

## 已验证

949786771 的真实前 29 条指令可直接交给原有 `replay`，到达第 1 轮行动阶段，金币和三个能量碗共 16 项数值与原始日志一致。修正了旧试转脚本中回合计分板 7—11 的映射，旧的外部试转文件仅作为历史诊断，新的 `native_prefix.json` 使用正确布局。

测试另用生成的种子续走至六轮结束，再重放核对完全一致；这一段是测试行动，**不是原局剩余行动**。因此不能把这次种子生成成功称为原局完整回放成功。
