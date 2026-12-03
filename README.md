# 微聊 · 角色扮演 UI（WeiLiao Roleplay UI）

一个**纯离线**的 Android 角色扮演聊天 App：仿微信聊天界面 + 仿社交平台内容模块（里推），
所有内容由**你自己的 AI 接口**生成，不含任何内置服务端。

> **18+ 声明**：本项目面向成年人，用于虚构角色扮演。所有角色均为成年人，内容为虚构创作。
> 本项目与腾讯微信、小红书无任何关联，仅为学习性质的 UI 复刻。
> 使用者需自行承担遵守所在地法律及所用 AI 服务商条款的责任。

## 功能

### 微聊（微信风格聊天）
- 角色卡：人设 / 外貌 / 关系 / 头像，支持一键 AI 生成
- 私聊：流式输出、多气泡连发、图片/视频/语音/位置/红包（用文字描述替代）
- 长按消息：复制 / 查看原图 / 重新生成 / 删除
- **线上 / 线下双模式**
  - 「发起线下见面」由角色自己判断是否答应（可反复邀请，累计 5 次必应）
  - 线下为独立页面：每段 500–800 字叙事、可重新生成 / 删除 / 复制
  - 线上严格禁止动作描写；线下剧情可写回聊天记录（不被线上上下文污染）
  - 结束见面自动生成「见面纪要」，供之后线上对话引用
- **查看原图**：角色发图/视频后可进入独立页面，就画面细节连续提问，回答可重新写 / 复制 / 删除、画面描述可手动修改
- 角色主动发消息（可在设置里开免打扰）
- **记忆管理**：每个角色的聊天 / 见面纪要 / 画面问答互相隔离，可单独清空

### 里推（社交平台模块）
- 双列瀑布流笔记流、笔记详情、用户主页、VIP 模式反差内容
- 笔记 / 评论 / 主页信息由 AI 生成，图片视频用文字描述替代

### AI 与提示词
- **多模型配置**：可保存多套不同厂家的接口（DeepSeek / OpenAI / Kimi / GLM / 硅基流动 / OpenRouter / Ollama…），一键切换
- **系统级提示词全部可编辑**（设置 → 系统级提示词）：线上规则、线下叙事、见面回忆、见面判定、图片生成、视频分镜、画面问答
- 支持变量：`${scene}` `${time}` `${inviteCount}` `${name}` `${kind}`

## 构建

本项目**不使用 Gradle**，用 aapt2 + javac + d8 + apksigner 离线打包。

要求：
- Android SDK（build-tools 36.0.0、platforms/android-37.0）
- JDK 11+（脚本用 `javac --release 11`）
- Node.js（JS 语法门禁）、Python 3（部分辅助脚本，可选）

```powershell
# 1. 设置环境变量
$env:ANDROID_SDK_HOME = "C:\Android\sdk"
$env:JAVA_HOME        = "C:\Program Files\Java\jdk-21"

# 2. 生成一次签名密钥（放在 out/weiliao.keystore，之后一直复用，否则无法覆盖安装）
#    口令/别名见 tools/build.ps1 第 7 步，可自行修改

# 3. 构建
pwsh tools/build.ps1
# 产物：out/weiliao-1.0.apk
```

## 使用

1. 安装 APK，跳过登录
2. **设置 → AI 模型**：添加一套接口（填 baseUrl / API Key / 模型名），保存并「测试连接」
3. 返回首页开始聊天；「设置 → 系统级提示词」可调整全部写作规则

## 隐私

- API Key、聊天记录、角色卡全部保存在**本机 WebView 的 localStorage**，不上传任何服务器
- 唯一的外部请求是**你自己的 AI 接口地址**
- 卸载 App 会清空全部本地数据，请自行备份

## 目录结构

```
app/
  AndroidManifest.xml
  java/com/weiliao/app/   MainActivity（WebView 壳）/ Bridge（AI 流式、kv、复制、相册）
  res/                    图标与资源
  assets/www/             前端（纯 ES5，无框架）
    index.html
    js/  api.js  ui.js  store.js  seed.js  prompts2.js  wefuck.js  worldbooks.js
    css/app.css
    img/                    头像与图标
tools/build.ps1           离线构建脚本
docs/shots/               界面截图
```

## 许可

MIT（见 LICENSE）。仅供学习与个人使用。
