/* ============================================================
   里推 WeFuck v4 —— 小红书格式 + AI 生成内容
   · 首页：双列笔记流（推荐/关注/附近）
   · 详情：图片区在上（首图 + 共N张）、正文/tag/搜索/时间、评论区、底部「对话窗口」
   · 主页：小红书式（头图/头像/小红书号/IP/关注粉丝获赞/简介/关注发私信）
   · 私信：每个博主都能聊（2–5 条连发 / 图片·语音·位置 / 红包）
   · VIP：同一博主专属主页信息 + 专属笔记，写作依据取世界书
   边界：成年人、双方自愿；越界内容改写为暗示与留白
   ============================================================ */
(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function each(a, f) { for (var i = 0; i < a.length; i++) f(a[i], i); }
  function toast(t) { window.__UI && window.__UI.toast(t); }
  function go(p, a) { window.__UI && window.__UI.go(p, a); }
  function back() { window.__UI && window.__UI.back(); }
  function S() { return window.Store.state; }
  function save() { window.Store.save(); }
  function rnd(a) { return a[Math.floor(Math.random() * a.length)]; }
  function nfmt(n) { n = Number(n) || 0; return n >= 10000 ? (n / 10000).toFixed(1) + '万' : String(n); }
  function nowTs() { var d = new Date(); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  var genTimer = null, GEN_TIMEOUT = 75000;

  /* 网络女生头像（真实照片占位库，加载失败回落本地图） */
  /* 头像加载失败：先换一个网络图源，再回落本地 */
  window.__avErr = function (img, seed) {
    try {
      if (!img.getAttribute('data-f1')) {
        img.setAttribute('data-f1', '1');
        img.src = 'https://picsum.photos/seed/av' + (Math.abs(seed || 1) + 11) + '/300';
        return;
      }
    } catch (e) {}
    img.onerror = null;
    img.src = localAv(seed || 0);
  };

  function avatarFor(seed) {
    var n = Math.abs(parseInt(seed, 10) || (Date.now() % 89));
    return 'https://randomuser.me/api/portraits/women/' + (n % 89 + 1) + '.jpg';
  }
  var LOCAL_AV = ['img/av_guyunqing.jpg', 'img/av_sunian.jpg', 'img/av_liyanze.jpg', 'img/av_guyunqing_sm.jpg'];
  function localAv(seed) { return LOCAL_AV[Math.abs(parseInt(seed, 10) || 0) % LOCAL_AV.length]; }
  /* 昵称池：保证每个博主名字不一样 */
  var NAME_POOL = ['薄荷加冰', '南栀', '晚风不及你', '糖分超标', '江雾', '半糖去冰', '一颗小行星', '林间有鹿',
    '温酒', '清补凉', '椰奶冻', '不吃香菜', '云野', '小满', '桃子汽水', '雾岛', '阿栀', '深夜电台',
    '早睡失败了', '柠檬气泡', '被子精', '不困', '海盐可可', '山茶花开', '晚九', '阿司匹林', '橘子汽水',
    '一只鹿', '小饼干', '苏打水', '南风知我意', '猫系少女', '雨天不带伞', '八月长安', '橘生淮南'];
  function nextName(taken) {
    var wf = ensure();
    wf.nameIdx = (wf.nameIdx || 0);
    for (var k = 0; k < NAME_POOL.length * 2; k++) {
      wf.nameIdx = (wf.nameIdx + 1) % NAME_POOL.length;
      var nm = NAME_POOL[wf.nameIdx];
      if (!taken[nm] && !wf.authors['a_' + nm]) return nm;
    }
    return '博主' + ((Date.now() + Math.floor(Math.random() * 999)) % 10000);
  }
  /* 统一走流式通道（聊天在用的那条，已验证可用）；失败再退回 once */
  function aiText(messages, cb, err) {
    function retryOnce(reason) {
      // 流式拿到空串时，用一次性请求再试一次
      if (window.AI && window.AI.once) {
        window.AI.once(messages, function (t2) {
          if (String(t2 || '').trim()) cb(t2);
          else err && err(reason || '接口返回为空');
        }, function (e2) { err && err(e2 || reason); });
      } else {
        err && err(reason);
      }
    }
    if (window.AI && window.AI.stream) {
      window.AI.stream(messages, function (txt) {
        if (!String(txt || '').trim()) { retryOnce('接口返回为空'); return; }
        cb(txt);
      }, function (e) {
        // 流式失败：退回一次性请求（若可用）
        if (window.AI.once) {
          window.AI.once(messages, cb, err);
        } else {
          err && err(e);
        }
      });
      return;
    }
    if (window.AI.once) { window.AI.once(messages, cb, err); return; }
    err && err('没有可用的 AI 通道');
  }

  /* 去掉 AI 残留的分隔符噪音 */
  function cleanTxt(t) {
    return String(t == null ? '' : t)
      .replace(/\[\[MSG\]\]/gi, ' ')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\s*\n\s*/g, '\n')
      .trim();
  }
  /* 名字首字头像：按昵称哈希取色，天然唯一、离线可用 */
  function avChar(name) { var s2 = String(name || '').trim(); return s2 ? s2.charAt(0) : '博'; }
  function avHue(name) { var h = 0, s3 = String(name || ''); for (var i = 0; i < s3.length; i++) h = (h * 31 + s3.charCodeAt(i)) % 360; return h; }
  function avHtml(name, cls) {
    var h = avHue(name);
    return '<span class="chav ' + (cls || '') + '" style="background:linear-gradient(135deg,hsl(' + h + ',72%,64%),hsl(' + ((h + 46) % 360) + ',74%,46%))">' + esc(avChar(name)) + '</span>';
  }
  function uid(p) { return p + Date.now() + Math.floor(Math.random() * 999); }
  function isMockAt() { return /(?:^|[?&])mock=[123]/.test(location.search); }
  function hasApi() { var s = S().settings; return !!(s && s.baseUrl && s.apiKey); }

  /* ================= 预置世界书（来自使用者素材） ================= */
  function defaultWorldbook() {
    var out = [];
    try {
      var ex = window.WB_EXAMPLES && window.WB_EXAMPLES.examples;
      if (ex && ex.length) {
        each(ex, function (pack) {
          each(pack.entries || [], function (e) { out.push(e); });
        });
      }
    } catch (e) {}
    return out;
  }
  function worldbookText() {
    var wf = ensure();
    var parts = [];
    each(wf.worldbook || [], function (e) {
      if (e.constant === true && e.content) parts.push(e.content);
    });
    return parts.join('\n\n');
  }

  /* ================= 状态 ================= */
  function ensure() {
    var s = S();
    if (!s.wf) {
      s.wf = {
        ageOk: false, vip: false, adultPrompt: '',
        worldbook: defaultWorldbook(),
        authors: {}, notes: [], notesVip: [], chats: {},
        talk: {}, comments: {}, pending: false
      };
      save();
    }
    var wf = s.wf;
    if (!wf.worldbook) wf.worldbook = defaultWorldbook();
    if (!wf.authors) wf.authors = {};
    if (!wf.notes) wf.notes = [];
    if (!wf.notesVip) wf.notesVip = [];
    if (!wf.chats) wf.chats = {};
    if (!wf.talk) wf.talk = {};
    if (!wf.comments) wf.comments = {};
    if (!wf.follows) wf.follows = {};
    // 上次生成若中断（App 被关/切后台），pending 会留在存档里，这里自动复位，避免永久「生成中」
    if (wf.pending && (!wf.pendingAt || (Date.now() - wf.pendingAt) > 120000)) {
      wf.pending = false;
      wf.pendingAt = 0;
      wf.lastErr = '上次生成中断了，已自动复位，可以重试';
      save();
    }
    return wf;
  }
  function pool() { var wf = ensure(); return wf.vip ? wf.notesVip : wf.notes; }
  function findNote(id) {
    var wf = ensure();
    var a = [wf.notes, wf.notesVip];
    for (var p = 0; p < 2; p++) for (var i = 0; i < a[p].length; i++) if (a[p][i].id === id) return a[p][i];
    return null;
  }
  function authorOf(note) {
    var wf = ensure();
    return wf.authors[note.authorId] || { id: note.authorId, name: '匿名', xhsId: '000', ip: '未知', fans: '0', bio: '', avatar: 'img/av_me.jpg', cover: 'linear-gradient(150deg,#2b2f3a,#5a3a4a)' };
  }

  /* ================= 提示词 ================= */
  function modeRule() {
    var wf = ensure();
    if (!wf.vip) return '当前为【普通模式】：不涉及性内容；写日常、情绪、光影与暧昧的边缘。';
    var extra = String(wf.adultPrompt || '').trim();
    var base = '当前为【VIP 成人模式】。以「暗示」和「氛围」为核心：写光线、距离、布料、呼吸、没说出口的半句话；'
      + '除非作者另有要求，否则不写露骨身体描写。';
    if (extra) return base + '\n【作者补充要求】\n' + extra;
    return base;
  }

  function systemFor(extra) {
    var wb = worldbookText();
    var s = '你在一个虚构的「作品发布平台」模拟界面里生成内容；玩家是浏览平台的人。\n'
      + modeRule() + '\n'
      + '写作：电影镜头式、具体、有画面感；不写旁白，不解释你是 AI。\n';
    if (wb) s += '\n【世界书资料（VIP 模式下尤其作为依据）】\n' + wb.slice(0, 3200) + '\n';
    if (extra) s += '\n' + extra + '\n';
    return s;
  }

  /* ================= 年龄门 ================= */
  function gate(next) {
    var wf = ensure();
    if (wf.ageOk) { next && next(); return; }
    if (String(location.search).indexOf('preview=1') >= 0) { wf.ageOk = true; save(); next && next(); return; }
    if (!window.__UI || !window.__UI.sheet) { wf.ageOk = true; save(); next && next(); return; }
    window.__UI.sheet('年龄确认', [
      { label: '我已满 18 周岁，进入', onClick: function () { wf.ageOk = true; save(); next && next(); } },
      { label: '未满 18 岁，退出', onClick: function () { back(); } }
    ]);
  }

  /* ============================================================
     首页：双列笔记流
     ============================================================ */
  function renderHome() {
    var wf = ensure();
    var box = $('#wfHub');
    if (!box) return;
    var tab = wf.tab || 'rec';
    var list = poolForTab(tab);
    var head =
      '<div class="x2-tabs">' +
        '<span data-t="rec" class="' + (tab === 'rec' ? 'on' : '') + '">推荐</span>' +
        '<span data-t="follow" class="' + (tab === 'follow' ? 'on' : '') + '">关注</span>' +
        '<span data-t="near" class="' + (tab === 'near' ? 'on' : '') + '">附近</span>' +
        '<span class="x2-mode' + (wf.vip ? ' vip' : '') + '" id="wfModeBtn">' + (wf.vip ? 'VIP 模式' : '普通模式') + '</span>' +
      '</div>';
    if (!list.length) {
      var hint;
      if (tab === 'follow' && hasApi() && !wf.pending && !wf.lastErr) {
        hint = '「关注」还是空的。<br><span>打开一条笔记，点作者行旁的「关注」，TA 的笔记就会出现在这里</span>';
      } else if (!hasApi() && !isMockAt()) {
        hint = '还没有内容。<br><span>请先到「设置 → AI 模型」填写接口地址与 Key，再来这里生成</span>';
      } else if (wf.pending) {
        var waitedS = wf.pendingAt ? Math.round((Date.now() - wf.pendingAt) / 1000) : 0;
        hint = '正在生成…已等 ' + waitedS + ' 秒<br><span>首次通常 10–30 秒；超过 75 秒会自动复位</span>' +
          (waitedS > 20 ? '<br><span>如果卡住，点下面「强制重试」</span>' : '');
      } else if (wf.lastErr) {
        hint = '生成失败：<br><span>' + esc(String(wf.lastErr).slice(0, 200)) + '</span><br><span>点下面按钮重试</span>';
      } else {
        hint = '还没有内容。<br><span>点下面按钮生成（也可以点右上「…」→ 生成更多）</span>';
      }
      box.innerHTML = head + '<div class="x2-empty">' + hint + '</div>' +
        '<div class="x2-bar"><button id="wfGen">' + (wf.pending ? '生成中…' : '生成 4 条笔记') + '</button>' +
        '<button id="wfForce" style="background:#555">强制重试</button></div>';
      bindHomeHead(box);
      bindTabs(box);
      var g = $('#wfGen', box);
      if (g) g.onclick = function () { genNotes(4); };
      var f = $('#wfForce', box);
      if (f) f.onclick = function () {
        if (genTimer) { clearTimeout(genTimer); genTimer = null; }
        wf.pending = false;
        wf.pendingAt = 0;
        wf.lastErr = '';
        wf._tried = false;
        save();
        renderHome();
      };
      if ((hasApi() || isMockAt()) && !wf.pending && !wf._tried) {
        wf._tried = true;
        genNotes(4);
      }
      return;
    }
    var left = '', right = '';
    each(list, function (n, i) {
      var a = authorOf(n);
      var card = '<div class="x2-card" data-id="' + n.id + '">' +
        '<div class="x2-cover" style="background:' + esc(a.cover || '#eee') + '">' +
          '<span class="x2-quote">“</span>' +
          '<span class="x2-cover-t">' + esc(cleanTxt(n.title)) + '</span>' +
          (n.kind === 'video' ? '<span class="x2-badge">视频</span>' : (n.imgCount > 1 ? '<span class="x2-badge">共' + n.imgCount + '张</span>' : '')) +
        '</div>' +
        '<div class="x2-card-t">' + esc(cleanTxt(n.title)) + '</div>' +
        '<div class="x2-card-ft">' +
          avHtml(a.name, 'av44') +
          '<span class="x2-nm">' + esc(a.name) + '</span>' +
          '<span class="x2-like">♡ ' + nfmt(n.likes) + '</span>' +
        '</div></div>';
      if (i % 2 === 0) left += card; else right += card;
    });
    box.innerHTML = head +
      '<div class="x2-grid"><div class="x2-col">' + left + '</div><div class="x2-col">' + right + '</div></div>' +
      '<div class="x2-bar">' +
        '<input id="wfCmd" type="text" placeholder="输入序号看详情 · 更多 · 私信 · VIP">' +
        '<button id="wfCmdBtn">发送</button>' +
      '</div>';
    each($$('.x2-card', box), function (el) {
      el.onclick = function () { go('wfnote', el.getAttribute('data-id')); };
    });
    bindHomeHead(box);
    bindTabs(box);
    var send = $('#wfCmdBtn', box);
    if (send) send.onclick = homeCmd;
    var inp = $('#wfCmd', box);
    if (inp) inp.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); homeCmd(); } };
  }

  function bindHomeHead(box) {
    var mb = $('#wfModeBtn', box);
    if (mb) mb.onclick = switchMode;
    var nav = $('#navAction');
    if (nav) {
      nav.onclick = function () {
        window.__UI.sheet('里推', [
          { label: '刷新 / 生成更多', onClick: function () { genNotes(4); } },
          { label: '私信', onClick: function () { go('wfdm'); } },
          { label: 'VIP 写作要求', onClick: function () { go('wfadult'); } },
          { label: '世界书', onClick: function () { go('wfbook'); } }
        ]);
      };
    }
  }

  function bindTabs(box) {
    each($$('.x2-tabs span[data-t]', box), function (t) {
      t.onclick = function () {
        var w = ensure();
        w.tab = t.getAttribute('data-t');
        save();
        renderHome();
      };
    });
  }

  function poolForTab(tab) {
    var w = ensure();
    var list = pool();
    if (tab === 'follow') {
      var out = [];
      each(list, function (n) { if (isFollowed(n.authorId)) out.push(n); });
      return out;
    }
    if (tab === 'near') {
      var out2 = [];
      each(list, function (n) { if (!isFollowed(n.authorId)) out2.push(n); });
      return out2;
    }
    return list;
  }

  function isFollowed(id) { var w = ensure(); return !!(w.follows && w.follows[id]); }
  function toggleFollow(id) {
    var w = ensure();
    w.follows = w.follows || {};
    if (w.follows[id]) { delete w.follows[id]; save(); return false; }
    w.follows[id] = 1; save(); return true;
  }

  function homeCmd() {
    var inp = $('#wfCmd');
    if (!inp) return;
    var v = String(inp.value || '').trim();
    inp.value = '';
    if (!v) return;
    if (/^\d+$/.test(v)) {
      var n = pool()[parseInt(v, 10) - 1];
      if (n) { go('wfnote', n.id); return; }
      toast('没有第 ' + v + ' 条');
      return;
    }
    if (/^(更多|下一页)$/.test(v)) { genNotes(4); return; }
    if (/^(私信)$/.test(v)) { go('wfdm'); return; }
    if (/^(vip)$/i.test(v)) { switchMode(); return; }
    if (/^(主页|博主)$/.test(v)) { go('wfblogger', pool()[0] ? pool()[0].authorId : ''); return; }
    toast('可用：序号 / 更多 / 私信 / VIP / 主页');
  }

  function switchMode() {
    var wf = ensure();
    wf.vip = !wf.vip;
    wf._tried = false;
    wf.lastErr = '';
    save();
    toast(wf.vip ? '已切换至 VIP 模式' : '已回到普通模式');
    renderHome();
  }

  /* ============================================================
     AI 生成笔记
     ============================================================ */
  function genNotes(count) {
    var wf = ensure();
    if (wf.pending) {
      var waited = Date.now() - (wf.pendingAt || 0);
      if (waited < GEN_TIMEOUT) {
        toast('正在生成，已等 ' + Math.round(waited / 1000) + ' 秒，请再等等');
        return;
      }
      // 超过超时时间：强制复位后重来
      wf.pending = false;
      wf.pendingAt = 0;
    }
    wf.lastErr = '';
    var isMock = isMockAt();
    if (!hasApi() && !isMock) { toast('请先在 设置 → AI 模型 填写接口'); return; }
    wf.pending = true;
    wf.pendingAt = Date.now();
    save();
    if (genTimer) { clearTimeout(genTimer); genTimer = null; }
    genTimer = setTimeout(function () {
      genTimer = null;
      var w = ensure();
      if (!w.pending) return;
      w.pending = false;
      w.pendingAt = 0;
      w.lastErr = '请求超时：' + Math.round(GEN_TIMEOUT / 1000) + ' 秒没有响应（检查网络 / 接口地址 / API Key）';
      save();
      toast('生成超时，已复位');
      renderHome();
    }, GEN_TIMEOUT);
    toast('正在生成 ' + count + ' 条笔记…');
    var vip = wf.vip;
    var poolNow = vip ? wf.notesVip : wf.notes;
    var exists = poolNow.map(function (n) { return n.title; }).join('、') || '暂无';

    var fmt = '严格按下面的块格式输出，不要序号、不要多余解释；每个作品一块，块之间空一行。\n'
      + '===NOTE===\n'
      + '作者|昵称|小红书号|IP属地|粉丝数|一句简介\n'
      + '类型|图片 或 视频\n'
      + '标题|标题文字（不要书名号）\n'
      + '元信息|图片写「组图 8 张 · 收藏 2.7万」；视频写「时长 18:22 · 345 MiB · 播放 5.2万」\n'
      + '点赞|1234\n'
      + '正文|30–90 字的日常口吻正文\n'
      + '标签|#标签1 #标签2 #标签3\n'
      + '首图|第一张图的画面描述（60–120 字：人物、动作、场景、光线、构图）\n'
      + '图数|8\n'
      + '===END===\n'
      + '注意：只要是成年人、双方自愿的内容；越界内容改写成暗示。' + (vip ? 'VIP 模式下按世界书资料写，重氛围、不写露骨身体。' : '');

    var messages = [
      { role: 'system', content: systemFor() },
      { role: 'system', content: '请生成 ' + count + ' 个作品。已有标题（避免重复）：' + exists + '\n' + fmt }
    ];
    if (/mock=1(?:[&#]|$)/.test(location.search)) {
      setTimeout(function () { applyGenerated(mockNotes(count), count); }, 60);
      return;
    }
    if (/mock=3(?:[&#]|$)/.test(location.search)) {
      setTimeout(function () {
        applyGenerated('===NOTE===\n作者|测试博主|12345678|北京|1000|测试\n类型|图片\n标题|便利店关东煮的白气糊了玻璃\n元信息|组图 5 张 · 收藏 8000\n点赞|523\n正文|凌晨的关东煮一直在冒白气，玻璃上糊了一层雾，我在上面画了个圈又抹掉。\n标签|#深夜 #便利店\n图数|5\n===END===', count);
      }, 60);
      return;
    }
    if (/mock=2(?:[&#]|$)/.test(location.search)) {
      setTimeout(function () {
        applyGenerated('这是《雨夜里的画室》的一条内容：黄昏的光从北窗斜进来，地板上是那件白色睡裙。\n#黄昏 #画室', count);
      }, 60);
      return;
    }
    aiText(messages, function (txt) {
      applyGenerated(txt, count);
    }, function (err) {
      if (genTimer) { clearTimeout(genTimer); genTimer = null; }
      wf.pending = false;
      wf.pendingAt = 0;
      wf.lastErr = String(err || '未知错误');
      save();
      toast('生成失败：' + err);
      renderHome();
    });
  }

  function applyGenerated(txt, count) {
    var wf = ensure();
    var vip = wf.vip;
    {
      var parsed = parseNotes(txt);
      if (!parsed.length) {
        var fb = fallbackNote(txt || '');
        if (fb) { parsed = [fb]; toast('已生成（AI 未按格式，已兜底处理）'); }
      }
      if (!parsed.length) {
        if (genTimer) { clearTimeout(genTimer); genTimer = null; }
        wf.pending = false;
        wf.pendingAt = 0;
        wf.lastErr = 'AI 返回的格式无法解析（可以在设置里换个模型试试）';
        save();
        toast('生成失败：格式不对');
        renderHome();
        return;
      }
      var batchNames = {};
      each(parsed, function (n) {
        // 名字唯一：重名/空名就换一个池子里的，并配不同的网络头像
        var nm = cleanTxt(n.author.name) || '';
        if (!nm || batchNames[nm] || wf.authors['a_' + nm]) {
          nm = nextName(batchNames);
        }
        n.author.name = nm;
        batchNames[nm] = 1;
        var aId = 'a_' + nm;
        if (!wf.authors[aId]) {
          var seed = Math.floor(Math.random() * 1000);
          wf.authors[aId] = {
            id: aId, name: nm,
            xhsId: n.author.xhsId || String(10000000 + Math.floor(Math.random() * 89999999)),
            ip: n.author.ip || rnd(['北京', '上海', '广东', '陕西', '浙江', '四川', '江苏']),
            fans: n.author.fans || (1000 + Math.floor(Math.random() * 90000)).toLocaleString(),
            bio: n.author.bio || '',
            avatar: avatarFor(seed),
            avatarLocal: localAv(seed),
            cover: rnd([
              'linear-gradient(160deg,#2a2028,#4a2f3a)', 'linear-gradient(160deg,#2a3340,#4a6a7a)',
              'linear-gradient(160deg,#20262e,#3a4a58)', 'linear-gradient(160deg,#2c2a33,#5a4a5f)',
              'linear-gradient(160deg,#3a2f2a,#7a5a48)', 'linear-gradient(160deg,#24303a,#3f5a52)'
            ]),
            vip: null
          };
        }
        var a = wf.authors[aId];
        if (vip && !a.vip) {
          a.vip = {
            name: (a.name || '匿名') + '（VIP 专属）',
            xhsId: (a.xhsId || '000') + '_vip',
            ip: a.ip, fans: String(Math.floor(Math.random() * 3000)),
            bio: '这里的内容以暗示和氛围为核心，不写露骨的身体。',
            cover: 'linear-gradient(160deg,#1c1a22,#3a2b3a)'
          };
        }
        n.id = uid('n');
        n.authorId = aId;
        n.imgCount = Math.max(1, parseInt(n.imgCount, 10) || 1);
        n.images = [n.firstImage || '（首图描述待补充）'];
        n.frames = [];
        n.comments = [];
        n.talk = [];
        n.likes = parseInt(n.likes, 10) || (200 + Math.floor(Math.random() * 3000));
        n.views = (8000 + Math.floor(Math.random() * 60000)).toLocaleString();
        n.fav = (1000 + Math.floor(Math.random() * 30000)).toLocaleString();
        n.time = rnd(['刚刚', '1小时前', '3小时前', '昨天', '2天前']);
        n.loc = n.author.ip || '未知';
        (vip ? wf.notesVip : wf.notes).unshift(n);
      });
      if (genTimer) { clearTimeout(genTimer); genTimer = null; }
      // 作者上限 40（保留有聊天记录的）
      var ids = Object.keys(wf.authors);
      if (ids.length > 40) {
        ids.sort(function (a1, a2) { return ((wf.chats[a1] || []).length) - ((wf.chats[a2] || []).length); });
        var drop = ids.length - 40;
        for (var di = 0; di < drop; di++) { if (!(wf.chats[ids[di]] || []).length) delete wf.authors[ids[di]]; }
      }
      wf.pending = false;
      wf.pendingAt = 0;
      wf.lastErr = '';
      save();
      toast('已生成 ' + parsed.length + ' 条笔记');
      renderHome();
    }
  }

  /* ---- 本地 mock（?preview=1&mock=1 时使用，仅用于自测渲染） ---- */
  function mockNotes(count) {
    var tpl = [
      '===NOTE===\n作者|林默|63660083745|陕西|2.0万|拍照的，偶尔当模特。\n类型|图片\n标题|画室的黄昏\n元信息|组图 8 张 · 收藏 2.7万\n点赞|1284\n正文|当模特的最后一天，她对着画板后的镜头，只做了一个手势。\n标签|#画室 #黄昏 #模特\n首图|画室全景，黄昏的金色光从朝北的大窗斜射进来，空气里浮着细小的尘埃，画架上是一幅未完成的素描。\n图数|8\n===END===',
      '===NOTE===\n作者|海盐焦糖|22580014907|广东|1.2万|练腿日更，不接私教。\n类型|视频\n标题|雨夜的邻居\n元信息|时长 18:22 · 345 MiB · 播放 5.2万\n点赞|5210\n正文|合租屋的雨夜，隔壁的她忘记带钥匙，全程只有雨声和呼吸声。\n标签|#雨夜 #合租 #邻居\n首图|雨打窗台，客厅只开了一盏台灯，她站在门外，头发被雨淋湿，手里拎着便利店袋子。\n图数|6\n===END===',
      '===NOTE===\n作者|白大褂|77810029384|北京|8602|值夜班，白天不在线。\n类型|视频\n标题|末班地铁\n元信息|时长 12:05 · 210 MiB · 播放 7.1万\n点赞|3860\n正文|空荡的车厢里，只有你们和一道拉上的风衣。\n标签|#地铁 #深夜 #空车厢\n首图|末班车，车厢几乎空着，她靠在门边，风衣拉得很高，只露出一截手腕。\n图数|4\n===END===',
      '===NOTE===\n作者|半糖去冰|44120074651|上海|3374|写稿的，喜欢猫和安静。\n类型|图片\n标题|改到第七版的夜晚\n元信息|组图 5 张 · 收藏 1.1万\n点赞|987\n正文|客户说还是第一版好。我笑着回了好的呢，然后把电脑合上了。\n标签|#加班 #广告狗 #第七版\n首图|书桌前，屏幕还亮着，草稿纸上全是划掉的字，窗外的树影晃在墙上，咖啡已经凉了。\n图数|5\n===END==='
    ];
    var out = [];
    for (var i = 0; i < Math.min(count || 4, tpl.length); i++) out.push(tpl[i]);
    return out.join('\n\n');
  }

  /* 兜底：AI 没按格式输出时，把正文揉成一条可展示的笔记 */
  function fallbackNote(txt) {
    var t = String(txt || '').trim();
    if (!t) return null;
    t = t.replace(/===NOTE===|===END===/gi, '').trim();
    if (!t) return null;
    var tm = /[《【]([^》】]{2,30})[》】]/.exec(t);
    var firstLine = t.split('\n')[0].replace(/^[#\s]*/, '').trim();
    var title = tm ? tm[1] : (firstLine || '无题').slice(0, 24);
    var isVideo = /视频|时长|片长|播放/.test(t);
    var desc = t.replace(/^.*\n/, '').replace(/\n+/g, ' ').slice(0, 300) || t.slice(0, 120);
    return {
      author: { name: '匿名博主', xhsId: String(10000000 + Math.floor(Math.random() * 89999999)), ip: '未知', fans: '1,024', bio: '' },
      kind: isVideo ? 'video' : 'image',
      title: title,
      meta: isVideo ? '时长 12:05 · 播放 1.2万' : '组图 6 张 · 收藏 1.1万',
      likes: 200 + Math.floor(Math.random() * 800),
      text: (tm ? t.replace(tm[0], '').trim() : t).replace(/\n+/g, ' ').slice(0, 220),
      tags: (t.match(/#[^\s#]+/g) || []).slice(0, 4),
      firstImage: desc,
      imgCount: isVideo ? 4 : 6
    };
  }

  function parseNotes(txt) {
    var raw = String(txt || '');
    var blocks = raw.split(/===NOTE===/i);
    if (blocks.length <= 1) blocks = raw.split(/\n\s*\n+/);
    var out = [];
    each(blocks, function (b) {
      b = String(b).replace(/===END===/gi, '');
      var lines = b.split('\n');
      var o = { author: {}, kind: 'image', title: '', meta: '', likes: 0, text: '', tags: [], firstImage: '', imgCount: 1 };
      var got = false;
      each(lines, function (ln) {
        var m = /^\s*([^|]{1,6})\s*\|([\s\S]*)$/.exec(ln);
        if (!m) return;
        var k = m[1].trim(), v = m[2].trim();
        if (k === '作者') {
          var p = v.split('|');
          o.author = { name: p[0] || '', xhsId: p[1] || '', ip: p[2] || '', fans: p[3] || '', bio: p[4] || '' };
          if (!p[1] && v.indexOf('|') < 0) o.author = { name: v };
        } else if (k === '类型') {
          o.kind = /视频/.test(v) ? 'video' : 'image'; got = true;
        } else if (k === '标题') { o.title = v.replace(/[《》]/g, ''); }
        else if (k === '元信息') { o.meta = v; }
        else if (k === '点赞') { o.likes = v; }
        else if (k === '正文') { o.text = v; }
        else if (k === '标签') { o.tags = v.split(/\s+/); }
        else if (k === '首图' || k === '图1' || k === '第一张' || k === '描述') { o.firstImage = v; }
        else if (/^\s*\[图\]\s*/.test(ln)) { if (!o.firstImage) o.firstImage = ln.replace(/^\s*\[图\]\s*/, ''); }
        else if (/^\s*首图\s*[:：]\s*/.test(ln)) { o.firstImage = ln.replace(/^\s*首图\s*[:：]\s*/, ''); }
        else if (/^\s*1\s*[.、|｜]\s*(.+)/.test(ln) && !o.firstImage) {
          o.firstImage = ln.replace(/^\s*1\s*[.、|｜]\s*/, '');
        }
        else if (k === '图数') { o.imgCount = parseInt(v, 10) || 1; }
      });
      if (got && o.title) {
        o.title = cleanTxt(o.title);
        o.text = cleanTxt(o.text);
        o.firstImage = cleanTxt(o.firstImage);
        o.meta = cleanTxt(o.meta);
        o.tags = (o.tags || []).map(function (x) { return cleanTxt(x); }).filter(Boolean);
        out.push(o);
      }
    });
    return out;
  }

  /* ============================================================
     笔记详情
     ============================================================ */
  var curNote = null;


  /* 首图缺失时，单独补一张画面描述 */
  function genFirstImage(n) {
    if (n._imgLoading) return;
    if (!hasApi() && !isMockAt()) {
      n.images[0] = n.images[0] || '';
      return;
    }
    n._imgLoading = true;
    if (isMockAt()) {
      n.images[0] = '（mock）窗边的木质餐桌，成年女性背影偏左，白衬衫下摆微皱，午后斜光落在手腕与杯沿上，桌面右侧大片空着。';
      n._imgLoading = false;
      save();
      if (curNote === n.id) renderNote(n.id);
      return;
    }
    if (curNote === n.id) {
      var d = $('#wfImgDesc');
      if (d) d.textContent = '正在生成首图画面描述…';
    }
    var ask = '为这条作品补写「首图」的画面描述（80–140 字），只写镜头里能看到的东西：人物、动作、穿着、场景、光线、构图。'
      + '不要写台词。只输出描述本身，不要任何前缀。\n'
      + '作品标题：《' + n.title + '》\n正文：' + n.text;
    aiText([
      { role: 'system', content: systemFor('你在为一条作品补写首图画面描述。') },
      { role: 'user', content: ask }
    ], function (txt) {
      n._imgLoading = false;
      var d = cleanTxt(txt);
      if (!d) { if (curNote === n.id) renderNote(n.id); return; }
      n.images[0] = d;
      save();
      if (curNote === n.id) renderNote(n.id);
    }, function () {
      n._imgLoading = false;
      if (curNote === n.id) renderNote(n.id);
    });
  }

  function renderNote(id) {
    curNote = id;
    var n = findNote(id);
    var box = $('#wfNote');
    if (!n) { box.innerHTML = '<p class="empty">笔记不存在</p>'; return; }
    var a = authorOf(n);
    var wf = ensure();
    var vipA = (wf.vip && a.vip) ? a.vip : null;
    $('#navTitle').textContent = n.kind === 'video' ? '视频笔记' : '笔记';

    var shown = 1;
    var first = cleanTxt(n.images[0] || '');
    var needImg = !first || first.indexOf('待补充') >= 0;
    var imgHtml = '<div class="x2-img' + (wf.vip ? ' dark' : '') + '">' +
        '<div class="x2-quote big">“</div>' +
        '<div class="x2-img-t">' + esc(cleanTxt(n.title)) + '</div>' +
        '<div class="x2-img-d" id="wfImgDesc">' + esc(needImg ? '正在生成首图画面描述…' : first) + '</div>' +
        (n.imgCount > 1 ? '<span class="x2-img-count" id="wfImgCount">共 ' + n.imgCount + ' 张</span>' : '') +
      '</div>';

    var rest = '';
    if (n.kind === 'video' && (n.frames || []).length) {
      rest = '<div class="x2-frames">' + n.frames.map(function (f, i) {
        return '<div class="x2-frame"><span class="x2-frame-no">' + esc(f.t || ('镜头' + (i + 1))) + '</span>' +
          '<div class="x2-frame-tx">' + esc(f.d || f) + '</div></div>';
      }).join('') + '</div>';
    }

    var cmtHtml = commentsHtml(n);

    box.innerHTML =
      '<div class="x2-note-hd">' +
        avHtml(a.name, 'av74') +
        '<span class="x2-note-nm" id="wfNoteNm">' + esc(vipA ? vipA.name : a.name) + '</span>' +
        '<button class="x2-follow' + (isFollowed(n.authorId) ? ' on' : '') + '" id="wfFollowBtn">' + (isFollowed(n.authorId) ? '已关注' : '关注') + '</button>' +
      '</div>' +
      imgHtml +
      '<div class="x2-body">' +
        '<div class="x2-text">' + esc(cleanTxt(n.text)) + '</div>' +
        '<div class="x2-tags">' + (n.tags || []).map(function (t) { return '<span>' + esc(cleanTxt(t)) + '</span>'; }).join(' ') + '</div>' +
        '<div class="x2-search"><span class="x2-s-ico"></span>猜你想搜　' + esc(n.title) + '</div>' +
        '<div class="x2-meta"><span>' + esc(n.time) + ' ' + esc(n.loc) + '</span><span class="x2-dislike">😑 不喜欢</span></div>' +
        '<div class="x2-actions">' +
          '<span class="act' + (n.liked ? ' on' : '') + '" id="wfLikeBtn">' + (n.liked ? '♥' : '♡') + ' ' + nfmt(n.likes) + '</span>' +
          '<span class="act' + (n.faved ? ' on' : '') + '" id="wfFavBtn">' + (n.faved ? '★' : '☆') + ' 收藏</span>' +
          '<span class="act" id="wfShareBtn">↗ 分享</span>' +
        '</div>' +
        '<div class="x2-cmt-hd">共 <b id="wfCmtN">' + ((n.comments || []).length) + '</b> 条评论</div>' +
        '<div id="wfCmtList">' + cmtHtml + '</div>' +
      '</div>' +
      '<div class="x2-talk" id="wfTalk">' +
        '<div class="x2-talk-log" id="wfTalkLog">' + talkHtml(n) + '</div>' +
        '<div class="x2-talk-bar">' +
          '<input id="wfTalkInput" type="text" placeholder="对这张图/这段视频提要求，AI 细化描述…">' +
          '<button id="wfTalkSend">发送</button>' +
        '</div>' +
      '</div>';

    var fb = $('#wfFollowBtn', box);
    if (fb) fb.onclick = function (e) {
      e.stopPropagation();
      var on = toggleFollow(n.authorId);
      fb.textContent = on ? '已关注' : '关注';
      fb.classList.toggle('on', on);
      toast(on ? '已关注 ' + a.name : '已取消关注');
    };
    var hd = $('.x2-note-hd', box);
    if (hd) hd.onclick = function () { go('wfblogger', n.authorId); };
    var nm = $('#wfNoteNm', box);
    if (nm) nm.onclick = function () { go('wfblogger', n.authorId); };
    // 右上「…」：查看作者主页 / 私信 / 刷新评论
    var nav2 = $('#navAction');
    if (nav2) {
      nav2.onclick = function () {
        window.__UI.sheet('笔记', [
          { label: '查看作者主页', onClick: function () { go('wfblogger', n.authorId); } },
          { label: '发私信给作者', onClick: function () {
            var aa = wf.authors[n.authorId];
            if (!aa) { wf.authors[n.authorId] = a; save(); }
            go('wfchat', n.authorId);
          } },
          { label: '重新生成评论', onClick: function () { n.comments = []; save(); genComments(n); renderNote(n.id); } }
        ]);
      };
    }

    var cnt = $('#wfImgCount', box);
    if (cnt) cnt.onclick = function () { expandImages(n); };

    $('#wfTalkSend', box).onclick = function () { sendTalk(n); };
    $('#wfTalkInput', box).onkeydown = function (e) {
      if (e.key === 'Enter') { e.preventDefault(); sendTalk(n); }
    };
    var lb = $('#wfLikeBtn', box);
    if (lb) lb.onclick = function () {
      if (n.liked) { n.liked = false; n.likes = Math.max(0, (n.likes || 0) - 1); }
      else { n.liked = true; n.likes = (n.likes || 0) + 1; }
      save();
      lb.className = 'act' + (n.liked ? ' on' : '');
      lb.innerHTML = (n.liked ? '♥' : '♡') + ' ' + nfmt(n.likes);
    };
    var fv = $('#wfFavBtn', box);
    if (fv) fv.onclick = function () {
      n.faved = !n.faved; save();
      fv.className = 'act' + (n.faved ? ' on' : '');
      fv.innerHTML = (n.faved ? '★' : '☆') + ' 收藏';
      toast(n.faved ? '已收藏' : '已取消收藏');
    };
    var sh2 = $('#wfShareBtn', box);
    if (sh2) sh2.onclick = function () {
      var link = 'https://litui.app/n/' + n.id;
      if (window.AndroidBridge && window.AndroidBridge.copyText) { window.AndroidBridge.copyText(link); toast('链接已复制'); }
      else toast(link);
    };
    if (needImg) genFirstImage(n);
    if (!(n.comments || []).length && (hasApi() || isMockAt())) genComments(n);
  }

  function commentsHtml(n) {
    if (!(n.comments || []).length) {
      return '<div class="x2-empty2">' + (hasApi() ? '正在生成评论…' : '还没有评论') + '</div>';
    }
    var h = '';
    each(n.comments, function (c, i) {
      h += '<div class="x2-cmt">' +
        avHtml(c.name, 'av60') +
        '<div class="x2-cmt-main">' +
          '<div class="x2-cmt-nm">' + esc(c.name) + (c.pinned ? '<span class="x2-pin">置顶</span>' : '') + '</div>' +
          '<div class="x2-cmt-tx">' + esc(cleanTxt(c.text)) + '</div>' +
          '<div class="x2-cmt-meta"><span>' + esc(c.time || '刚刚') + '</span><span>♡ ' + nfmt(c.likes) + '</span></div>' +
        '</div></div>';
    });
    return h;
  }

  function talkHtml(n) {
    if (!(n.talk || []).length) {
      return '<div class="x2-talk-tip">↑ 可以对画面提要求，比如「第 3 张再细一点」「视频里她在看什么」</div>';
    }
    var h = '';
    each(n.talk, function (t) {
      h += '<div class="x2-talk-row ' + (t.role === 'me' ? 'me' : 'ai') + '">' + esc(cleanTxt(t.text)) + '</div>';
    });
    return h;
  }

  function expandImages(n) {
    if ((n.images || []).length >= n.imgCount) {
      window.__UI.sheet('其余画面', (n.images.slice(1)).map(function (d, i) {
        return { label: '第 ' + (i + 2) + ' 张：' + d.slice(0, 18) + '…', onClick: function () {} };
      }).concat([{ label: '全部描述见上方对话窗口', onClick: function () {} }]));
      $('#wfTalkLog').innerHTML = n.images.slice(1).map(function (d, i) {
        return '<div class="x2-talk-row ai"><b>第 ' + (i + 2) + ' 张：</b>' + esc(d) + '</div>';
      }).join('');
      return;
    }
    if (!hasApi()) { toast('需要先配置 AI'); return; }
    toast('正在展开 ' + n.imgCount + ' 张…');
    var sys = systemFor('你要为一条已有作品补充「其余 ' + (n.imgCount - 1) + ' 张」的画面描述，保持与首图一致的人物、场景、光线与色调。');
    var ask = '作品标题：《' + n.title + '》\n首图描述：' + (n.images[0] || '') + '\n正文：' + n.text + '\n'
      + '请输出第 2 张到第 ' + n.imgCount + ' 张的画面描述，每张一行，格式：图号|描述\n'
      + '例如：2|画室角落，浴缸里装满了气球，只有一个是红的。\n只输出这些行。';
    aiText([
      { role: 'system', content: sys },
      { role: 'user', content: ask }
    ], function (txt) {
      var lines = String(txt || '').split('\n');
      var got = {};
      each(lines, function (ln) {
        var m = /^\s*第?\s*(\d+)\s*张?\s*[|｜、.：:]\s*([\s\S]+)$/.exec(ln);
        if (m) got[parseInt(m[1], 10)] = m[2].trim();
      });
      var added = 0;
      var seq = [n.images[0] || ''];
      for (var i = 2; i <= n.imgCount; i++) {
        seq.push(got[i] || ('第 ' + i + ' 张（未生成）'));
        if (got[i]) added++;
      }
      n.images = seq;
      save();
      if (added) {
        toast('已补充 ' + added + ' 张描述');
        renderNote(n.id);
        var log = $('#wfTalkLog');
        if (log) {
          log.innerHTML = n.images.slice(1).map(function (d, k) {
            return '<div class="x2-talk-row ai"><b>第 ' + (k + 2) + ' 张：</b>' + esc(d) + '</div>';
          }).join('');
        }
      } else {
        toast('没解析到画面描述');
      }
    }, function (err) { toast('展开失败：' + err); });
  }

  function sendTalk(n) {
    var inp = $('#wfTalkInput');
    var txt = String(inp.value || '').trim();
    if (!txt) return;
    inp.value = '';
    n.talk = n.talk || [];
    n.talk.push({ role: 'me', text: txt });
    save();
    var log = $('#wfTalkLog');
    if (log) log.innerHTML = talkHtml(n);
    var ask = '作品：《' + n.title + '》\n首图描述：' + (n.images[0] || '') + '\n正文：' + n.text + '\n'
      + '玩家要求：' + txt + '\n'
      + '如果是在改某一张图，输出一行：图号|新的画面描述；如果只是补充说明，直接输出一段描述。不要解释。';
    var messages = [
      { role: 'system', content: systemFor('你在帮玩家细化一条作品的画面描述。') },
      { role: 'user', content: ask }
    ];
    if (isMockAt()) {
      setTimeout(function () {
        n.imgCount = Math.max(n.imgCount || 1, 2);
        n.images[1] = '第 2 张（按你的要求细化）：镜头推近画架，纸上的线条与真实的光影对上了，能看清肩胛骨的走向。';
        n.talk.push({ role: 'ai', text: '第 2 张：' + n.images[1] });
        save();
        renderNote(n.id);
      }, 120);
      return;
    }
    aiText(messages, function (txt2) {
      var s = String(txt2 || '').trim();
      var m = /^\s*第?\s*(\d+)\s*张?\s*[|｜:：]\s*([\s\S]+)$/.exec(s);
      if (m) {
        var idx = parseInt(m[1], 10) - 1;
        if (idx >= 0) n.images[idx] = m[2].trim();
        n.talk.push({ role: 'ai', text: '第 ' + m[1] + ' 张：' + m[2].trim() });
      } else {
        n.talk.push({ role: 'ai', text: s });
      }
      save();
      renderNote(n.id);
    }, function (err) {
      n.talk.push({ role: 'ai', text: '（失败：' + err + '）' });
      save();
      renderNote(n.id);
    });
  }

  function genComments(n) {
    if (n._cmtLoading) return;
    n._cmtLoading = true;
    var a = authorOf(n);
    var ask = '为这条笔记生成 4 条一级评论（不要回复别人、不要二级评论），严格按行输出：\n'
      + 'C|昵称|评论内容|点赞数\n'
      + '要求：都是路人，语气像真实评论区，长短不一。';
    if (isMockAt()) {
      n._cmtLoading = false;
      n.comments = [
        { name: authorOf(n).name, text: '这条的评论我都看了，都很有眼光。', likes: 618, pinned: true, replies: [], time: '2小时前' },
        { name: 'momo', text: '光影太绝了，像没说完的故事。', likes: 241, time: '3小时前' },
        { name: '路过的人', text: '请问这是什么镜头拍的？', likes: 96, time: '5小时前', replies: [] },
        { name: '海盐焦糖', text: '评论区比正文还好看。', likes: 132, time: '6小时前' }
      ];
      save();
      if (curNote === n.id) renderNote(n.id);
      return;
    }
    aiText([
      { role: 'system', content: systemFor('你是这个作品平台的评论生成器。') },
      { role: 'user', content: '笔记标题：《' + n.title + '》\n正文：' + n.text + '\n' + ask }
    ], function (txt) {
      n._cmtLoading = false;
      var list = [];
      each(String(txt || '').split('\n'), function (ln) {
        var p = ln.split('|').map(function (x) { return String(x).trim(); });
        if (p[0] === 'C' && p[1]) {
          list.push({ name: cleanTxt(p[1]), text: cleanTxt(p[2] || ''), likes: parseInt(p[3], 10) || 0, pinned: p[4] === '1', replies: [] });
        } else if (p[0] === 'R' && list.length) {
          list[list.length - 1].replies.push({ name: cleanTxt(p[1] || '路人'), text: cleanTxt(p[2] || ''), likes: parseInt(p[3], 10) || 0 });
        }
      });
      if (list.length) {
        n.comments = list;
        save();
        if (curNote === n.id) renderNote(n.id);
      }
    }, function () { n._cmtLoading = false; });
  }

  /* ============================================================
     博主主页
     ============================================================ */
  function renderBlogger(authorId) {
    var wf = ensure();
    var a = wf.authors[authorId] || authorOf((pool()[0] || {}));
    var vipA = (wf.vip && a.vip) ? a.vip : null;
    var box = $('#wfBlogger');
    if (!a) { box.innerHTML = '<p class="empty">没有博主</p>'; return; }
    $('#navTitle').textContent = '主页';
    var show = vipA ? { name: vipA.name, xhsId: vipA.xhsId, ip: vipA.ip || a.ip, fans: vipA.fans || '0', bio: vipA.bio || '', cover: vipA.cover || a.cover } : a;
    var mine = pool();
    var left = '', right = '';
    each(mine, function (n, i) {
      var card = '<div class="x2-card" data-id="' + n.id + '">' +
        '<div class="x2-cover" style="background:' + esc(a.cover) + '">' +
          '<span class="x2-quote">“</span>' +
          '<span class="x2-cover-t">' + esc(cleanTxt(n.title)) + '</span>' +
        '</div>' +
        '<div class="x2-card-t">' + esc(cleanTxt(n.title)) + '</div>' +
        '<div class="x2-card-ft">' +
          avHtml(a.name, 'av44') +
          '<span class="x2-nm">' + (vipA ? 'VIP' : esc(a.name)) + '</span>' +
          '<span class="x2-like">♡ ' + nfmt(n.likes) + '</span>' +
        '</div></div>';
      if (i % 2 === 0) left += card; else right += card;
    });
    box.innerHTML =
      '<div class="x2-bh" style="background:' + esc(show.cover) + '">' +
        avHtml(show.name || a.name, 'av160') +
        '<div class="x2-bh-nm">' + esc(show.name) + '</div>' +
        '<div class="x2-bh-id">小红书号：' + esc(show.xhsId) + '　IP：' + esc(show.ip) + '</div>' +
        '<div class="x2-bh-st">' +
          '<div><b>' + esc(a.follows || 0) + '</b><span>关注</span></div>' +
          '<div><b>' + esc(show.fans) + '</b><span>粉丝</span></div>' +
          '<div><b>' + esc(a.liked || '0') + '</b><span>获赞与收藏</span></div>' +
        '</div>' +
        '<div class="x2-bh-bio">' + esc(show.bio || a.bio) + '</div>' +
        '<div class="x2-bh-btns">' +
          '<button class="x2-bh-f' + (isFollowed(a.id) ? ' on' : '') + '" id="wfBhFollow">' + (isFollowed(a.id) ? '已关注' : '关注') + '</button>' +
          '<button class="x2-bh-dm" id="wfBhDm">发私信</button>' +
        '</div>' +
      '</div>' +
      '<div class="x2-bh-tab">笔记</div>' +
      '<div class="x2-grid"><div class="x2-col">' + left + '</div><div class="x2-col">' + right + '</div></div>';
    each($$('.x2-card', box), function (el) {
      el.onclick = function () { go('wfnote', el.getAttribute('data-id')); };
    });
    var blogId = wf.authors[authorId] ? authorId : (a && a.id ? a.id : '');
    var dm = $('#wfBhDm', box);
    if (dm) dm.onclick = function () {
      if (!blogId) { toast('这位博主的资料缺失'); return; }
      if (!wf.authors[blogId]) { wf.authors[blogId] = a; save(); }
      go('wfchat', blogId);
    };
    var bf = $('#wfBhFollow', box);
    if (bf) bf.onclick = function () {
      var on = toggleFollow(a.id);
      bf.textContent = on ? '已关注' : '关注';
      bf.classList.toggle('on', on);
      toast(on ? '已关注 ' + a.name : '已取消关注');
    };
    var navB = $('#navAction');
    if (navB) navB.onclick = function () {
      window.__UI.sheet('', [
        { label: isFollowed(a.id) ? '取消关注' : '关注 TA', onClick: function () { toggleFollow(a.id); renderBlogger(authorId); } },
        { label: wf.vip ? '切回普通模式' : '切到 VIP 模式', onClick: function () { switchMode(); } },
        { label: '刷新 / 生成更多', onClick: function () { genNotes(4); } }
      ]);
    };
  }

  /* ============================================================
     私信（每个博主都能聊）
     ============================================================ */
  function chatsOf(aid) {
    var wf = ensure();
    if (!wf.chats[aid]) wf.chats[aid] = [];
    return wf.chats[aid];
  }
  function renderDmList() {
    var wf = ensure();
    var box = $('#wfDmList');
    // 去重：同名只保留一个（优先保留有聊天记录的），并跳过「匿名」
    var ids = [], seenNames = {};
    var allIds = Object.keys(wf.authors).slice();
    allIds.sort(function (a, b) {
      var ca = (wf.chats[a] || []).length, cb2 = (wf.chats[b] || []).length;
      return cb2 - ca;
    });
    each(allIds, function (id) {
      var a = wf.authors[id];
      if (!a) return;
      var nm = String(a.name || '').trim();
      if (!nm || nm === '匿名' || nm === '匿名博主') return;
      if (seenNames[nm]) return;
      seenNames[nm] = 1;
      ids.push(id);
    });
    if (!ids.length) {
      box.innerHTML = '<div class="x2-empty2">还没有博主。先去首页生成笔记。</div>';
      return;
    }
    var html = '<div class="x2-tip">每个博主都能私聊。点进去可以连发多条、发图片/语音/位置、发红包。</div>';
    each(ids, function (id) {
      var a = wf.authors[id];
      var arr = chatsOf(id);
      var last = arr.length ? arr[arr.length - 1] : null;
      html += '<div class="chat-row" data-aid="' + id + '">' +
        '<div class="chat-av" data-aid="' + id + '">' + avHtml(a.name, 'av96') + '</div>' +
        '<div class="chat-main">' +
          '<div class="chat-name"><b>' + esc(a.name) + '</b><span class="chat-time">' + (last ? esc(last.ts || '') : '') + '</span></div>' +
          '<div class="chat-preview">' + esc(last ? String(last.text).replace(/\[\[MSG\]\]/g, ' ').slice(0, 38) : '开始聊天吧') + '</div>' +
        '</div></div>';
    });
    box.innerHTML = html;
    each($$('.chat-row', box), function (row) {
      row.onclick = function () { go('wfchat', row.getAttribute('data-aid')); };
      var av = $('.chat-av', row);
      if (av) av.onclick = function (e) { e.stopPropagation(); go('wfblogger', av.getAttribute('data-aid')); };
    });
    var sc = $('#wfDmList');
    if (sc) sc.scrollTop = 0;
  }

  var dmAid = null, dmBusy = false;
  function splitMsgs(text) {
    var parts = String(text == null ? '' : text).split(/\[\[MSG\]\]/i);
    var out = [];
    each(parts, function (p) { var t = String(p).replace(/^\s+|\s+$/g, ''); if (t) out.push(t); });
    return out.length ? out : [''];
  }
  function bubbleOf(text) {
    var rp = /^\[发送红包-红包附言:(.+?)-红包金额:(\d+)\]$/.exec(String(text).trim());
    if (rp) {
      return '<div class="msg-bubble has-media"><div class="redpacket">' +
        '<div class="rp-top"><span class="rp-ico">紅</span><span class="rp-title">' + esc(rp[1]) + '</span></div>' +
        '<div class="rp-foot">¥' + esc(rp[2]) + ' · 红包（模拟）</div></div></div>';
    }
    var media = /^\[(图片|语音|位置)\]\s*([\s\S]*)$/.exec(String(text).trim());
    if (media) {
      var kind = media[1];
      var cls = kind === '图片' ? 'image' : (kind === '语音' ? 'audio' : 'video');
      return '<div class="msg-bubble has-media"><div class="media-card ' + cls + '">' +
        '<span class="media-tag">' + kind + '</span><div class="media-desc">' + esc(media[2] || '') + '</div></div></div>';
    }
    var st = /^\s*\[\s*表情(?:包)?\s*\]\s*([\s\S]*)$/.exec(String(text));
    if (st) return '<div class="msg-bubble has-media"><div class="sticker">' + esc(st[1] || '🙂') + '</div></div>';
    return '<div class="msg-bubble">' + esc(text) + '</div>';
  }
  function renderChat() {
    var wf = ensure();
    var a = wf.authors[dmAid];
    var box = $('#wfChatBody');
    if (!a) { box.innerHTML = '<p class="empty">博主不存在</p>'; return; }
    var html = '';
    each(chatsOf(dmAid), function (m, i) {
      if (m.role === 'date') { html += '<div class="date-chip"><span>' + esc(m.text) + '</span></div>'; return; }
      var out = m.role === 'me';
      each(splitMsgs(m.text), function (p) {
        html += '<div class="msg ' + (out ? 'out' : 'in') + '" data-i="' + i + '">' +
          (out ? avHtml(S().me.name || 'di', 'av74 msg-av') : avHtml(a.name, 'av74 msg-av')) + bubbleOf(p) + '</div>';
      });
    });
    box.innerHTML = html;
    // 点对方头像 → 回 TA 的主页
    each($$('#wfChatBody .msg.in .msg-av'), function (av) {
      av.onclick = function () { go('wfblogger', dmAid); };
    });
    var sc = $('#wfChatScroll');
    if (sc) sc.scrollTop = sc.scrollHeight;
  }
  function renderChatPage(aid) {
    dmAid = aid;
    var wf = ensure();
    var a = wf.authors[aid];
    if (!a && aid) {
      // 兜底：用现有笔记里的作者信息补一个，避免直接返回上一页
      var seedNote = null;
      each(wf.notes.concat(wf.notesVip), function (n) { if (!seedNote && n.authorId === aid) seedNote = n; });
      var nm2 = seedNote ? (wf.authors[seedNote.authorId] || {}).name : '博主';
      var sd = Math.floor(Math.random() * 500);
      a = {
        id: aid, name: nm2 || '博主', xhsId: '000', ip: '未知', fans: '0', bio: '',
        avatar: avatarFor(sd), avatarLocal: localAv(sd),
        cover: 'linear-gradient(150deg,#2b2f3a,#5a3a4a)', vip: null
      };
      wf.authors[aid] = a;
      save();
    }
    if (!a) { back(); return; }
    $('#navTitle').textContent = a.name;
    var nav3 = $('#navAction');
    if (nav3) {
      nav3.onclick = function () {
        window.__UI.sheet('', [
          { label: '查看 TA 的主页', onClick: function () { go('wfblogger', aid); } },
          { label: '清空聊天记录', onClick: function () { wf.chats[aid] = []; save(); renderChat(); } }
        ]);
      };
    }
    if (!chatsOf(aid).length) {
      chatsOf(aid).push({ role: 'ai', text: '你好，看到你看了我那条笔记。', ts: nowTs() });
      save();
    }
    renderChat();
    var send = $('#wfChatSend');
    if (send) send.onclick = sendDm;
    var inp = $('#wfChatInput');
    if (inp) inp.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); sendDm(); } };
  }
  function sendDm() {
    if (dmBusy) { toast('等对方说完'); return; }
    var wf = ensure();
    var a = wf.authors[dmAid];
    var inp = $('#wfChatInput');
    var txt = String(inp.value || '').trim();
    if (!txt || !a) return;
    inp.value = '';
    var arr = chatsOf(dmAid);
    arr.push({ role: 'me', text: txt, ts: nowTs() });
    save();
    renderChat();
    dmBusy = true;
    toast('对方正在输入…');
    var recent = [];
    for (var i = Math.max(0, arr.length - 8); i < arr.length; i++) {
      if (arr[i].role === 'date') continue;
      recent.push({ role: arr[i].role === 'me' ? 'user' : 'assistant', content: String(arr[i].text).replace(/\[\[MSG\]\]/g, '\n') });
    }
    var messages = [
      { role: 'system', content: systemFor('你是博主「' + a.name + '」，正在和玩家私信。简介：' + (a.bio || '')) },
      { role: 'system', content: '规则：每次回复拆成 2–5 条短消息，每条之间用 [[MSG]] 分隔；口语、像真人打字；'
        + '可发 [图片]画面描写、[语音 0:08]声音描述、[位置] 地点；红包单独输出 [发送红包-红包附言:文字-红包金额:数字]，不加 [[MSG]]。' }
    ].concat(recent);
    aiText(messages, function (txt2) {
      dmBusy = false;
      var parts = splitMsgs(txt2 || '');
      if (!parts.length || !String(parts[0]).trim()) { toast('对方没有回复'); return; }
      var k = 0;
      (function nextOne() {
        if (k >= parts.length) { save(); renderChat(); return; }
        arr.push({ role: 'ai', text: parts[k], ts: nowTs() });
        k++;
        renderChat();
        setTimeout(nextOne, 400 + Math.random() * 300);
      })();
    }, function (err) { dmBusy = false; toast('发送失败：' + err); });
  }

  /* ============================================================
     VIP 写作要求 / 世界书
     ============================================================ */
  function renderAdult() {
    var wf = ensure();
    var box = $('#wfAdult');
    box.innerHTML =
      '<div class="form-group"><div class="form-head"><span class="form-sec-t">VIP 模式写作要求</span></div>' +
      '<textarea class="form-textarea" id="wfAdultTa" placeholder="VIP 内容默认按世界书 + 「暗示与氛围」生成。这里可以补充你自己的要求。&#10;&#10;边界：成年人、双方自愿；内置硬性边界始终生效。">' + esc(wf.adultPrompt || '') + '</textarea></div>' +
      '<button class="btn-primary" id="wfAdultSave">保存</button>';
    $('#wfAdultSave', box).onclick = function () {
      wf.adultPrompt = $('#wfAdultTa', box).value;
      save();
      toast('已保存');
    };
  }
  function renderBook() {
    var wf = ensure();
    var box = $('#wfBook');
    var list = '';
    each(wf.worldbook, function (e, i) {
      list += '<div class="wf-wb-item"><div class="wf-wb-hd"><b>' + esc(e.comment || ('条目' + (i + 1))) + '</b>' +
        '<span class="wf-wb-del" data-i="' + i + '">删除</span></div>' +
        '<div class="wf-wb-body">' + esc(String(e.content || '').slice(0, 120)) + '…</div>' +
        '<div class="wf-wb-meta">' + (e.constant ? '常驻' : ('关键词：' + (e.key || []).join('、'))) + '</div></div>';
    });
    box.innerHTML =
      '<div class="x2-tip">已内置 ' + wf.worldbook.length + ' 条世界书条目（VIP 模式生成时会作为依据）。也可以粘贴 JSON 追加。</div>' +
      '<textarea class="form-textarea" id="wfBookTa" placeholder="粘贴世界书 JSON…"></textarea>' +
      '<button class="btn-primary" id="wfBookImport">导入</button>' +
      '<div class="form-group"><div class="form-head"><span class="form-sec-t">当前 ' + wf.worldbook.length + ' 条</span></div>' +
      (list || '<div class="form-sec-note">还没有条目</div>') + '</div>';
    $('#wfBookImport', box).onclick = function () {
      var raw = ($('#wfBookTa', box).value || '').trim();
      if (!raw) { toast('先粘贴 JSON'); return; }
      try {
        var obj = JSON.parse(raw);
        var add = [];
        if (obj && obj.entries) {
          for (var k in obj.entries) if (Object.prototype.hasOwnProperty.call(obj.entries, k)) add.push(obj.entries[k]);
        } else if (obj && obj.content) add.push(obj);
        else if (obj instanceof Array) add = obj;
        if (!add.length) { toast('没解析到条目'); return; }
        wf.worldbook = wf.worldbook.concat(add);
        save();
        renderBook();
        toast('已导入 ' + add.length + ' 条');
      } catch (e) { toast('JSON 解析失败：' + e.message); }
    };
    each($$('.wf-wb-del', box), function (d) {
      d.onclick = function () {
        wf.worldbook.splice(parseInt(d.getAttribute('data-i'), 10), 1);
        save();
        renderBook();
      };
    });
  }

  /* ================= 导出 ================= */
  window.WF = {
    ensure: ensure,
    renderHome: function () { gate(renderHome); },
    renderNote: function (id) { gate(function () { renderNote(id); }); },
    renderBlogger: function (id) { gate(function () { renderBlogger(id); }); },
    renderDmList: function () { gate(renderDmList); },
    renderChatPage: function (id) { gate(function () { renderChatPage(id); }); },
    renderAdult: function () { renderAdult(); },
    renderBook: function () { renderBook(); },
    isVip: function () { return !!ensure().vip; },
    toggleVip: function () { var wf = ensure(); wf.vip = !wf.vip; save(); return wf.vip; },
    gen: function (n) { genNotes(n || 4); }
  };
})();
