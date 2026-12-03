/* 预置数据：角色 / 朋友圈 / 提示词 / 菜单 */
window.SEED = {
  me: { id: 'me', name: 'di', wxid: 'dzmm-8960a9c', avatar: 'img/av_me.jpg', signature: '今天也要漂漂亮亮地见你。', region: '南京' },

  characters: [
    {
      id: 'c1', name: '顾允青', wxid: 'dontlikeu', gender: '女', relation: '朋友',
      region: '南京', signature: '今天也要漂漂亮亮地见你。', avatar: 'img/av_guyunqing.jpg',
      appearance: '黑长直发，化妆高手，泪痣，锁骨精致，气质美丽大方。',
      persona: '非常喜欢你，对你有求必应，非常珍惜和你聊天的机会，每次都会回复很多内容。',
      relations: [{ targetId: 'c2', label: '亲亲好闺蜜' }], unread: 1
    },
    {
      id: 'c2', name: '苏念', wxid: 'sunian_07', gender: '女', relation: '朋友',
      region: '杭州', signature: '我有点想把海画下来。', avatar: 'img/av_sunian.jpg',
      appearance: '短发，白衬衫，抱着白猫，安静清冷。',
      persona: '话不多但很黏你，喜欢画画和看海，说话软软的。',
      relations: [{ targetId: 'c1', label: '亲亲好闺蜜' }], unread: 0
    },
    {
      id: 'c3', name: '李言责', wxid: 'liyanze_0', gender: '男', relation: '朋友',
      region: '北京', signature: '别笑，忧郁王子也是王子。', avatar: 'img/av_liyanze.jpg',
      appearance: '银色短发，黑夹克，戴银链，眼神散漫。',
      persona: '自封忧郁王子，嘴硬心软，喜欢拿自己开玩笑。',
      relations: [], unread: 0
    }
  ],

  chats: {
    c1: [
      { role: 'date', text: '5月7日 13:18' },
      { role: 'ai', text: '你今天忙不忙呀，我本来想忍一下不找你的，但还是忍不住。', ts: '13:18' },
      { role: 'me', text: '怎么啦？', ts: '13:21' },
      { role: 'date', text: '5月7日 13:23' },
      { role: 'ai', text: '我刚试了厚黑，真的好喜欢，感觉整个人都亮起来了。', ts: '13:23' },
      { role: 'date', text: '5月7日 13:31' },
      { role: 'ai', text: '我刚发的那条你看到了吗！厚黑真的很神。', ts: '13:31' },
      { role: 'ai', text: '[图片]傍晚的海边，风把头发吹得有点乱，手里举着一杯冰美式，背光，笑得眯起眼睛。', ts: '13:40' },
      { role: 'ai', text: '[视频]十秒钟的浪花拍在礁石上，水雾溅起来，我笑着往后退，镜头晃得有点抖。', ts: '13:41' },
      { role: 'ai', text: '你今天忙不忙呀？[[MSG]]我本来想忍一下不找你的[[MSG]]但还是忍不住。[[MSG]][表情]🥺', ts: '13:42' }
    ],
    c2: [
      { role: 'date', text: '5月6日 21:02' },
      { role: 'ai', text: '我有点想把海画下来。', ts: '21:02' }
    ],
    c3: [
      { role: 'date', text: '5月6日 10:45' },
      { role: 'ai', text: '别笑，忧郁王子也是王子。', ts: '10:45' }
    ]
  },

  moments: [
    {
      id: 'm0', charId: 'c1', time: '5月8日 20:10',
      text: '今天风好大，但还是想在海边坐一会儿。\n[图片]海边的黄昏，云被烧成橘红色，我坐在防波堤上，头发被风吹得乱七八糟。\n[视频]十几秒的晚霞延时，海面碎金一样闪，远处有船慢慢开过去。',
      image: '', likes: ['c2', 'c3'],
      comments: [
        { charId: 'c2', text: '这个色调太喜欢了' }
      ]
    },
    {
      id: 'm1', charId: 'c1', time: '5月7日 13:22',
      text: '厚黑就是永远的神！！我永远喜欢厚黑',
      image: 'ph', likes: ['c1', 'c2', 'c3'],
      comments: [
        { charId: 'c3', text: '确实感觉穿上很可爱' },
        { charId: 'c2', text: '030' }
      ]
    },
    {
      id: 'm2', charId: 'c3', time: '5月6日 10:45',
      text: '我是忧郁王子/.',
      image: 'ph', likes: ['c3'],
      comments: [
        { charId: 'c2', text: '你犯病了吧。' },
        { charId: 'c3', text: '你不懂哥的忧伤。', replyTo: 'c2' }
      ]
    },
    {
      id: 'm3', charId: 'c2', time: '5月5日 16:00',
      text: '好喜欢蔚蓝的海，终于我也来到了海边！',
      image: 'img/photo_sea.jpg', likes: ['c1', 'c2', 'c3'],
      comments: [
        { charId: 'c1', text: '下次带上我啊！！！' },
        { charId: 'c2', text: '好哦宝宝', replyTo: 'c1' }
      ]
    }
  ],

  // 发现页菜单
  discover: [
    { group: 0, key: 'channels', label: '视频号', icon: 'icons/tab_discover_on.png', right: '' },
    { group: 0, key: 'live', label: '直播', icon: 'icons/d_live.png', right: '直播中' },
    { group: 1, key: 'scan', label: '扫一扫', icon: 'icons/d_scan.png' },
    { group: 1, key: 'shake', label: '摇一摇', icon: 'icons/d_shake.png' },
    { group: 1, key: 'nearby', label: '附近', icon: 'icons/d_nearby.png' },
    { group: 2, key: 'look', label: '看一看', icon: 'icons/d_look.png' },
    { group: 2, key: 'search', label: '搜一搜', icon: 'icons/d_search.png' },
    { group: 3, key: 'shop', label: '购物', icon: 'icons/d_shop.png' },
    { group: 3, key: 'game', label: '游戏', icon: 'icons/d_game.png' }
  ],

  // 我 页面菜单
  meMenu: [
    { group: 0, key: 'service', label: '服务', icon: 'icons/m_service.png' },
    { group: 1, key: 'fav', label: '收藏', icon: 'icons/m_fav.png' },
    { group: 1, key: 'moments', label: '朋友圈', icon: 'icons/m_moments.png' },
    { group: 1, key: 'wallet', label: '卡包', icon: 'icons/m_wallet.png' },
    { group: 1, key: 'emoji', label: '表情', icon: 'icons/m_emoji.png' },
    { group: 2, key: 'settings', label: '设置', icon: 'icons/m_settings.png' }
  ],

  // 系统级提示词
  // 多模型配置：预置厂家模板
  modelPresets: [
    { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
    { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
    { label: '月之暗面 Kimi', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
    { label: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
    { label: '硅基流动', baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-7B-Instruct' },
    { label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'anthropic/claude-3.5-haiku' },
    { label: '本地 Ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5' }
  ],

prompts: [
    {
      key: 'chatFormat', title: '聊天回复格式要求',
      body: '消息后面加分隔符[[MSG]]，例如：好，我看看。[[MSG]]这个地方我觉得可以再调一下。[[MSG]]不要重复同一句话，不要解释你是AI。你可以把一句话拆成 2 到 4 条短消息连着发，每条之间用 [[MSG]] 分隔；也可以单独发一条表情，格式为 [表情]😀（只放一个或两个表情，不要配文字）。如果要发图片或视频，必须单独占一行输出：[图片]画面描写 或 [视频]画面描写。\n【图片/视频这条只写画面，不许写任何台词、对话、心理活动、撒娇或解释性的话】，只描述镜头里能看到的东西：人物（发型、衣服、表情、姿势）、动作、所在场景、背景细节、光线与色调、构图和镜头角度。描写要细致，80到160字，像摄影描述一样具体；不要出现“我”“你”之外的对话，不要写“别嫌我拍得不好”这类话。不要输出链接、不要用markdown、不要再用括号补充说明。如果想说话，另起一条消息说。如果角色想发红包，只能单独输出完整格式：[发送红包-红包附言:(此处是附言)-红包金额:(此处是金额)]，不要在红包格式中加入[[MSG]]或换行；红包附言只能用中文、英文字母或数字，不能有空格、标点、符号、emoji、颜文字，金额不得超过20000。${contactHiddenPrompt(id)}${userHiddenPrompt()}'
    },
    {
      key: 'momentReply', title: '朋友圈评论回复',
      body: '你是朋友圈动态作者「${poster}」。动态内容：${post.text}。用户「${state.me.name}」评论：${commentText}。最近聊天上下文：${recent || "暂无"}。${setting}请自然回复这条评论，25到60字，不要写括号里的动作描写，只写说的话本身，不要带"${poster}回复${state.me.name}"这样的前缀。'
    },
    {
      key: 'aiCommentPlayer', title: 'AI给玩家朋友圈的评论',
      body: '你是「${actor.name}」，正在评论玩家发的一条朋友圈。朋友圈内容：${post.text}。你和玩家的关系：${mutual}。最近聊天：${recent || "暂无"}。${contactHiddenPrompt(actorId)}请像真实微信评论区一样写一条评论，20到50字，不要解释，不要带引号。不要写任何括号里的动作描写（例如“（低头摸了摸猫耳朵）”），只写说的话本身。'
    },
    {
      key: 'aiReplyFollow', title: 'AI回复玩家朋友圈下的追评',
      body: '评论区回复了一句。朋友圈内容：${post.text}。最新评论：${latestComment}。当前评论区全部内容：${thread || "暂无"}。最近你和玩家的私聊：${recent || "暂无"}。${contactHiddenPrompt(actorId)}请像真实微信评论区一样回复玩家这条回复，25到60字，不要带引号。不要写任何括号里的动作描写，只写说的话本身。'
    },
    {
      key: 'relComment', title: '有关系角色评论角色朋友圈',
      body: '你是「${actor.name}」，正在评论「${author.name}」刚发的朋友圈。你和对方的关系：${mutual}。朋友圈内容：${post.text}。最近聊天：${recent || "暂无"}。你的角色设定：${contactHiddenPrompt(actorId)}发朋友圈角色设定：'
    },
    {
      key: 'relReply', title: '有关系角色回复评论区',
      body: '你和对方的关系：${mutual}。朋友圈内容：${post.text}。用户「${state.me.name}」刚回复：${latestComment}。当前评论区全部回复：${thread || "暂无"}。用户与你的私聊：${userRecent || "暂无"}。你的角色设定：${contactHiddenPrompt(actorId)}发朋友圈角色设定：'
    },
    {
      key: 'scenePrompt', title: 'AI发照片朋友圈：总结绘图场景',
      body: '你要把最近聊天总结成AI绘图提示词。角色：${actor.name}。最近聊天：${recent || "普通日常聊天"}。${contactHiddenPrompt(actorId)}只输出适合画面的英文单词或短语，全部用英文逗号分隔，不要句子，不要中文，不要编号，不要换行。'
    },
    {
      key: 'captionPrompt', title: 'AI朋友圈配文',
      body: '你是「${actor.name}」，要发一条微信朋友圈。最近聊天：${recent || "暂无"}。图片场景提示词：${scene}。${contactHiddenPrompt(actorId)}请写一条符合这个情景的朋友圈配文，30到70字，自然像本人发的，不要解释，不要带引号，不要写括号里的动作描写。'
    },
    {
      key: 'textPrompt', title: 'AI纯文字朋友圈正文',
      body: '你是「${actor.name}」，要发一条微信纯文字朋友圈。最近聊天：${recent || "暂无"}。${contactHiddenPrompt(actorId)}请写一段较长的朋友圈正文，100到200字，像真实的人在记录心情或近况，内容要和最近聊天有关，自然、有细节，不要解释，不要带引号。'
    }
  ],

  defaultSettings: {
      profiles: [],
      activeProfile: '',
      dnd: false,
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-chat',
    temperature: 0.9,
    maxTokens: 1024,
    stream: true,
    imageModel: 'anime · 1:1',
    systemPrompt: '你现在扮演微聊里的一个真实的朋友，不要暴露自己是AI，回复口语化、简短，符合角色人设。',
    apiType: 'openai'
  },
  emojis: ['😀','😄','😁','😆','😊','😍','🥰','😘','😜','🤪','😝','🤔','😅','😂','🤣','😭','😢','🥺','😤','😡','😱','😴','🤗','🙄','😏','😎','🤓','🥳','😇','🙃','😉','🤭','👀','💕','💔','👍','👏','🙏','💪','🌹','🎁','🍰','☕','🌙','✨','🔥','🎵','📷','🎬','❤️','💬'],

  // 没有 API 时，朋友圈刷新用的兜底文案
  cannedMoments: [
    '今天的心情像天气一样，说变就变，但还好最后是晴天。',
    '刚吃完一碗热汤面，整个人都活过来了。\n[图片]冒着热气的搪瓷碗，葱花浮在汤面上，筷子搁在碗沿，桌角有一小碟辣酱。',
    '忙了一天，终于能躺下了。\n[视频]卧室只开了床头灯，被子软塌塌地堆着，手机屏幕的光打在墙上，晃了一下。',
    '路过花店，忍不住买了一小束。\n[图片]牛皮纸包着的洋桔梗，花瓣上还有水珠，放在自行车筐里，背景是傍晚的街道。',
    '有些话不说也没关系，反正你都懂。',
    '周末打算做点什么？我已经开始期待了。\n[图片]阳台上晒着的白衬衫，风把衣角吹起来，旁边一盆长疯了的绿萝。',
    '突然很想吃小时候那种五毛钱的冰棍。'
  ],

  // 角色主动搭话的兜底语料
  proactiveLines: [
    '在干嘛呢？',
    '突然想起你了。',
    '今天好累啊…',
    '吃饭了吗？',
    '[表情]🥺',
    '刚刚看到一件很适合你的东西。',
    '睡了吗？',
    '我今天心情不错，想跟你分享一下。',
    '[表情]😊',
    '你怎么又不理我。'
  ]
};

