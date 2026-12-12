# Aeroband Studio 1.4.0

- 黑胶碟片接入真实鼓 MIDI：从 Groove Monkee Mega Pack GM 组合 5 风格 × 10 碟（爵士 Jazz GM、摇滚 Contemporary Rock GM、放克 Retro Funk GM、流行 Ballads GM、蓝调 Blues Rock GM），音符原样取自 GM 文件，只做段落裁切/循环。
- 段落：INTRO A 1 小节（4/4 为 4 拍）、INTRO B 半小节、主歌 4 小节、副歌 4 小节、FILL 1 小节、OUTRO。爵士与少量无尾奏素材的碟片，OUTRO 取主歌首拍重音。
- 试听：3 小节主歌 + OUTRO 自动停止；播放选中：INTRO A 后主歌循环；手动停止在下一拍拼 OUTRO。全部播放互斥。
- 踏板“鼓机”改为主选项，子选项 开/关、主歌、副歌。测试阶段不向琴发送指令，只驱动碟片 MIDI。主歌中再踩主歌：FILL 落在小节线后回到主歌；前奏中切段落会等前奏结束。
- BPM 踩钉同时用于碟片速度。
- 碟片中心黑圈内、数字上方显示拍号；机壳按键改为“碟片 / 风格”横排；中文下显示“MIDI 输出”。
- 原生 MIDI OUT 允许 CH10 全部音符关闭消息（停止清音）。
