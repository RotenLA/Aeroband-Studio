# Serial Command Helper

我不是很懂matlab，同事说这么用，没有看的很懂，以下是聊天记录：
“
用老的协议就可以

不用他们的新协议

这里改成115200

%% 
% 发送命令到串口(Tile0 命令格式：CD0ABEF， Tile1 命令格式：CD1ABEF)
% (Tile1为第一路I2S，Tile0为第二路I2S)
% 第一路算法编号：1: Amp, 2: Cab, 3: Comp, 4: Chorus, 5: Delay, 6: EQ, 7: reverb, 8: Dist, 9: GuitarEQ, 10: ISP_NG, 11: Tremolo, 12: AutoPan 
% 打开几个算法命令...EF0x(比如三个...EF03 =1 2 3, 如果清除所有算法发送...EF00=0)
% 第二路I2S数据格式为固定三个算法3 band comp + EQ + Reverb, 
% 命令如果算法全关：CD0ABEF00=0，如果只开压缩：CD0ABEF03=1 0 0，只开EQ：CD0ABEF03=0 2 0，
% 只开混响：CD0ABEF03=0 0 3，全开CD0ABEF03=1 2 3，开两算法对应的格式写两个对应的编号
 command = 'CD1ABEF00=0'
% command = 'CD0ABEF03=1 2 3'
writeline(s, command);
% cmd_bytes = uint8(command);             % 不加终止符
%
% % 发送原始字节
% write(serialObj, cmd_bytes, "uint8");

% 稍作延迟后读取串口响应
pause(0.5);
bytes_available = s.BytesAvailable;  % 获取串口缓存中可读取的字节数
if bytes_available > 0
    response = read(s, bytes_available, "char");  % 读取所有可用的字节
    disp(response);  % 显示响应
else
    disp('没有可用数据');
end

然后用这一段代码跑

v023板子可以这么调么？

可以

ok

烧我这边的老的协议就行

我估计今天搞不定至少得周一吧

加载新.m，用上面的代码跑对吧

是的
”

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://xmos-param.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/ae13f346-d7b8-4613-b7b7-0541f44caa21).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
