# QQ-agent 源码摘取

来源：QQ-agent Luo 包内的 `resources/app`，包内版本 0.4.9.1。
原作者：Kondius，Copyright (c) 2026 Kondius。摘取部分采用 MIT，完整原文见同目录 `LICENSE`。

| 本地文件 | 上游文件 | 调整 |
| --- | --- | --- |
| `md-to-plain.js` | `src/md-to-plain.js` | 按 Unicode 码点分割，鱼缸调用时使用 1800 字上限；保留代码答案的原文 |
| `stickers.js` | `plugins/sticker/lib/stickers.js` | 摘取条目规范化、精确查找、列表搜索等纯函数；账号可见性与存储交由鱼缸 |
| `frames.js` | `plugins/video-frames/frames.js` | 增加取消、隐藏子进程、协议/格式限制、独立临时文件名、尺寸上限；采样各时间区间中点；绝对路径下寻找同目录 ffprobe |

`../../qq-reply.js` 的有界气泡间隔参考上游 `src/sender.js`。连接校验、权限、HOME 存储、发送回执和中断由鱼缸实现。未移植上游完整发送队列、模型循环、人格、记忆、WebUI、插件加载器、自动群聊与桌面运行时。

没有打包上游的用户配置、历史、模型密钥、QQ 登录数据、表情图片或 ffmpeg 二进制。ffmpeg/ffprobe 由使用者环境提供。
