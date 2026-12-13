# Aeroband Studio 1.5.8

- 下护板调音台优先向下展开，允许覆盖和弦轨；四轨均有M（静音）与S（独奏）。
- 静音发送CC11=0、推子禁用但保留值；取消后重发保留值。支持多轨独奏，非独奏轨静音，独立静音优先；重连发送有效混音状态。
- 融合/放克原创吉他改为短切、较长和弦与留白交替；四组轮换句型按当前鼓底鼓/军鼓与贝斯起音选择，保持源网格不移动原素材。
- 高把位D/G/B/e弦紧凑指型优先三音/七音/延伸音，最多三品跨度，跟随前一个指型平滑连接。
- 尾奏第二小节第一拍扫弦力度81（此前105）；时点不变。
- 贝斯原始节奏、滑音组、力度层与连续时钟保持，不做强制量化。
- 吉他仍为原创生成，非Scarbee提取；仅融合和放克。CH8（零索引）、CC0=0、PG83、三技巧力度层与20–30ms扫弦保留。

## 使用与文件
Windows运行build.bat；macOS/Linux运行./build.sh，输出dist/。
含CMakeLists.txt、Source/、ui/离线界面、web-source/及测试、third_party/JUCE与完整WebView2、build.bat/build.sh。

## 音乐参考
https://www.fundamental-changes.com/introduction-funk-guitar-2-video-guitar-lesson/
https://www.fundamental-changes.com/play-funk-guitar-lesson-one/
https://www.premierguitar.com/lessons/digging-deeper-developing-a-funk-guitar-orchestra

## 验证边界
程序测试和模拟MIDI检查不等于真实音源听感；Windows/macOS原生编译需本地运行脚本验证。
