# 预设脚本移除槽位清空段

## 目标
导出的预设 JSON 中不再包含开头的槽位清空行（如 `00 00`、`01 00`…），脚本只保留实际的槽位配置行。

## 改动

1. **src/components/PresetBar.tsx — 导出**
   - 修改 `buildCommands`：只返回 `configLines`，删除 `clearLines` 及其拼接。
   - 导入解析保留对旧格式（含清空段）的容错识别，避免旧预设文件无法导入。

2. **src/components/PresetBar.tsx — 回放**
   - 串口回放逻辑不再依赖清空段；由于导出的 commands 已无清空行，回放直接按序发送全部行。

3. **src/routes/index.tsx**
   - 移除 `SKIP_CLEAR_IN_REPLAY` 调试开关及相关的清空行过滤逻辑（该逻辑已无对象可过滤，且保留会造成混淆）。
   - 保留加载预设时的 UI 复位（`withTilePagesReset`）不变。

## 交付
- 重新打包 `xmos-param-source.zip` 到 `/mnt/documents/`，附改动文件清单。
