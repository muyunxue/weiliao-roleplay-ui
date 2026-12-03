/* 微聊 UI 主逻辑 */
(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function each(a, f) { for (var i = 0; i < a.length; i++) f(a[i], i); }

  var APP_VERSION = '3.12';
  var S = window.Store.state = window.Store.load();

  /* ================= 缩放（不依赖 CSS 变量，直接写内联样式，兼容老 WebView） ================= */
  var W = 1272, SCALE = 1;

  function viewportW() {
    var d = document.documentElement, b = document.body;
    return window.innerWidth || (d && d.clientWidth) || (b && b.clientWidth) || 0;
  }
  function viewportH() {
    return window.innerHeight || (document.documentElement && document.documentElement.clientHeight) || 0;
  }

  function fit() {
    var w = viewportW(), vh = viewportH();
    if (w < 120) { w = 360; }               // 极端情况下兜底，避免 scale=0 全黑
    if (vh < 120) { vh = 640; }
    var s = w / W;
    if (!isFinite(s) || s <= 0) s = 0.3;
    SCALE = s;
    var stage = document.getElementById('stage');
    if (stage) {
      stage.style.width = W + 'px';
      stage.style.height = (vh / s) + 'px';
      stage.style.transform = 'scale(' + s + ')';
      stage.style.transformOrigin = '0 0';
    }
    try {
      document.documentElement.style.setProperty('--s', String(s));
      document.documentElement.style.setProperty('--h', (vh / s) + 'px');
    } catch (e) { /* 老浏览器忽略 */ }
  }

  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', function () { setTimeout(fit, 60); });
  // 个别机型首次布局延迟，补几次
  setTimeout(fit, 0); setTimeout(fit, 120); setTimeout(fit, 400);

  /* 软键盘高度（由原生回调，单位：设备 px） */
  window.__kb = function (px) {
    var s = SCALE || 1;
    var kbs = Math.max(0, (px || 0) / s);
    document.documentElement.style.setProperty('--kbs', kbs + 'px');
  };

  /* ================= 时间 ================= */
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtTime(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function fmtDate(d) { return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + fmtTime(d); }
  function dayKey(d) { return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }

  /* ================= 通用组件 ================= */
  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, 1800);
  }

  var sheetCb = null;
  function showSheet(title, items, opts) {
    var sheetEl = $('#sheet .sheet');
    if (sheetEl) sheetEl.className = 'sheet' + (opts && opts.pop ? ' pop' : '');
    $('#sheetTitle').textContent = title || '';
    var body = $('#sheetBody');
    body.innerHTML = '';
    each(items, function (it) {
      var d = document.createElement('div');
      d.className = 'sheet-item';
      d.textContent = it.label;
      d.onclick = function () { hideSheet(); it.onClick && it.onClick(); };
      body.appendChild(d);
    });
    $('#sheet').classList.add('on');
  }
  function hideSheet() { $('#sheet').classList.remove('on'); sheetCb = null; }

  function avatarPicker(cur, cb) {
    var list = [
      { src: 'img/av_guyunqing.jpg', label: '顾允青' },
      { src: 'img/av_sunian.jpg', label: '苏念' },
      { src: 'img/av_liyanze.jpg', label: '李言责' },
      { src: 'img/av_me.jpg', label: '海绵宝宝' },
      { src: 'img/av_guyunqing_sm.jpg', label: '粉发少女' }
    ];
    var items = [{
      label: '从相册选择图片',
      onClick: function () { pickImageFromGallery(cb); }
    }];
    each(list, function (it) {
      items.push({
        label: (cur && cur.indexOf(it.src) >= 0 ? '✓ ' : '') + '预设头像 · ' + it.label,
        onClick: function () { cb(it.src); }
      });
    });
    showSheet('更换头像', items);
  }

  /* ---------- 从相册选图（走原生，返回压缩后的 dataURL） ---------- */
  function pickImageFromGallery(cb) {
    if (!(window.AndroidBridge && window.AndroidBridge.pickImage)) {
      toast('当前环境不支持相册，请用手机 App');
      return;
    }
    window.__pendingImageCb = cb;
    var id = 'img' + Date.now();
    window.__pendingImageId = id;
    try {
      window.AndroidBridge.pickImage(id);
    } catch (e) {
      window.__pendingImageCb = null;
      toast('打开相册失败');
    }
  }

  window.__img = {
    picked: function (id, dataUrl) {
      if (id !== window.__pendingImageId) return;
      var cb = window.__pendingImageCb;
      window.__pendingImageId = null;
      window.__pendingImageCb = null;
      if (!cb || !dataUrl) return;
      cb(dataUrl);
      toast('头像已更新');
    },
    fail: function (id, msg) {
      if (id !== window.__pendingImageId) return;
      window.__pendingImageId = null;
      window.__pendingImageCb = null;
      toast(msg || '没有选择图片');
    }
  };

  /* ================= 路由 ================= */
  var TAB_PAGES = { chats: 1, contacts: 1, discover: 1, me: 1 };
  var CHROME = {
    chats:    { title: '微聊', action: 'plus' },
    contacts: { title: '通讯录', action: 'plus' },
    discover: { title: '发现', action: 'search' },
    me:       { title: '我', action: 'none' },
    search:   { title: '', back: true, action: 'none' },
    chat:     { title: '', back: true, action: 'more' },
    meet:     { title: '线下见面', back: true, action: 'more' },
    media:    { title: '查看原图', back: true, action: 'none' },
    add:      { title: '添加朋友', back: true, action: 'none' },
    edit:     { title: '朋友资料', back: true, action: 'save' },
    card:     { title: '详细资料', back: true, action: 'more' },
    settings: { title: '设置', back: true, action: 'none' },
    api:      { title: 'AI 模型', back: true, action: 'none' },
    relations:{ title: '角色关联', back: true, action: 'none' },
    prompts:  { title: '系统级提示词', back: true, action: 'none' },
    saves:    { title: '存档管理', back: true, action: 'none' },
    memory:   { title: '记忆管理', back: true, action: 'none' },
    memchar:  { title: '角色记忆', back: true, action: 'none' },
    moments:  { title: '朋友圈', back: true, action: 'plus' },
    meprofile:{ title: '我的资料', back: true, action: 'none' },
    usermoments:{ title: '朋友圈', back: true, action: 'none' },
    wf:       { title: '里推', back: true, action: 'more' },
    wfdm:     { title: '私信', back: true, action: 'none' },
    wfchat:   { title: '', back: true, action: 'more' },
    wffeed:   { title: '平台动态', back: true, action: 'none' },
    wfvideo:  { title: '小视频', back: true, action: 'none' },
    wfshop:   { title: '购物区', back: true, action: 'none' },
    wfadult:  { title: 'VIP 写作要求', back: true, action: 'none' },
    wfbook:   { title: '世界书导入', back: true, action: 'none' },
    wfnote:   { title: '笔记', back: true, action: 'none' },
    wfblogger:{ title: '主页', back: true, action: 'more' }
  };

  var cur = { page: 'chats', param: null };
  var history = [];

  function go(page, param, replace) {
    if (cur.page !== page || cur.param !== param) {
      if (!replace) history.push({ page: cur.page, param: cur.param });
    }
    cur.page = page; cur.param = param || null;
    render();
    location.hash = '#/' + page + (param ? '/' + param : '');
  }
  function back() {
    var h = history.pop();
    if (h) { cur.page = h.page; cur.param = h.param; render(); location.hash = '#/' + h.page + (h.param ? '/' + h.param : ''); }
    else { go('chats', null, true); }
  }

  function render() {
    var page = cur.page;
    // tabbar / chrome
    if (TAB_PAGES[page]) document.body.classList.add('has-tab');
    else document.body.classList.remove('has-tab');
    document.body.classList.toggle('no-nav', page === 'login');

    each($$('.page'), function (p) { p.classList.remove('active'); });
    var target = $('#p-' + page);
    if (target) target.classList.add('active');

    var cfg = CHROME[page] || { title: '' };
    $('#navTitle').textContent = cfg.title || '';
    $('#navBack').classList.toggle('show', !!cfg.back);
    var nav = $('#navAction');
    nav.className = 'nav-action';
    nav.onclick = null;
    nav.innerHTML = '';
    if (cfg.action === 'none' || !cfg.action) { nav.classList.add('hide'); }
    else if (cfg.action === 'plus') { nav.classList.add('act-plus'); }
    else if (cfg.action === 'search') { nav.classList.add('act-search'); }
    else if (cfg.action === 'more') { nav.classList.add('act-more'); }
    else if (cfg.action === 'save') { nav.classList.add('hide'); }
    if (cfg.action === 'search') { nav.onclick = function () { go('search'); }; }

    pageRenderers[page] && pageRenderers[page]();

    // tab 高亮
    each($$('#tabbar .tab'), function (t) {
      t.classList.toggle('on', t.getAttribute('data-tab') === page);
    });
  }

  /* ================= 各页面渲染 ================= */
  var pageRenderers = {};

  /* ---- 消息列表 ---- */
  pageRenderers.chats = function () {
    var box = $('#chatList');
    box.innerHTML = '';
    each(S.characters, function (c) {
      var last = window.Store.lastMsg(c.id);
      var row = document.createElement('div');
      row.className = 'chat-row' + ((c.unread || 0) > 0 ? ' unread' : '');
      row.innerHTML =
        '<div class="chat-av"><img src="' + esc(c.avatar) + '">' +
        ((c.unread || 0) > 0 ? '<span class="badge">' + (c.unread > 99 ? '99+' : c.unread) + '</span>' : '') +
        '</div>' +
        '<div class="chat-main">' +
        '<div class="chat-name"><b>' + esc(c.name) + '</b><span class="chat-time">' + esc(last ? (last.ts || '') : '') + '</span></div>' +
        '<div class="chat-preview">' + esc(last ? last.text : '') + '</div>' +
        '</div>';
      row.onclick = function () { window.Store.clearUnread(c.id); go('chat', c.id); };
      var avEl = $('.chat-av', row);
      if (avEl) {
        avEl.onclick = function (e) {
          e.stopPropagation();
          go('card', c.id);
        };
      }
      box.appendChild(row);
    });
  };

  /* ---- 通讯录 ---- */
  pageRenderers.contacts = function () {
    var box = $('#contactList');
    var html = '<div class="disc-group" style="margin-top:0">';
    each(S.characters, function (c) {
      html += '<div class="contact-row" data-id="' + c.id + '">' +
        '<div class="chat-av"><img src="' + esc(c.avatar) + '"></div>' +
        '<div class="contact-name">' + esc(c.name) + '</div></div>';
    });
    html += '</div><p class="empty">共 ' + S.characters.length + ' 位朋友，点击右上角 ＋ 添加</p>';
    box.innerHTML = html;
    each($$('.contact-row', box), function (r) {
      r.onclick = function () { go('card', r.getAttribute('data-id')); };
    });
  };

  /* ---- 发现 ---- */
  pageRenderers.discover = function () {
    var box = $('#discoverList');
    var wfvip = (window.WF && window.WF.isVip()) ? 'VIP' : '普通';
    var html = '<div class="disc-group"><div class="disc-row" data-key="wf">' +
      '<span class="disc-ico wf-ico"></span>' +
      '<span class="disc-lb">里推</span>' +
      '<span class="disc-right wf-mode-tag' + (wfvip === 'VIP' ? ' vip' : '') + '">' + wfvip + '</span>' +
      '</div></div>', g = -1;
    each(window.SEED.discover, function (it) {
      if (it.group !== g) { if (g >= 0) html += '</div>'; html += '<div class="disc-group">'; g = it.group; }
      html += '<div class="disc-row" data-key="' + it.key + '">' +
        '<span class="disc-ico" style="background-image:url(' + it.icon + ')"></span>' +
        '<span class="disc-lb">' + esc(it.label) + '</span>' +
        (it.right ? '<span class="disc-right">' + esc(it.right) + '</span>' : '<span class="disc-arrow"></span>') +
        '</div>';
    });
    html += '</div>';
    box.innerHTML = html;
    each($$('.disc-row', box), function (r) {
      r.onclick = function () {
        if (r.getAttribute('data-key') === 'wf') { go('wf'); return; }
        toast('「' + (r.querySelector('.disc-lb').textContent) + '」暂未接入');
      };
    });
  };

  /* ---- 里推 WeFuck ---- */
  pageRenderers.wf = function () { window.WF.renderHome(); };
  pageRenderers.wfnote = function () { window.WF.renderNote(cur.param); };
  pageRenderers.wfblogger = function () { window.WF.renderBlogger(cur.param); };
  pageRenderers.wfdm = function () { window.WF.renderDmList(); };
  pageRenderers.wfchat = function () { window.WF.renderChatPage(cur.param); };
  pageRenderers.wfadult = function () { window.WF.renderAdult(); };
  pageRenderers.wfbook = function () { window.WF.renderBook(); };

  /* ---- 我 ---- */
  pageRenderers.me = function () {
    var box = $('#meScroll');
    var html = '<div class="me-card" data-go="meprofile">' +
      '<img class="me-av" src="' + esc(S.me.avatar) + '">' +
      '<div class="me-info"><h3>' + esc(S.me.name) + '</h3><p>微信号：' + esc(S.me.wxid) + '</p></div></div>';
    var g = -1;
    each(window.SEED.meMenu, function (it) {
      if (it.group !== g) { if (g >= 0) html += '</div>'; html += '<div class="me-group">'; g = it.group; }
      html += '<div class="me-row" data-key="' + it.key + '">' +
        '<span class="me-ico" style="background-image:url(' + it.icon + ')"></span>' +
        '<span class="me-lb">' + esc(it.label) + '</span><span class="me-arrow"></span></div>';
    });
    html += '</div>';
    box.innerHTML = html;
    each($$('.me-row', box), function (r) {
      r.onclick = function () {
        var k = r.getAttribute('data-key');
        if (k === 'settings') go('settings');
        else if (k === 'moments') go('moments');
        else toast('「' + r.querySelector('.me-lb').textContent + '」暂未接入');
      };
    });
    $('.me-card', box).onclick = function () { go('meprofile'); };
  };

  /* ---- 聊天 ---- */
  var chatCid = null, streaming = false;
  pageRenderers.chat = function () {
    chatCid = cur.param;
    mediaCid = null;
    mediaIdx = -1;
    var c = window.Store.char(chatCid);
    $('#navTitle').textContent = c ? c.name : '聊天';
    var nav = $('#navAction');
    nav.onclick = function () {
      showSheet('', [
        { label: '查看资料', onClick: function () { go('card', chatCid); } },
        { label: '编辑人设', onClick: function () { go('edit', chatCid); } },
        { label: '清空聊天记录', onClick: function () { S.chats[chatCid] = []; window.Store.save(); render(); } }
      ]);
    };
    renderChat();
  };

  function renderChat() {
    var body = $('#chatBody');
    var c = window.Store.char(chatCid);
    if (!c) { body.innerHTML = '<p class="empty">角色不存在</p>'; return; }
    var arr = window.Store.chatOf(chatCid);
    var html = '';
    each(arr, function (m, i) {
      if (m.role === 'date') { html += '<div class="date-chip"><span>' + esc(m.text) + '</span></div>'; return; }
      if (m.role === 'meet') { html += '<div class="meet-div meet-go" data-cid="' + esc(c.id) + '"><span>线下见面 · ' + esc(m.text) + '（点击进入）</span></div>'; return; }
      if (m.role === 'meetend') { html += '<div class="meet-div"><span>见面结束</span></div>'; return; }
      if (m._off) { html += '<div class="meet-card">' + esc(m.text) + '</div>'; return; }
      var out = m.role === 'me';
      var av = out ? S.me.avatar : c.avatar;
      var parts = out ? [m.text] : splitMsgText(m.text);
      each(parts, function (part, segIdx) {
        var b = bubbleHtml({ text: part });
        var st = !out ? stickerOf(part) : null;
        var inner = st
          ? '<div class="msg-bubble has-media"><div class="sticker">' + esc(st) + '</div></div>'
          : '<div class="msg-bubble' + (b.hasMedia ? ' has-media' : '') + '">' + b.html + '</div>';
        html += '<div class="msg ' + (out ? 'out' : 'in') + '" data-i="' + i + '" data-seg="' + segIdx + '">' +
          '<img class="msg-av" data-who="' + (out ? 'me' : esc(c.id)) + '" src="' + esc(av) + '">' +
          inner + '</div>';
      });
    });
    if (streaming) html += '<div class="chat-tip">对方正在输入…</div>';
    body.innerHTML = html;
    each($$('.meet-go', body), function (g) {
      g.onclick = function () { go('meet', g.getAttribute('data-cid') || chatCid); };
    });
    bindMsgActions(body);
    scrollChatToEnd();
    renderMeetBar();
  }

  /* ---------- 图片/视频：用文字描述表示 ---------- */
  /* 兜底清洗：去掉历史遗留的 "nullnull..."（JSON null 被误转成字符串的产物） */
  function sanitizeText(t) {
    var s = String(t == null ? '' : t);
    s = s.replace(/^(?:\s*null)+\s*/i, '');          // 开头的连续 null
    s = s.replace(/(?:null){3,}/gi, '');             // 正文里成串的 null
    return s;
  }

  function bubbleHtml(m) {
    var segs = mediaSegments(sanitizeText(m.text));
    var hasMedia = false, h = '';
    each(segs, function (s) {
      if (s.t === 'text') {
        if (String(s.v).trim()) h += '<div class="seg-text">' + esc(s.v) + '</div>';
      } else {
        hasMedia = true;
        var label = s.t === 'video' ? '视频' : (s.t === 'audio' ? '语音' : '图片');
        h += '<div class="media-card ' + s.t + '">' +
               '<span class="media-tag">' + label + '</span>' +
               '<div class="media-desc">' + esc(s.v || '（暂无画面描述）') + '</div>' +
             '</div>';
      }
    });
    return { html: h, hasMedia: hasMedia };
  }

  function mediaSegments(text) {
    var lines = String(text == null ? '' : text).split('\n');
    var segs = [], buf = [];
    function flush() { if (buf.length) { segs.push({ t: 'text', v: buf.join('\n') }); buf = []; } }
    each(lines, function (ln) {
      var m = /^\s*[\[【]\s*(图片|视频|语音)\s*[\]】]\s*([\s\S]*)$/.exec(ln);
      if (m) {
        flush();
        var kind = m[1] === '视频' ? 'video' : (m[1] === '语音' ? 'audio' : 'image');
        segs.push({ t: kind, v: m[2] || '' });
      } else {
        buf.push(ln);
      }
    });
    flush();
    return segs;
  }


  /* ---------- 一次回复拆成多条（[[MSG]] 分隔） ---------- */
  function splitMsgText(text) {
    var parts = String(text == null ? '' : text).split(/\[\[MSG\]\]/i);
    var out = [];
    each(parts, function (p) {
      var t = String(p).replace(/^\s+|\s+$/g, '');
      if (!t) return;
      // 把句中的 [表情] 拆出来，单独成为一条表情气泡
      var idx = t.search(/\[\s*表情(?:包)?\s*\]/i);
      if (idx > 0) {
        var before = t.slice(0, idx).replace(/\s+$/, '');
        var sticker = t.slice(idx).replace(/^\s+/, '');
        if (before) out.push(before);
        if (sticker) out.push(sticker);
      } else {
        out.push(t);
      }
    });
    return out.length ? out : [''];
  }

  /* ---------- [表情]xxx → 表情包气泡 ---------- */
  function stickerOf(text) {
    var m = /^\s*\[\s*表情(?:包)?\s*\]\s*([\s\S]*)$/.exec(String(text || ''));
    if (!m) return null;
    var content = (m[1] || '').trim();
    return content ? content : '🙂';
  }

  /* ---------- 去掉括号里的动作描写（评论区不该出现） ---------- */
  function stripActions(t) {
    var s = String(t == null ? '' : t);
    s = s.replace(/[（(][^（）()]{0,60}[）)]/g, '');
    s = s.replace(/[【\[][^【】\[\]]{0,40}[】\]]/g, function (m) {
      return /表情|图片|视频|语音/.test(m) ? m : '';
    });
    s = s.replace(/[ \t]{2,}/g, ' ').replace(/^\s+|\s+$/g, '');
    return s;
  }

  function plainText(m) {
    var segs = mediaSegments(m.text);
    var parts = [];
    each(segs, function (s) {
      if (s.t === 'text') parts.push(s.v);
      else parts.push('[' + (s.t === 'video' ? '视频' : s.t === 'audio' ? '语音' : '图片') + ']' + s.v);
    });
    return parts.join('\n').trim();
  }

  /* ---------- 长按菜单：复制 / 重新生成 / 删除 ---------- */
  function attachLongPress(el, handler) {
    var timer = null, sx = 0, sy = 0;
    function clear() { if (timer) { clearTimeout(timer); timer = null; } }
    el.addEventListener('touchstart', function (e) {
      var t = e.touches && e.touches[0]; if (!t) return;
      sx = t.clientX; sy = t.clientY;
      clear();
      timer = setTimeout(function () { timer = null; handler(); }, 450);
    }, { passive: true });
    el.addEventListener('touchmove', function (e) {
      var t = e.touches && e.touches[0]; if (!t) return;
      if (Math.abs(t.clientX - sx) > 12 || Math.abs(t.clientY - sy) > 12) clear();
    }, { passive: true });
    el.addEventListener('touchend', clear);
    el.addEventListener('touchcancel', clear);
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); clear(); handler(); });
  }

  function bindMsgActions(box) {
    each($$('.msg-bubble', box), function (b) {
      var node = b.parentNode;
      var idx = parseInt(node.getAttribute('data-i'), 10);
      attachLongPress(b, function () { openMsgMenu(idx); });
    });
    each($$('.msg-av', box), function (av) {
      av.onclick = function () {
        var who = av.getAttribute('data-who');
        if (who === 'me') go('meprofile');
        else go('card', who);
      };
    });
  }

  /* 长度兜底：AI 写短了就要求扩写一次，避免"故意缩减内容" */
  function ensureLong(text, minLen, sys, cb) {
    var t = String(text || '').trim();
    if (t.length >= minLen) { cb(t); return; }
    window.AI.once([
      { role: 'system', content: sys || '你是扩写助手，只输出正文。' },
      { role: 'user', content: '把下面这段扩写到不少于 ' + minLen + ' 字：保留所有原有细节与语气，只能补充不能删减，不要解释、不要加标题。\n\n' + t }
    ], function (t2) {
      var v = String(t2 || '').trim();
      cb(v.length > t.length ? v : t);
    }, function () { cb(t); }, { maxTokens: 3000 });
  }

  function copyText(txt) {
    if (!txt) { toast('没有可复制的内容'); return; }
    try {
      if (window.AndroidBridge && window.AndroidBridge.copyText) {
        window.AndroidBridge.copyText(txt);
        toast('已复制');
        return;
      }
    } catch (e) {}
    try {
      var ta = document.createElement('textarea');
      ta.value = txt;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      toast('已复制');
    } catch (e) { toast('复制失败'); }
  }

  var lastMenuTs = 0;
  function openMsgMenu(idx) {
    var now = Date.now();
    if (now - lastMenuTs < 700) return;   // 防止长按 + contextmenu 重复弹出
    lastMenuTs = now;
    var arr = window.Store.chatOf(chatCid);
    var m = arr[idx];
    if (!m || m.role === 'date') return;
    var items = [
      { label: '复制', onClick: function () { copyText(plainText(m)); } }
    ];
    var mmMedia = /[\[【](图片|视频)[\]】]/.exec(String(m.text || ''));
    if (mmMedia) {
      items.push({ label: '查看原图', onClick: function () { openMedia({ idx: idx, kind: mmMedia[1] }); } });
    }
    if (m.role === 'ai') {
      items.push({ label: '重新生成', onClick: function () { regenerate(idx); } });
    }
    items.push({
      label: '删除', onClick: function () {
        arr.splice(idx, 1);
        window.Store.save();
        renderChat();
        toast('已删除');
      }
    });
    showSheet('', items, { pop: true });
  }

  function regenerate(idx) {
    if (streaming) { toast('等对方说完'); return; }
    var arr = window.Store.chatOf(chatCid);
    if (arr[idx] && arr[idx].role !== 'ai') { toast('只能重新生成角色消息'); return; }
    var msgs = window.AI.buildMessages(chatCid, null, idx);
    arr.splice(idx, 1);
    var aiMsg = { role: 'ai', text: '', ts: fmtTime(new Date()) };
    arr.splice(idx, 0, aiMsg);
    streaming = true;
    window.Store.save();
    renderChat();
    window.AI.chat(chatCid,
      function (delta) {
        aiMsg.text += delta;
        updateStreamBubble(idx, aiMsg.text);
      },
      function () {
        streaming = false;
        if (!aiMsg.text) arr.splice(idx, 1);
        window.Store.save();
        renderChat();
      },
      function (err) {
        streaming = false;
        arr.splice(idx, 1);
        window.Store.save();
        renderChat();
        toast(err || '请求失败');
      },
      msgs
    );
  }

  function updateStreamBubble(idx, text) {
    var nodes = $('#chatBody').querySelectorAll('.msg[data-i="' + idx + '"]');
    if (!nodes || !nodes.length) return;
    var parts = splitMsgText(text);
    // 只有部分数变化时才整体重排，避免闪烁
    if (nodes.length !== parts.length) {
      var chatArr = window.Store.chatOf(chatCid);
      if (chatArr[idx]) chatArr[idx].text = text;
      renderChatKeepScroll();
      return;
    }
    for (var k = 0; k < parts.length; k++) {
      var bubble = nodes[k].querySelector('.msg-bubble');
      if (!bubble) continue;
      var st = stickerOf(parts[k]);
      if (st) { bubble.innerHTML = '<div class="sticker">' + esc(st) + '</div>'; }
      else {
        var b = bubbleHtml({ text: parts[k] });
        bubble.innerHTML = b.html;
        bubble.className = 'msg-bubble' + (b.hasMedia ? ' has-media' : '');
      }
    }
    scrollChatToEnd();
  }

  function renderChatKeepScroll() {
    var sc = $('#chatScroll');
    var atBottom = sc ? (sc.scrollHeight - sc.scrollTop - sc.clientHeight < 120) : true;
    renderChat();
    if (atBottom) scrollChatToEnd();
  }
  function scrollChatToEnd() {
    var sc = $('#chatScroll');
    if (sc) sc.scrollTop = sc.scrollHeight;
  }

  function sendChat() {
    if (streaming) { toast('等对方说完'); return; }
    var inp = $('#chatInput');
    var txt = (inp.value || '').trim();
    if (!txt) return;
    inp.value = '';
    var arr = window.Store.chatOf(chatCid);
    // 日期分隔
    var now = new Date();
    var lastDate = null;
    for (var i = arr.length - 1; i >= 0; i--) if (arr[i].role === 'date') { lastDate = arr[i]; break; }
    if (!lastDate || lastDate._d !== dayKey(now)) {
      arr.push({ role: 'date', text: fmtDate(now), _d: dayKey(now) });
    }
    var cChat = window.Store.char(chatCid) || {};
    if (cChat.chatMode === 'offline') {
      inp.value = txt;
      toast('线下见面中，请到见面页说');
      go('meet', cChat.id);
      return;
    }
    arr.push({ role: 'me', text: txt, ts: fmtTime(now) });
    if (cChat.chatMode === 'offline') arr[arr.length - 1]._off = true;
    var aiMsg = { role: 'ai', text: '', ts: fmtTime(now) };
    arr.push(aiMsg);
    streaming = true;
    window.Store.save();
    renderChat();

    var first = true;
    window.AI.chat(chatCid,
      function (delta) {
        aiMsg.text += delta;
        first = false;
        var arr2 = window.Store.chatOf(chatCid);
        updateStreamBubble(arr2.length - 1, aiMsg.text);
      },
      function () {
        streaming = false;
        var cDone = window.Store.char(chatCid) || {};
        if (cDone.chatMode === 'offline') aiMsg._off = true;
        if (!aiMsg.text) { arr.pop(); window.Store.save(); renderChat(); return; }
        refineMedia(aiMsg.text, function (t2) {
          if (t2 && t2 !== aiMsg.text) aiMsg.text = t2;
          window.Store.save();
          renderChat();
        });
      },
      function (err) {
        streaming = false;
        arr.pop();
        window.Store.save();
        renderChat();
        toast(err || '请求失败');
      }
    );
  }


  /* ============ 线下见面：发起 / 结束 / 状态条 / 二级媒体 ============ */
  function promptGet(key, vars) {
    return (window.PROMPTS2 && window.PROMPTS2.get(key, vars)) || '';
  }

  function pickScene(text) {
    var t = String(text || '');
    var keys = ['咖啡', '便利店', '楼下', '公园', '电影', '餐厅', '商场', '学校', '公司', '酒吧', '书店', '海边', '家', '地铁'];
    for (var i = 0; i < keys.length; i++) if (t.indexOf(keys[i]) >= 0) return keys[i];
    return '见面';
  }

  function renderMeetBar() {
    var page = $('#p-chat');
    if (!page) return;
    var bar = $('#meetBar');
    var c = window.Store.char(chatCid) || {};
    if (c.chatMode !== 'offline') { if (bar) bar.parentNode.removeChild(bar); return; }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'meetBar';
      bar.className = 'meet-bar';
      var inbar = $('#p-chat .inputbar');
      if (inbar && inbar.parentNode) inbar.parentNode.insertBefore(bar, inbar);
      else page.appendChild(bar);
    }
    bar.innerHTML = '<span class="meet-dot"></span><span class="meet-tx">线下见面中 · ' + esc(c.scene || '见面') + '</span>' +
      '<button class="meet-end" id="meetOpen">进入</button>';
    var btn = $('#meetOpen', bar);
    if (btn) btn.onclick = function () { go('meet', c.id); };
  }

  function recentTalk(n) {
    var arr = window.Store.chatOf(chatCid) || [];
    var out = [];
    for (var i = arr.length - 1; i >= 0 && out.length < (n || 8); i--) {
      var m = arr[i];
      if (m.role === 'date' || m.role === 'meet' || m.role === 'meetend') continue;
      out.unshift((m.role === 'me' ? '玩家：' : '我：') + String(m.text || '').replace(/\[\[MSG\]\]/g, ' '));
    }
    return out.join('\n');
  }

  function startMeet() {
    if (streaming) { toast('等对方说完'); return; }
    var c = window.Store.char(chatCid);
    if (!c) return;
    if (c.chatMode === 'offline') { toast('已经在见面中了'); return; }
    if (!window.Store.state.settings.apiKey) { toast('请先在 设置 → AI 模型 填写 API Key'); return; }
    var n = (c.inviteCount || 0) + 1;
    var sys = promptGet('meetJudge', { inviteCount: n });
    if (!sys) sys = '玩家提出线下见面。同意输出 ASK|一句话，拒绝输出 REFUSE|一句话。';
    if (n >= 5) sys += '\n（这是第 ' + n + ' 次邀请，已累计 5 次以上，必须同意。）';
    toast('正在等对方回应…');
    window.AI.once([
      { role: 'system', content: sys },
      { role: 'user', content: '最近聊天：\n' + (recentTalk(8) || '（刚认识）') + '\n\n玩家第 ' + n + ' 次提出线下见面。' }
    ], function (txt) {
      var line = String(txt || '').trim().split('\n')[0] || '';
      var isAsk = /^ASK\s*[|｜]/.test(line);
      var isRef = /^REFUSE\s*[|｜]/.test(line);
      var body = line.replace(/^(ASK|REFUSE)\s*[|｜]\s*/, '').trim();
      if (!body) body = isAsk ? '行吧。' : '今天不太行，改天吧。';
      var arr = window.Store.chatOf(chatCid);
      arr.push({ role: 'ai', text: body, ts: fmtTime(new Date()) });
      if (isAsk || n >= 5) {
        var scene = pickScene(body);
        c.chatMode = 'offline';
        c.scene = scene;
        c.meetSegs = [];
        c.inviteCount = 0;
        arr.push({ role: 'meet', text: scene, ts: fmtTime(new Date()) });
        window.Store.save();
        renderChat();
        toast('线下见面开始 · ' + scene);
        go('meet', c.id);
      } else {
        c.inviteCount = n;
        window.Store.save();
        renderChat();
        toast(isRef ? 'TA 这次没答应（第 ' + n + ' 次）' : 'TA 没有正面回答（第 ' + n + ' 次）');
      }
    }, function (e) { toast('失败：' + e); });
  }

  function endMeet() {
    var c = window.Store.char(meetCid || chatCid);
    if (!c || c.chatMode !== 'offline') { go('chat', c ? c.id : chatCid); return; }
    toast('正在写这次见面的收尾…');
    var segs = c.meetSegs || [];
    var sceneTxt = segs.map(function (s) { return s.role === 'me' ? '你：' + s.text : s.text; }).join('\n');
    var sys = promptGet('offlineMeet', { scene: c.scene || '见面', time: new Date().toLocaleString(), name: c.name || '她' })
      || '【线下见面中】';
    sys += '\n\n现在见面要结束了。请输出两部分，用 ===SUMMARY=== 分隔：\n'
      + '第一部分：这次见面的收尾（500–800 字，把场景收掉：怎么分开、最后一句话、最后看到的画面）\n'
      + '===SUMMARY===\n'
      + '第二部分：一份 150–250 字的「见面纪要」，第三人称、客观：在哪见的、双方穿什么、发生了什么、说过什么关键的话、关系有什么变化。只记事实，不写情绪抒情。';
    window.AI.once([
      { role: 'system', content: sys },
      { role: 'user', content: '见面到这里结束。\n\n刚才发生的：\n' + (sceneTxt.slice(-2500) || '（刚见面不久）') }
    ], function (txt) {
      var raw = String(txt || '').trim();
      var parts = raw.split(/===SUMMARY===/i);
      var closing = (parts[0] || '').trim();
      var summary = (parts[1] || '').trim();
      var arr = window.Store.chatOf(c.id);
      // 把线下剧情写回聊天记录（带 _off 标记：可读，但不喂给线上模型）
      each(segs, function (s) {
        if (s.role === 'me') arr.push({ role: 'me', text: s.text, _off: true, ts: s.ts || fmtTime(new Date()) });
        else arr.push({ role: 'ai', text: s.text, _off: true, ts: s.ts || fmtTime(new Date()) });
      });
      if (closing) arr.push({ role: 'ai', text: closing, _off: true, ts: fmtTime(new Date()) });
      arr.push({ role: 'meetend', text: '见面结束', ts: fmtTime(new Date()) });
      c.lastMeet = { scene: c.scene || '见面', brief: (summary || closing).slice(0, 80), summary: summary || '' };
      c.meetHistory = c.meetHistory || [];
      c.meetHistory.push({
        at: Date.now(), scene: c.scene || '见面',
        summary: summary || '', closing: closing || ''
      });
      if (c.meetHistory.length > 20) c.meetHistory = c.meetHistory.slice(-20);
      c.chatMode = 'online';
      c.scene = '';
      c.meetSegs = [];
      window.Store.save();
      toast('已结束见面，回到线上');
      go('chat', c.id);
      renderChat();
    }, function (e) { toast('收尾失败：' + e); }, { maxTokens: 4000 });
  }

  /* ============ 线下见面独立页面 ============ */
  var meetCid = null, meetBusy = false;

  function meetContext(c, upto) {
    var segs = (c.meetSegs || []);
    if (typeof upto === 'number') segs = segs.slice(0, upto);
    var out = [];
    for (var i = Math.max(0, segs.length - 4); i < segs.length; i++) {
      out.push(segs[i].role === 'me' ? '玩家：' + segs[i].text : segs[i].text);
    }
    return out.join('\n\n');
  }

  function renderMeet() {
    var c = window.Store.char(meetCid);
    var box = $('#meetBody');
    if (!c || !box) return;
    $('#navTitle').textContent = '线下见面 · ' + (c.scene || '见面');
    var segs = c.meetSegs || [];
    var html = '<div class="meet-hd"><div class="meet-hd-t">' + esc(c.scene || '见面') + '</div>' +
      '<div class="meet-hd-s">' + fmtDate(new Date()) + ' · 线下</div></div>';
    if (!segs.length) {
      html += '<div class="meet-empty">刚见面，先说句话吧</div>';
    }
    each(segs, function (s, i) {
      if (s.role === 'me') {
        html += '<div class="meet-line" data-i="' + i + '">' +
          '<div class="meet-line-tx"><span class="meet-who">你</span>' + esc(s.text) + '</div>' +
          '<div class="meet-acts">' +
            '<button class="meet-act" data-act="copy" data-i="' + i + '">复制</button>' +
            '<button class="meet-act del" data-act="del" data-i="' + i + '">删除</button>' +
          '</div>' +
        '</div>';
      } else {
        html += '<div class="meet-seg" data-i="' + i + '">' +
          '<div class="meet-tx">' + esc(s.text) + '</div>' +
          '<div class="meet-acts">' +
            '<button class="meet-act" data-act="regen" data-i="' + i + '">重新生成</button>' +
            '<button class="meet-act" data-act="copy" data-i="' + i + '">复制</button>' +
            '<button class="meet-act del" data-act="del" data-i="' + i + '">删除</button>' +
            '<span class="meet-len">' + String(s.text || '').length + ' 字</span>' +
          '</div></div>';
      }
    });
    if (meetBusy) html += '<div class="meet-loading">正在写…</div>';
    box.innerHTML = html;
    each($$('.meet-act', box), function (b) {
      b.onclick = function () {
        var idx = parseInt(b.getAttribute('data-i'), 10);
        var act = b.getAttribute('data-act');
        var cc = window.Store.char(meetCid) || {};
        var seg = (cc.meetSegs || [])[idx];
        if (act === 'regen') meetRegen(idx);
        else if (act === 'copy') copyText(seg ? seg.text : '');
        else meetDel(idx);
      };
    });
    var sc = $('#meetScroll');
    if (sc) sc.scrollTop = sc.scrollHeight;
    var nav = $('#navAction');
    if (nav) {
      nav.onclick = function () {
        window.__UI.sheet('线下见面', [
          { label: '结束见面', onClick: endMeet },
          { label: '重新生成最后一段', onClick: function () { meetRegen(-1); } },
          { label: '回到聊天（不结束）', onClick: function () { go('chat', c.id); } }
        ]);
      };
    }
  }

  function meetGen(c, before, cb) {
    if (meetBusy) { toast('等这段写完'); return; }
    meetBusy = true;
    renderMeet();
    var sys = promptGet('offlineMeet', { scene: c.scene || '见面', time: fmtDate(new Date()), name: c.name || '她' }) || '';
    var ask = (before ? '前面发生的事：\n' + before + '\n\n' : '（刚刚见面，还没发生什么）\n\n')
      + '接着往下写一段，500–800 字，第三人称：玩家称「你」，角色用' + (c.name || '她') + '的名字；不要总结、不要跳时间。';
    window.AI.once([
      { role: 'system', content: sys },
      { role: 'user', content: ask }
    ], function (txt) {
      var t = String(txt || '').trim();
      if (!t) { meetBusy = false; renderMeet(); toast('生成失败'); return; }
      ensureLong(t, 480, sys, function (t2) {
        meetBusy = false;
        cb(t2);
        window.Store.save();
        renderMeet();
      });
    }, function (e) {
      meetBusy = false;
      renderMeet();
      toast('生成失败：' + e);
    }, { maxTokens: 3200 });
  }

  function meetSend() {
    var c = window.Store.char(meetCid);
    var inp = $('#meetInput');
    if (!c || !inp) return;
    var txt = String(inp.value || '').trim();
    if (!txt) return;
    inp.value = '';
    c.meetSegs = c.meetSegs || [];
    c.meetSegs.push({ role: 'me', text: txt, ts: fmtTime(new Date()) });
    window.Store.save();
    renderMeet();
    var before = meetContext(c);
    meetGen(c, before, function (t) {
      c.meetSegs.push({ role: 'ai', text: t, ts: fmtTime(new Date()) });
    });
  }

  function meetRegen(idx) {
    var c = window.Store.char(meetCid);
    if (!c) return;
    c.meetSegs = c.meetSegs || [];
    var upto = idx < 0 ? c.meetSegs.length : idx;
    var before = meetContext(c, upto);
    if (idx >= 0 && c.meetSegs[idx]) c.meetSegs.splice(idx, 1);
    else c.meetSegs = c.meetSegs.filter(function (x) { return x.role === 'me'; });
    window.Store.save();
    renderMeet();
    meetGen(c, before, function (t) {
      c.meetSegs.push({ role: 'ai', text: t, ts: fmtTime(new Date()) });
    });
  }

  function meetDel(idx) {
    var c = window.Store.char(meetCid);
    if (!c) return;
    c.meetSegs = c.meetSegs || [];
    if (!c.meetSegs[idx]) return;
    window.__UI.sheet('删除这一段？', [{
      label: '删除', onClick: function () {
        c.meetSegs.splice(idx, 1);
        window.Store.save();
        renderMeet();
        toast('已删除');
      }
    }]);
  }

  /* ============ 查看原图 + 画面细节问答 ============ */
  var mediaCid = null, mediaIdx = -1, mediaBusy = false;

  function findLastMedia(cid) {
    var arr = window.Store.chatOf(cid) || [];
    for (var i = arr.length - 1; i >= 0; i--) {
      var m = arr[i];
      if (!m || m.role !== 'ai' || !m.text) continue;
      var mm = /[\[【](图片|视频)[\]】]\s*([^\n]*)/.exec(String(m.text));
      if (mm) return { idx: i, kind: mm[1], desc: mm[2] || '' };
    }
    return null;
  }

  var mediaHashKey = '';
  function mediaHash(t) {
    var s2 = String(t || ''), h = 0;
    for (var i = 0; i < s2.length; i++) h = (h * 31 + s2.charCodeAt(i)) % 1000000007;
    return h + '_' + s2.length;
  }
  function openMedia(info) {
    if (!info) { toast('还没有发过图片或视频'); return; }
    mediaCid = chatCid;
    mediaIdx = info.idx;
    var a0 = window.Store.chatOf(chatCid) || [];
    mediaHashKey = a0[info.idx] ? mediaHash(a0[info.idx].text) : '';
    go('media', chatCid);
  }
  function currentMediaMsg(cid) {
    var arr = window.Store.chatOf(cid) || [];
    var m = arr[mediaIdx];
    if (m && (!mediaHashKey || mediaHash(m.text) === mediaHashKey)) return m;
    if (mediaHashKey) {
      for (var i = 0; i < arr.length; i++) {
        if (arr[i] && arr[i].text && mediaHash(arr[i].text) === mediaHashKey) { mediaIdx = i; return arr[i]; }
      }
    }
    return null;
  }

  function mediaSegs(text) {
    var out = [];
    var re = /[\[【](图片|视频|语音)[\]】]\s*([^\n]*)/g, m;
    while ((m = re.exec(String(text || '')))) out.push({ kind: m[1], desc: m[2] || '' });
    return out;
  }

  function renderMedia() {
    var box = $('#mediaBody');
    if (!box) return;
    var cid = mediaCid || chatCid;
    var arr = window.Store.chatOf(cid) || [];
    var m = currentMediaMsg(cid);
    if (!m) { back(); return; }
    var c = window.Store.char(cid) || {};
    var segs = mediaSegs(m.text);
    if (!segs.length) { back(); return; }
    var kind = segs[0].kind;
    $('#navTitle').textContent = kind === '视频' ? '视频细节' : '查看原图';

    var cards = '';
    each(segs, function (s, i) {
      cards += '<div class="md-card" data-si="' + i + '">' +
        '<div class="md-tag">' + esc(s.kind) + '</div>' +
        '<div class="md-desc">' + esc(s.desc || '（暂无画面描述）') + '</div>' +
        '<div class="md-card-acts">' +
          '<button class="md-cact" data-cact="copy" data-si="' + i + '">复制</button>' +
          '<button class="md-cact" data-cact="edit" data-si="' + i + '">修改描述</button>' +
          (s.desc ? '<span class="md-len">' + String(s.desc).length + ' 字</span>' : '') +
        '</div></div>';
    });

    var qa = m.qa || [];
    var qaHtml = '';
    if (!qa.length) {
      qaHtml = '<div class="md-tip">可以问画面细节，比如「她手上拿着什么」「背景里那扇窗开着吗」「镜头离她多远」</div>';
    } else {
      each(qa, function (x, qi) {
        qaHtml += '<div class="md-q"><span class="md-who">你</span>' + esc(x.q) + '</div>';
        if (x.a) {
          qaHtml += '<div class="md-a"><img class="msg-av" src="' + esc(c.avatar || 'img/av_me.jpg') + '">' +
            '<div class="md-a-main"><div class="md-a-tx">' + esc(x.a) + '</div>' +
            '<div class="md-a-acts">' +
              '<button class="md-act" data-act="regen" data-i="' + qi + '">重新写</button>' +
              '<button class="md-act" data-act="copy" data-i="' + qi + '">复制</button>' +
              '<button class="md-act del" data-act="del" data-i="' + qi + '">删除</button>' +
              '<span class="md-a-len">' + String(x.a).length + ' 字</span>' +
            '</div></div></div>';
        }
      });
    }
    if (mediaBusy) qaHtml += '<div class="md-loading">正在看画面…</div>';

    box.innerHTML =
      '<div class="md-hd"><img class="msg-av" src="' + esc(c.avatar || 'img/av_me.jpg') + '">' +
        '<span class="md-hd-nm">' + esc(c.name || '') + '</span>' +
        '<span class="md-hd-tm">' + esc(m.ts || '') + '</span></div>' +
      cards +
      '<div class="md-sec">画面细节提问</div>' +
      '<div id="mdQA">' + qaHtml + '</div>';

    each($$('.md-act', box), function (b) {
      b.onclick = function () {
        var qi = parseInt(b.getAttribute('data-i'), 10);
        var act = b.getAttribute('data-act');
        var mm = mediaQaOf();
        if (act === 'regen') mediaRegen(qi);
        else if (act === 'copy') copyText(mm && mm.qa[qi] ? mm.qa[qi].a : '');
        else mediaDel(qi);
      };
    });
    each($$('.md-cact', box), function (b) {
      b.onclick = function () {
        var si = parseInt(b.getAttribute('data-si'), 10);
        var m2 = mediaQaOf();
        if (!m2) return;
        var segs2 = mediaSegs(m2.text);
        if (!segs2[si]) return;
        if (b.getAttribute('data-cact') === 'copy') copyText(segs2[si].desc);
        else mediaEditDesc(si);
      };
    });
    var sc = $('#mediaScroll');
    if (sc) sc.scrollTop = sc.scrollHeight;
  }

  function mediaQaOf() {
    var cid = mediaCid || chatCid;
    var m = currentMediaMsg(cid);
    if (!m) return null;
    m.qa = m.qa || [];
    return m;
  }

  function mediaAsk(m, qi, cb) {
    var segs = mediaSegs(m.text);
    var base = segs.map(function (s) { return '【' + s.kind + '】' + s.desc; }).join('\n');
    var prev = m.qa.slice(0, qi).map(function (x) { return '问：' + x.q + '\n答：' + x.a; }).join('\n');
    var q = m.qa[qi] ? m.qa[qi].q : '';
    var sys = promptGet('mediaQA', { kind: segs[0].kind }) || '你是画面细节解析器，用第三人称回答画面细节。';
    window.AI.once([
      { role: 'system', content: sys },
      { role: 'user', content: '画面描述：\n' + base + (prev ? '\n\n之前的问答：\n' + prev : '') + '\n\n玩家问：' + q
        + '\n\n（只回答画面内看得见的细节，第三人称，80–150 字，不写台词、心理和剧情）' }
    ], function (txt) {
      ensureLong(String(txt || '').trim(), 70, sys, function (a2) { cb(a2); });
    }, function (e) { cb('（回答失败：' + e + '）'); }, { maxTokens: 1200 });
  }

  function mediaEditDesc(si) {
    var m = mediaQaOf();
    if (!m) return;
    var segs = mediaSegs(m.text);
    if (!segs[si]) return;
    var card = $('.md-card[data-si="' + si + '"]');
    if (!card) return;
    var descEl = $('.md-desc', card);
    var actsEl = $('.md-card-acts', card);
    if (!descEl) return;
    descEl.innerHTML = '<textarea class="md-edit" id="mdEditTa">' + esc(segs[si].desc) + '</textarea>' +
      '<div class="md-edit-acts">' +
        '<button class="md-cact" id="mdEditSave">保存</button>' +
        '<button class="md-cact" id="mdEditCancel">取消</button>' +
      '</div>';
    if (actsEl) actsEl.style.display = 'none';
    $('#mdEditCancel').onclick = function () { renderMedia(); };
    $('#mdEditSave').onclick = function () {
      var v = String($('#mdEditTa').value || '').trim();
      m.text = replaceMediaDesc(m.text, si, v);
      window.Store.save();
      renderMedia();
      toast('描述已修改');
    };
    var ta = $('#mdEditTa');
    if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
  }

  function replaceMediaDesc(text, si, newDesc) {
    var cnt = -1;
    return String(text || '').split('\n').map(function (ln) {
      var mm = /^(\s*)[\[【](图片|视频|语音)[\]】]\s*([\s\S]*)$/.exec(ln);
      if (!mm) return ln;
      cnt++;
      if (cnt !== si) return ln;
      return mm[1] + '[' + mm[2] + ']' + newDesc;
    }).join('\n');
  }

  function mediaRegen(qi) {
    var m = mediaQaOf();
    if (!m || !m.qa[qi] || mediaBusy) return;
    mediaBusy = true;
    renderMedia();
    mediaAsk(m, qi, function (a) {
      mediaBusy = false;
      m.qa[qi].a = a || '（没能看清这一点）';
      window.Store.save();
      renderMedia();
    });
  }

  function mediaDel(qi) {
    var m = mediaQaOf();
    if (!m || !m.qa[qi]) return;
    window.__UI.sheet('删除这条问答？', [{
      label: '删除', onClick: function () {
        m.qa.splice(qi, 1);
        window.Store.save();
        renderMedia();
        toast('已删除');
      }
    }]);
  }

  function mediaSend() {
    var inp = $('#mediaInput');
    if (!inp) return;
    var q = String(inp.value || '').trim();
    if (!q) return;
    inp.value = '';
    var cid = mediaCid || chatCid;
    var m = currentMediaMsg(cid);
    if (!m) return;
    m.qa = m.qa || [];
    m.qa.push({ q: q, a: '' });
    window.Store.save();
    mediaBusy = true;
    renderMedia();
    var qi = m.qa.length - 1;
    mediaAsk(m, qi, function (a) {
      mediaBusy = false;
      m.qa[qi].a = a || '（没能看清这一点）';
      window.Store.save();
      renderMedia();
    });
  }

  /* 图片 / 视频：先过专用提示词再生成 */
  function refineMedia(text, done) {
    var src = String(text || '');
    var re = /[\[【](图片|视频)[\]】]\s*([^\n]*)/g;
    var matches = [], m;
    while ((m = re.exec(src))) matches.push({ kind: m[1], intent: m[2], raw: m[0] });
    if (!matches.length) { done(src); return; }
    var out = src, i = 0;
    (function next() {
      if (i >= matches.length) { done(out); return; }
      var mt = matches[i++];
      var key = mt.kind === '图片' ? 'imgGen' : 'vidGen';
      var sys = promptGet(key);
      if (!sys) { next(); return; }
      window.AI.once([
        { role: 'system', content: sys },
        { role: 'user', content: '内容意图：' + (mt.intent || ('发一段' + mt.kind)) }
      ], function (t) {
        var v = String(t || '').trim();
        var need = mt.kind === '图片' ? 60 : 30;
        ensureLong(v, need, sys, function (v2) {
          if (v2) out = out.split(mt.raw).join('[' + mt.kind + ']' + v2);
          next();
        });
      }, function () { next(); }, { maxTokens: 1600 });
    })();
  }

  /* ---------- 输入栏表情面板 ---------- */
  function toggleEmojiPanel() {
    var bar = $('#emojiBar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'emojiBar';
      bar.className = 'emoji-bar';
      bar.innerHTML = window.SEED.emojis.map(function (e) {
        return '<span class="emoji-item">' + e + '</span>';
      }).join('');
      var page = $('#p-chat');
      page.appendChild(bar);
      each($$('.emoji-item', bar), function (it) {
        it.onclick = function () {
          var inp = $('#chatInput');
          inp.value += it.textContent;
          inp.focus();
        };
      });
    }
    bar.classList.toggle('on');
  }

  /* ---- 添加 / 编辑角色 ---- */
  var draft = null;

  /* ---------- AI 一键完善外貌 / 人设 ---------- */
  function polishField(btn, box, charId) {
    var kind = btn.getAttribute('data-kind');
    var name = ($('#fName', box).value || '').trim() || '未命名';
    var gender = draft && draft.gender ? draft.gender : '未设置';
    var relation = ($('#fRelation', box).value || '').trim() || '朋友';
    var ta = kind === 'appearance' ? $('#fAppearance', box) : $('#fPersona', box);
    var cur = (ta.value || '').trim();
    if (!window.Store.state.settings.apiKey) {
      toast('请先在 设置 → AI 模型 里填写 API Key');
      return;
    }
    var oldLabel = btn.textContent;
    btn.disabled = true;
    btn.textContent = '生成中…';

    var sys = '你是角色设定助手，为微信风格的 AI 角色扮演应用写角色卡。只输出正文，不要解释、不要引号、不要分点、不要括号说明。';
    var ask;
    if (kind === 'appearance') {
      ask = '请为角色「' + name + '」（性别：' + gender + '，与玩家关系：' + relation + '）写一段外貌设定：40到80字，具体到发型、五官、身材、穿着、气质，语言凝练有画面感。'
        + (cur ? '参考并润色下面这段，保留原意但更生动：“' + cur + '”' : '');
    } else {
      ask = '请为角色「' + name + '」（性别：' + gender + '，与玩家关系：' + relation + '）写一段人设设定：60到120字，包含性格、说话语气、对玩家的态度、小习惯或擅长的事。'
        + (cur ? '参考并润色下面这段，保留核心但更立体：“' + cur + '”' : '');
    }
    window.AI.once(
      [{ role: 'system', content: sys }, { role: 'user', content: ask }],
      function (txt) {
        btn.disabled = false;
        btn.textContent = oldLabel;
        if (!txt) { toast('生成失败，请稍后再试'); return; }
        ta.value = String(txt).trim();
        toast(kind === 'appearance' ? '外貌已生成' : '人设已生成');
      },
      function (err) {
        btn.disabled = false;
        btn.textContent = oldLabel;
        toast('生成失败：' + err);
      }
    );
  }

  function charForm(mode, cid) {
    var c = mode === 'edit' ? JSON.parse(JSON.stringify(window.Store.char(cid))) : {
      id: window.Store.newId(), name: '', wxid: 'wx' + Math.floor(Math.random() * 900000 + 100000),
      gender: '未设置', relation: '朋友', region: '', signature: '', avatar: 'img/av_guyunqing.jpg',
      appearance: '', persona: '', relations: [], unread: 0, meetHistory: [], chatMode: 'online'
    };
    draft = c;
    var relOptions = S.characters.filter(function (x) { return x.id !== c.id; });
    var html =
      '<div class="form-group">' +
        '<div class="form-row"><span class="form-lb">头像</span><img class="form-av" id="fAvatar" src="' + esc(c.avatar) + '"></div>' +
        '<div class="form-row"><span class="form-lb">名称</span><input class="form-val" id="fName" value="' + esc(c.name) + '" placeholder="输入名称"></div>' +
        '<div class="form-row"><span class="form-lb">微信号</span><input class="form-val" id="fWxid" value="' + esc(c.wxid) + '"></div>' +
        '<div class="form-row"><span class="form-lb">性别</span><div class="chip-row" id="fGender">' +
          ['未设置', '女', '男'].map(function (g) {
            return '<span class="chip' + (c.gender === g ? ' on' : '') + '" data-v="' + g + '">' + g + '</span>';
          }).join('') + '</div></div>' +
        '<div class="form-row"><span class="form-lb">你和对方的关系</span><input class="form-val" id="fRelation" value="' + esc(c.relation) + '"></div>' +
      '</div>' +
      '<div class="form-group">' +
        '<div class="form-head"><span class="form-sec-t">外貌</span>' +
          '<button class="ai-polish" data-kind="appearance">AI 完善</button></div>' +
        '<textarea class="form-textarea" id="fAppearance" placeholder="对方的外貌设定">' + esc(c.appearance) + '</textarea>' +
      '</div>' +
      '<div class="form-group">' +
        '<div class="form-head"><span class="form-sec-t">人设</span>' +
          '<button class="ai-polish" data-kind="persona">AI 完善</button></div>' +
        '<textarea class="form-textarea" id="fPersona" placeholder="对方的人设设定">' + esc(c.persona) + '</textarea>' +
      '</div>' +
      '<div class="form-group">' +
        '<div class="form-sec">与其他角色的关系</div>' +
        '<div id="fRelList"></div>' +
        '<button class="add-relation-btn" id="fAddRel">添加关系</button>' +
      '</div>' +
      '<button class="btn-primary" id="fSubmit">' + (mode === 'edit' ? '保存' : '添加') + '</button>' +
      (mode === 'edit' ? '<button class="btn-primary btn-danger" id="fDelete">删除该角色</button>' : '');

    var box = $(mode === 'edit' ? '#editForm' : '#addForm');
    box.innerHTML = html;

    // 性别 chips
    each($$('#fGender .chip', box), function (chip) {
      chip.onclick = function () {
        each($$('#fGender .chip', box), function (x) { x.classList.remove('on'); });
        chip.classList.add('on');
        draft.gender = chip.getAttribute('data-v');
      };
    });
    // 头像
    $('#fAvatar', box).onclick = function () {
      avatarPicker(draft.avatar, function (src) { draft.avatar = src; $('#fAvatar', box).src = src; });
    };
    // AI 一键完善（外貌 / 人设）
    each($$('.ai-polish', box), function (btn) {
      btn.onclick = function () { polishField(btn, box, mode === 'edit' ? draft.id : null); };
    });
    // 关系列表
    function renderRelList() {
      var wrap = $('#fRelList', box);
      wrap.innerHTML = '';
      each(draft.relations || [], function (r, idx) {
        var line = document.createElement('div');
        line.className = 'relation-line';
        line.innerHTML = '<select>' + relOptions.map(function (o) {
          return '<option value="' + o.id + '"' + (o.id === r.targetId ? ' selected' : '') + '>' + esc(o.name) + '</option>';
        }).join('') + '</select>' +
          '<input value="' + esc(r.label || '') + '" placeholder="关系，如 亲亲好闺蜜">' +
          '<span class="relation-del">删除</span>';
        $('select', line).onchange = function () { draft.relations[idx].targetId = this.value; };
        $('input', line).oninput = function () { draft.relations[idx].label = this.value; };
        $('.relation-del', line).onclick = function () { draft.relations.splice(idx, 1); renderRelList(); };
        wrap.appendChild(line);
      });
      if (!(draft.relations || []).length) {
        wrap.innerHTML = '<div class="form-sec-note">不和任何角色有关系</div>';
      }
    }
    renderRelList();
    $('#fAddRel', box).onclick = function () {
      if (!relOptions.length) { toast('没有其他角色可关联'); return; }
      draft.relations = draft.relations || [];
      draft.relations.push({ targetId: relOptions[0].id, label: '朋友' });
      renderRelList();
    };

    $('#fSubmit', box).onclick = function () {
      draft.name = $('#fName', box).value.trim() || '未命名';
      draft.wxid = $('#fWxid', box).value.trim();
      draft.relation = $('#fRelation', box).value.trim() || '朋友';
      draft.appearance = $('#fAppearance', box).value.trim();
      draft.persona = $('#fPersona', box).value.trim();
      if (mode === 'edit') {
        for (var i = 0; i < S.characters.length; i++) if (S.characters[i].id === draft.id) S.characters[i] = draft;
        window.Store.save();
        toast('已保存');
        back();
      } else {
        S.characters.push(draft);
        S.chats[draft.id] = [];
        window.Store.save();
        toast('已添加');
        go('chats', null, true);
      }
    };
    if (mode === 'edit') {
      $('#fDelete', box).onclick = function () { confirmDeleteFriend(draft); };
    }
  }
  pageRenderers.add = function () { charForm('add'); };
  pageRenderers.edit = function () { charForm('edit', cur.param); };


  /* ---------- 删除好友（带确认） ---------- */
  function confirmDeleteFriend(c) {
    if (!c) return;
    var n = 0;
    var arr = window.Store.chatOf(c.id);
    for (var i = 0; i < arr.length; i++) if (arr[i].role !== 'date') n++;
    showSheet('删除好友「' + c.name + '」？', [
      { label: '删除（同时清除 ' + n + ' 条聊天记录）', onClick: function () { doDeleteFriend(c); } },
      { label: '只清除聊天，保留角色', onClick: function () {
          S.chats[c.id] = [];
          c.unread = 0;
          window.Store.save();
          toast('聊天记录已清除');
          render();
        } }
    ]);
  }

  function doDeleteFriend(c) {
    S.characters = S.characters.filter(function (x) { return x.id !== c.id; });
    delete S.chats[c.id];
    // 清理其他角色对他的关联关系
    each(S.characters, function (x) {
      x.relations = (x.relations || []).filter(function (r) { return r.targetId !== c.id; });
    });
    // 清理他的朋友圈
    S.moments = S.moments.filter(function (m) { return m.charId !== c.id; });
    window.Store.save();
    toast('已删除「' + c.name + '」');
    go('chats', null, true);
  }

  /* ---- 详细资料 ---- */
  pageRenderers.card = function () {
    var c = window.Store.char(cur.param);
    var box = $('#cardBody');
    if (!c) { box.innerHTML = '<p class="empty">角色不存在</p>'; return; }
    $('#navTitle').textContent = '详细资料';
    $('#navAction').onclick = function () {
      showSheet('', [
        { label: '编辑资料', onClick: function () { go('edit', c.id); } },
        { label: '删除好友', onClick: function () { confirmDeleteFriend(c); } }
      ]);
    };
    box.innerHTML =
      '<div class="card-head">' +
        '<img class="card-av" src="' + esc(c.avatar) + '">' +
        '<div class="card-info"><h2>' + esc(c.name) + '</h2>' +
          '<p>微聊号：' + esc(c.wxid) + '</p>' +
          (c.region ? '<p>地区：' + esc(c.region) + '</p>' : '') +
          (c.signature ? '<p>' + esc(c.signature) + '</p>' : '') +
        '</div></div>' +
      '<div class="form-group">' +
        '<div class="card-row" id="cardEdit"><span class="form-lb">朋友资料</span><span class="me-arrow" style="margin-left:auto"></span></div>' +
        '<div class="card-row" id="cardMoments"><span class="form-lb">朋友圈</span><span class="me-arrow" style="margin-left:auto"></span></div>' +
      '</div>' +
      '<button class="btn-primary" id="cardMsg">发消息</button>';
    $('#cardEdit', box).onclick = function () { go('edit', c.id); };
    $('#cardMoments', box).onclick = function () { go('usermoments', c.id); };
    $('#cardMsg', box).onclick = function () { go('chat', c.id); };
  };

  /* ---- 设置 ---- */
  pageRenderers.settings = function () {
    var s = S.settings;
    var box = $('#settingsList');
    var rows = [
      { t: 'AI 模型', s: s.model ? (s.model + ' · ' + (s.baseUrl || '').replace(/^https?:\/\//, '').split('/')[0]) : '点击获取模型列表', go: 'api' },
      { t: '图片生成模型', s: s.imageModel || 'anime · 1:1', go: 'imagemodel' },
      { t: '系统级提示词', s: '高级功能', go: 'prompts' },
      { t: '角色关联', s: '外貌、人设', go: 'relations' },
      { t: '记忆管理', s: '每个角色独立，可单独清空', go: 'memory' },
      { t: '存档管理', s: '尚未手动保存', go: 'saves' },
      { t: '免打扰', s: s.dnd ? '已开启 · 角色不会主动发消息' : '已关闭 · 角色会随机主动找你', go: 'dnd' }
    ];
    var html = '<div class="set-group">';
    each(rows, function (r) {
      html += '<div class="set-row" data-go="' + r.go + '"><div class="t">' + esc(r.t) + '</div><div class="s">' + esc(r.s) + '</div></div>';
    });
    html += '</div>';
    var wfS = (window.Store.state.wf) || {};
    var wfVip = !!wfS.vip;
    var wbLen = (wfS.worldbook || []).length;
    html += '<div class="set-group">';
    html += '<div class="set-row" data-go="wfvip"><div class="t">里推 · VIP 模式</div><div class="s">' + (wfVip ? '已开启' : '未开启') + '</div></div>';
    html += '<div class="set-row" data-go="wfadult"><div class="t">里推 · VIP 写作要求</div><div class="s">' + ((wfS.adultPrompt || '').trim() ? '已填写' : '未填写（含蓄留白）') + '</div></div>';
    html += '<div class="set-row" data-go="wfbook"><div class="t">里推 · 世界书导入</div><div class="s">' + wbLen + ' 条</div></div>';
    html += '</div>';
    html += '<div class="ver-foot">微聊 v' + APP_VERSION + ' · 本地版</div>';
    box.innerHTML = html;
    each($$('.set-row', box), function (r) {
      r.onclick = function () {
        var g = r.getAttribute('data-go');
        if (g === 'imagemodel') { toast('图片模型：' + (S.settings.imageModel || 'anime · 1:1')); return; }
        if (g === 'dnd') {
          S.settings.dnd = !S.settings.dnd;
          window.Store.save();
          toast(S.settings.dnd ? '已开启免打扰' : '已关闭免打扰');
          render();
          return;
        }
        if (g === 'wfvip') {
          window.WF.toggleVip();
          toast(window.WF.isVip() ? '里推：已切到 VIP 模式' : '里推：已回到普通模式');
          render();
          return;
        }
        go(g);
      };
    });
  };

  /* ---- 查看原图 / 画面细节 ---- */
  pageRenderers.media = function () {
    if (cur.param) { mediaCid = cur.param; chatCid = cur.param; }
    renderMedia();
    var send = $('#mediaSend');
    if (send) send.onclick = mediaSend;
    var inp = $('#mediaInput');
    if (inp) inp.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); mediaSend(); } };
  };

  /* ================= 记忆管理（每个角色独立） ================= */
  pageRenderers.memory = function () {
   try {
    var box = $('#memoryList');
    var chars = (S.characters || []).filter(function (c) { return c.id !== 'me'; });
    var html = '<div class="mem-tip">每个角色的记忆相互独立：聊天记录、线下见面纪要只属于该角色，其它角色读不到。</div>';
    if (!chars.length) html += '<div class="mem-empty">还没有角色</div>';
    each(chars, function (c) {
      var arr = window.Store.chatOf(c.id) || [];
      var online = arr.filter(function (m) { return m.role === 'me' || m.role === 'ai'; }).length;
      var mh = c.meetHistory || [];
      var meets = mh.length;
      var last = mh.length ? mh[mh.length - 1] : null;
      html += '<div class="mem-row" data-cid="' + esc(c.id) + '">' +
        '<img class="mem-av" src="' + esc(c.avatar || 'img/av_me.jpg') + '">' +
        '<div class="mem-main"><b>' + esc(c.name) + '</b>' +
        '<span>线上 ' + online + ' 条 · 见面 ' + meets + ' 次 · 画面问答 ' + (function () {
          var qn = 0; each(arr, function (m) { if (m.qa && m.qa.length) qn += m.qa.length; }); return qn;
        })() + ' 条' +
        (last ? ' · 最近 ' + fmtDate(new Date(last.at)) : '') + '</span></div>' +
        '<span class="mem-arrow">›</span></div>';
    });
    box.innerHTML = html;
    each($$('.mem-row', box), function (r) {
      r.onclick = function () { go('memchar', r.getAttribute('data-cid')); };
    });
   } catch (e) { box.innerHTML = '<div style="padding:24px;color:#c0392b;font-size:26px">记忆页出错：' + (e && e.message ? e.message : e) + '</div>'; }
  };

  pageRenderers.memchar = function () {
    var box = $('#memCharBody');
    var cid = cur.param;
    var c = window.Store.char(cid);
    if (!c) { back(); return; }
    $('#navTitle').textContent = c.name + ' · 记忆';
    var arr = window.Store.chatOf(cid) || [];
    var online = arr.filter(function (m) { return (m.role === 'me' || m.role === 'ai') && !m._off; }).length;
    var offlineMsgs = arr.filter(function (m) { return m._off; }).length;
    var hist = (c.meetHistory || []).slice().reverse();

    var meetsHtml = '';
    if (!hist.length) meetsHtml = '<div class="mem-empty">还没有线下见面记录</div>';
    each(hist, function (h2, i) {
      meetsHtml += '<div class="mem-meet">' +
        '<div class="mem-meet-hd"><b>' + esc(h2.scene || '见面') + '</b>' +
          '<span>' + fmtDate(new Date(h2.at)) + '</span>' +
          '<button class="mem-del" data-at="' + h2.at + '">删除</button></div>' +
        '<div class="mem-meet-tx">' + esc((h2.summary || h2.closing || '').slice(0, 200) || '（无纪要）') + '</div>' +
      '</div>';
    });

    box.innerHTML =
      '<div class="mem-tip">这些记忆只有「' + esc(c.name) + '」能用，其它角色读不到。</div>' +
      '<div class="mem-sec"><span>线上聊天</span><b>' + online + ' 条</b>' +
        '<button class="mem-clear" id="memClearChat">清空</button></div>' +
      '<div class="mem-sec"><span>线下见面</span><b>' + hist.length + ' 次（' + offlineMsgs + ' 段剧情）</b></div>' +
      meetsHtml +
      '<div class="mem-sec"><span>画面问答</span><b id="memQaCnt"></b>' +
        '<button class="mem-clear" id="memClearQa">清空</button></div>' +
      '<button class="btn-ghost" id="memClearAll" style="margin-top:20px">清空该角色全部记忆</button>';

    (function () {
      var qaCnt = 0, pages = 0;
      each(arr, function (m) { if (m.qa && m.qa.length) { qaCnt += m.qa.length; pages++; } });
      var el = $('#memQaCnt', box);
      if (el) el.textContent = qaCnt + ' 条（' + pages + ' 张画面）';
      var cb2 = $('#memClearQa', box);
      if (cb2) cb2.onclick = function () {
        window.__UI.sheet('清空「' + c.name + '」的画面问答？', [{ label: '确认清空', onClick: function () {
          each(window.Store.chatOf(cid) || [], function (m) { if (m.qa) m.qa = []; });
          window.Store.save(); render(); toast('已清空画面问答');
        } }]);
      };
    })();

    $('#memClearChat', box).onclick = function () {
      window.__UI.sheet('清空「' + c.name + '」的线上聊天？', [{
        label: '确认清空', onClick: function () {
          window.Store.state.chats[cid] = (window.Store.state.chats[cid] || []).filter(function (m) { return m._off; });
          window.Store.save(); render(); toast('已清空线上聊天');
        }
      }]);
    };
    each($$('.mem-del', box), function (b) {
      b.onclick = function () {
        var at = parseInt(b.getAttribute('data-at'), 10);
        window.__UI.sheet('删除这次见面记忆？', [{
          label: '删除', onClick: function () {
            c.meetHistory = (c.meetHistory || []).filter(function (x) { return x.at !== at; });
            if (c.lastMeet && c.meetHistory.length) c.lastMeet = null;
            window.Store.save(); render(); toast('已删除该次见面记忆');
          }
        }]);
      };
    });
    $('#memClearAll', box).onclick = function () {
      window.__UI.sheet('清空「' + c.name + '」的全部记忆？', [{
        label: '确认清空', onClick: function () {
          window.Store.state.chats[cid] = [];
          c.meetHistory = [];
          c.lastMeet = null;
          c.meetSegs = [];
          c.chatMode = 'online';
          c.scene = '';
          window.Store.save(); render(); toast('已清空全部记忆');
        }
      }]);
    };
  };

  /* ---- 线下见面独立页 ---- */
  pageRenderers.meet = function () {
    var cid = cur.param || chatCid;
    if (cur.param) chatCid = cur.param;
    var c = window.Store.char(cid);
    if (!c) { back(); return; }
    meetCid = c.id; chatCid = c.id;
    renderMeet();
    var send = $('#meetSend');
    if (send) send.onclick = meetSend;
    var inp = $('#meetInput');
    if (inp) inp.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); meetSend(); } };
  };

  /* ---- AI 模型设置 ---- */
  pageRenderers.api = function () {
    var s = S.settings;
    var box = $('#apiForm');
    s.profiles = s.profiles || [];
    var presets = (window.SEED && window.SEED.modelPresets) || [];

    var listHtml = '';
    if (!s.profiles.length) {
      listHtml = '<div class="prof-empty">还没有配置。用下面的「＋ 添加模型」加一个吧。</div>';
    } else {
      each(s.profiles, function (p) {
        var active = p.id === s.activeProfile;
        listHtml += '<div class="prof-row' + (active ? ' on' : '') + '" data-id="' + esc(p.id) + '">' +
          '<div class="prof-main">' +
            '<b>' + esc(p.label || p.model || '未命名') + '</b>' +
            '<span>' + esc((p.model || '') + ' · ' + String(p.baseUrl || '').replace(/^https?:\/\//, '').split('/')[0]) + '</span>' +
          '</div>' +
          (active ? '<span class="prof-tag">使用中</span>' : '<span class="prof-tag off">切换</span>') +
          '<button class="prof-del" data-del="' + esc(p.id) + '">删除</button>' +
        '</div>';
      });
    }

    box.innerHTML =
      '<div class="form-group"><div class="form-sec">模型配置（可多套切换）</div>' +
        '<div class="prof-list">' + listHtml + '</div>' +
        '<button class="btn-primary" id="aAdd">＋ 添加模型</button>' +
      '</div>' +
      '<div class="form-group">' +
        '<div class="form-row"><span class="form-lb">名称</span><input class="form-val" id="aLabel" value="' + esc(s.profileLabel || '') + '" placeholder="例如 DeepSeek 主力"></div>' +
        '<div class="form-row"><span class="form-lb">接口地址</span><input class="form-val" id="aBase" value="' + esc(s.baseUrl) + '" placeholder="https://api.deepseek.com/v1"></div>' +
        '<div class="form-row"><span class="form-lb">API Key</span><input class="form-val" id="aKey" type="text" value="' + esc(s.apiKey) + '" placeholder="sk-..."></div>' +
        '<div class="form-row"><span class="form-lb">模型</span><input class="form-val" id="aModel" value="' + esc(s.model) + '" placeholder="deepseek-chat"></div>' +
        '<div class="form-row"><span class="form-lb">温度</span><input class="form-val" id="aTemp" type="number" step="0.1" value="' + esc(s.temperature) + '"></div>' +
        '<div class="form-row"><span class="form-lb">最大 Tokens</span><input class="form-val" id="aMax" type="number" value="' + esc(s.maxTokens) + '"></div>' +
        '<div class="form-row"><span class="form-lb">流式输出</span><div class="switch' + (s.stream ? ' on' : '') + '" id="aStream"><b></b></div></div>' +
      '</div>' +
      '<div class="form-group">' +
        '<div class="form-sec">系统提示词</div>' +
        '<textarea class="form-textarea" id="aSys" placeholder="全局人设约束">' + esc(s.systemPrompt) + '</textarea>' +
      '</div>' +
      '<button class="btn-primary" id="aSave">保存到当前配置</button>' +
      '<button class="btn-primary" id="aSaveNew">另存为新配置</button>' +
      '<button class="btn-ghost" id="aTest">测试连接</button>' +
      '<button class="btn-ghost" id="aModels">获取模型列表</button>';

    var stream = s.stream;
    $('#aStream', box).onclick = function () { stream = !stream; this.classList.toggle('on', stream); };
    function collect() {
      return {
        profileLabel: $('#aLabel', box).value.trim(),
        baseUrl: $('#aBase', box).value.trim(),
        apiKey: $('#aKey', box).value.trim(),
        model: $('#aModel', box).value.trim(),
        temperature: parseFloat($('#aTemp', box).value) || 0.9,
        maxTokens: parseInt($('#aMax', box).value, 10) || 1024,
        stream: stream,
        systemPrompt: $('#aSys', box).value
      };
    }
    function applyToSettings(v) {
      for (var k in v) S.settings[k] = v[k];
      // 同步回当前 profile
      var cur2 = null;
      each(S.settings.profiles || [], function (p) { if (p.id === S.settings.activeProfile) cur2 = p; });
      if (cur2) {
        cur2.label = v.profileLabel || v.model;
        cur2.baseUrl = v.baseUrl; cur2.apiKey = v.apiKey; cur2.model = v.model;
        cur2.temperature = v.temperature; cur2.maxTokens = v.maxTokens; cur2.stream = v.stream;
      }
      window.Store.save();
    }

    // 切换配置
    each($$('.prof-row', box), function (row) {
      row.onclick = function (e) {
        if (e.target && e.target.getAttribute && e.target.getAttribute('data-del')) return;
        var pid = row.getAttribute('data-id');
        var p = null;
        each(S.settings.profiles, function (x) { if (x.id === pid) p = x; });
        if (!p) return;
        S.settings.activeProfile = pid;
        S.settings.profileLabel = p.label || '';
        S.settings.baseUrl = p.baseUrl || '';
        S.settings.apiKey = p.apiKey || '';
        S.settings.model = p.model || '';
        S.settings.temperature = typeof p.temperature === 'number' ? p.temperature : 0.9;
        S.settings.maxTokens = p.maxTokens || 1024;
        S.settings.stream = p.stream !== false;
        window.Store.save();
        toast('已切换到 ' + (p.label || p.model));
        render();
      };
    });
    // 删除配置
    each($$('.prof-del', box), function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        var pid = b.getAttribute('data-del');
        window.__UI.sheet('删除这套配置？', [{
          label: '删除', onClick: function () {
            S.settings.profiles = (S.settings.profiles || []).filter(function (x) { return x.id !== pid; });
            if (S.settings.activeProfile === pid) {
              var first = (S.settings.profiles || [])[0];
              S.settings.activeProfile = first ? first.id : '';
              if (first) {
                S.settings.baseUrl = first.baseUrl || '';
                S.settings.apiKey = first.apiKey || '';
                S.settings.model = first.model || '';
              }
            }
            window.Store.save();
            render();
            toast('已删除');
          }
        }]);
      };
    });

    // 添加模型：先选厂家模板
    $('#aAdd', box).onclick = function () {
      var items = presets.map(function (p) {
        return {
          label: p.label + ' · ' + p.baseUrl.replace(/^https?:\/\//, ''),
          onClick: function () { addProfile(p); }
        };
      });
      items.push({ label: '自定义（空白）', onClick: function () { addProfile({ label: '', baseUrl: '', model: '' }); } });
      window.__UI.sheet('选择厂家', items);
    };

    function addProfile(tpl) {
      var id = 'p' + Date.now();
      S.settings.profiles = S.settings.profiles || [];
      S.settings.profiles.push({
        id: id, label: tpl.label || '新配置',
        baseUrl: tpl.baseUrl || '', apiKey: '', model: tpl.model || '',
        temperature: 0.9, maxTokens: 2048, stream: true
      });
      // 立刻切到新配置并进入编辑
      S.settings.activeProfile = id;
      S.settings.profileLabel = tpl.label || '新配置';
      S.settings.baseUrl = tpl.baseUrl || '';
      S.settings.apiKey = '';
      S.settings.model = tpl.model || '';
      S.settings.maxTokens = 2048;
      window.Store.save();
      render();
      toast('已添加 ' + (tpl.label || '新配置') + '，填上 API Key 后保存');
    }

    $('#aSave', box).onclick = function () { applyToSettings(collect()); toast('已保存到当前配置'); render(); };
    $('#aSaveNew', box).onclick = function () {
      var v = collect();
      var id = 'p' + Date.now();
      S.settings.profiles = S.settings.profiles || [];
      S.settings.profiles.push({
        id: id, label: v.profileLabel || v.model || '新配置',
        baseUrl: v.baseUrl, apiKey: v.apiKey, model: v.model,
        temperature: v.temperature, maxTokens: v.maxTokens, stream: v.stream
      });
      S.settings.activeProfile = id;
      for (var k in v) S.settings[k] = v[k];
      window.Store.save();
      render();
      toast('已另存为新配置');
    };
    $('#aTest', box).onclick = function () {
      applyToSettings(collect());
      toast('测试中…');
      window.AI.once([{ role: 'user', content: '连接测试，请只回复 ok' }], function (txt) {
        toast('连接成功：' + (txt || '').slice(0, 40));
      }, function (err) { toast('失败：' + err); });
    };
    $('#aModels', box).onclick = function () {
      var v = collect();
      applyToSettings(v);
      var base = v.baseUrl.replace(/\/+$/, '');
      if (!/\/models$/.test(base)) base += '/models';
      toast('获取中…');
      fetch(base, { headers: v.apiKey ? { Authorization: 'Bearer ' + v.apiKey } : {} })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          var ids = (j.data || []).map(function (x) { return x.id; });
          if (!ids.length) { toast('未返回模型'); return; }
          window.__UI.sheet('选择模型', ids.slice(0, 40).map(function (id) {
            return { label: id, onClick: function () { $('#aModel', box).value = id; toast('已选择 ' + id); } };
          }));
        })
        .catch(function (e) { toast('失败：' + e.message); });
    };
  };

  /* ================= 全局搜索 ================= */
  function srHl(text, q) {
    var t = String(text == null ? '' : text);
    if (!q) return esc(t);
    var i = t.toLowerCase().indexOf(String(q).toLowerCase());
    if (i < 0) return esc(t);
    return esc(t.slice(0, i)) + '<em class="hl">' + esc(t.slice(i, i + String(q).length)) + '</em>' + esc(t.slice(i + String(q).length));
  }

  function srHit(s, ql) { return String(s == null ? '' : s).toLowerCase().indexOf(ql) >= 0; }

  function doSearch(q) {
    var res = { contacts: [], chats: [], moments: [], notes: [] };
    var ql = String(q || '').trim().toLowerCase();
    if (!ql) return res;
    each(S.characters || [], function (c) {
      if (srHit(c.name, ql) || srHit(c.wxid, ql) || srHit(c.relation, ql) || srHit(c.region, ql)
        || srHit(c.signature, ql) || srHit(c.appearance, ql) || srHit(c.persona, ql)) {
        res.contacts.push({ cid: c.id, name: c.name, avatar: c.avatar,
          sub: [c.relation || '', c.wxid ? '微信号 ' + c.wxid : ''].filter(Boolean).join(' · ') });
      }
    });
    each(S.characters || [], function (c) {
      var arr = window.Store.chatOf(c.id) || [];
      var n = 0;
      for (var i = 0; i < arr.length && n < 6; i++) {
        var m = arr[i];
        if (!m || !m.text) continue;
        if (m.role === 'date' || m.role === 'meet' || m.role === 'meetend') continue;
        if (srHit(m.text, ql)) {
          res.chats.push({ cid: c.id, name: c.name, avatar: c.avatar, text: m.text, out: m.role === 'me' });
          n++;
        }
      }
    });
    each(S.moments || [], function (p) {
      var txt = p.text || p.content || '';
      var who = p.authorName || (p.charId && window.Store.char(p.charId) ? window.Store.char(p.charId).name : '');
      if (srHit(txt, ql) || srHit(who, ql)) {
        res.moments.push({ id: p.id, text: txt, who: who });
      }
    });
    var wf = S.wf;
    if (wf && (wf.notes || wf.notesVip)) {
      var authorOf = function (aid) { return (wf.authors && wf.authors[aid]) ? wf.authors[aid].name : ''; };
      var pools = [wf.notes || [], wf.notesVip || []];
      for (var pi = 0; pi < pools.length; pi++) {
        for (var ni = 0; ni < pools[pi].length; ni++) {
          var nt = pools[pi][ni];
          var an = authorOf(nt.authorId);
          var tags = (nt.tags || []).join(' ');
          if (srHit(nt.title, ql) || srHit(nt.text, ql) || srHit(tags, ql) || srHit(an, ql)) {
            res.notes.push({ id: nt.id, title: nt.title || '无题', text: nt.text || '', author: an, vip: pi === 1 });
          }
        }
      }
    }
    return res;
  }

  pageRenderers.search = function () {
    var box = $('#searchResults');
    var input = $('#searchInput');
    if (!box || !input) return;

    function row(html, attr) {
      return '<div class="sr-row" ' + attr + '>' + html + '</div>';
    }

    function run() {
      var q = String(input.value || '').trim();
      if (!q) {
        box.innerHTML = '<div class="search-tip">可搜索：联系人 · 聊天记录 · 朋友圈 · 里推笔记</div>';
        return;
      }
      var r = doSearch(q);
      var total = r.contacts.length + r.chats.length + r.moments.length + r.notes.length;
      if (!total) { box.innerHTML = '<div class="search-tip">没有找到「' + esc(q) + '」相关内容</div>'; return; }
      var h = '';
      if (r.contacts.length) {
        h += '<div class="sr-hd">联系人（' + r.contacts.length + '）</div>';
        each(r.contacts, function (c) {
          h += row('<img class="sr-av" src="' + esc(c.avatar) + '"><div class="sr-main">' +
            '<div class="sr-t">' + srHl(c.name, q) + '</div>' +
            '<div class="sr-s">' + srHl(c.sub, q) + '</div></div>', 'data-cid="' + c.cid + '"');
        });
      }
      if (r.chats.length) {
        h += '<div class="sr-hd">聊天记录（' + r.chats.length + '）</div>';
        each(r.chats, function (m) {
          h += row('<img class="sr-av" src="' + esc(m.avatar) + '"><div class="sr-main">' +
            '<div class="sr-t">' + (m.out ? '<span class="sr-tag">我</span>' : '') + srHl(m.name, q) + '</div>' +
            '<div class="sr-s">' + srHl(String(m.text).slice(0, 80), q) + '</div></div>', 'data-cid="' + m.cid + '"');
        });
      }
      if (r.moments.length) {
        h += '<div class="sr-hd">朋友圈（' + r.moments.length + '）</div>';
        each(r.moments, function (p) {
          h += row('<div class="sr-main"><div class="sr-t">' + srHl(p.who || '朋友圈', q) + '</div>' +
            '<div class="sr-s">' + srHl(String(p.text).slice(0, 80), q) + '</div></div>',
            'data-go="moments"');
        });
      }
      if (r.notes.length) {
        h += '<div class="sr-hd">里推笔记（' + r.notes.length + '）</div>';
        each(r.notes, function (n) {
          h += row('<div class="sr-main"><div class="sr-t">' + (n.vip ? '<span class="sr-tag vip">VIP</span>' : '') + srHl(n.title, q) + '</div>' +
            '<div class="sr-s">' + srHl((n.author ? n.author + ' · ' : '') + String(n.text).slice(0, 60), q) + '</div></div>',
            'data-nid="' + n.id + '"');
        });
      }
      box.innerHTML = h;
      each($$('.sr-row', box), function (el) {
        el.onclick = function () {
          var cid = el.getAttribute('data-cid');
          var nid = el.getAttribute('data-nid');
          var pg = el.getAttribute('data-go');
          if (cid) { go('chat', cid); return; }
          if (nid) { go('wfnote', nid); return; }
          if (pg) { go(pg); return; }
        };
      });
    }

    input.oninput = run;
    input.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); run(); } };
    $('#searchGo', $('#p-search')).onclick = run;
    if (typeof cur !== 'undefined' && cur && cur.param) input.value = cur.param;
    run();
    setTimeout(function () { try { input.focus(); } catch (e) {} }, 80);
  };

  /* ---- 角色关联 ---- */
  pageRenderers.relations = function () {
    var t = S.toggles;
    var items = [
      { k: 'appearance', t: '读取关联角色的外貌', s: '与 A 有关联的角色可读取 A 的外貌设定。' },
      { k: 'persona', t: '读取关联角色的人设', s: '与 A 有关联的角色可读取 A 的人设设定。' },
      { k: 'recent10', t: '读取玩家与关联角色的近 10 条私聊', s: '与 A 有关联的角色可读取玩家与 A 的最近私聊。' },
      { k: 'moments5', t: '读取关联角色近 5 条朋友圈文字', s: '与 A 有关联的角色可读取 A 最近发布的朋友圈文本。' }
    ];
    var html = '<div class="rel-tip">这些开关会影响互相关联的角色在朋友圈回复和私聊说话时能读取到的隐藏内容。外貌和人设默认开启，私聊和朋友圈默认关闭。</div>' +
      '<div class="rel-rows">';
    each(items, function (it) {
      html += '<div class="rel-row"><div class="txt"><div class="t">' + esc(it.t) + '</div><div class="s">' + esc(it.s) + '</div></div>' +
        '<div class="switch' + (t[it.k] ? ' on' : '') + '" data-k="' + it.k + '"><b></b></div></div>';
    });
    html += '</div>';
    var box = $('#relationsBody');
    box.innerHTML = html;
    each($$('.switch', box), function (sw) {
      sw.onclick = function () {
        var k = sw.getAttribute('data-k');
        S.toggles[k] = !S.toggles[k];
        sw.classList.toggle('on', S.toggles[k]);
        window.Store.save();
      };
    });
  };

  /* ---- 系统级提示词 ---- */
  pageRenderers.prompts = function () {
    if (window.PROMPTS2) window.PROMPTS2.ensure();
    var box = $('#promptsBody');
    var html =
      '<div class="warn-card"><div class="t">这是高级功能，随意更改会导致功能失效或回复混乱</div></div>' +
      '<button class="btn-reset" id="pReset">重置为预设提示词</button>' +
      '<button class="btn-ghost" id="pVars">变量含义</button>';
    each(S.prompts, function (p) {
      html += '<div class="prompt-card"><div class="t">' + esc(p.title) + '</div>' +
        '<textarea data-key="' + p.key + '">' + esc(p.body) + '</textarea></div>';
    });
    box.innerHTML = html;
    each($$('#promptsBody textarea'), function (ta) {
      ta.onchange = function () {
        var k = ta.getAttribute('data-key');
        each(S.prompts, function (p) { if (p.key === k) p.body = ta.value; });
        window.Store.save();
        toast('已保存');
      };
    });
    $('#pReset', box).onclick = function () {
      showSheet('重置为预设提示词？', [{
        label: '确认重置', onClick: function () {
          S.prompts = JSON.parse(JSON.stringify(window.SEED.prompts));
          if (window.PROMPTS2) window.PROMPTS2.ensure();
          window.Store.save(); render(); toast('已重置');
        }
      }]);
    };
    $('#pVars', box).onclick = function () {
      showSheet('变量含义', [
        { label: '${actor.name} 角色名', onClick: function () {} },
        { label: '${post.text} 朋友圈正文', onClick: function () {} },
        { label: '${recent} 最近聊天', onClick: function () {} },
        { label: '${contactHiddenPrompt(id)} 角色隐藏设定', onClick: function () {} },
        { label: '${userHiddenPrompt()} 玩家隐藏设定', onClick: function () {} }
      ]);
    };
  };

  /* ---- 存档管理 ---- */
  pageRenderers.saves = function () {
    var box = $('#savesBody');
    box.innerHTML =
      '<div class="set-group" style="margin-top:26px">' +
        '<div class="set-row" id="sSave"><div class="t">立即保存到本机</div><div class="s">角色 / 聊天 / 朋友圈 / 设置</div></div>' +
        '<div class="set-row" id="sExport"><div class="t">导出存档文本</div><div class="s">复制 JSON，可备份到别处</div></div>' +
        '<div class="set-row" id="sImport"><div class="t">导入存档文本</div><div class="s">粘贴 JSON 覆盖当前数据</div></div>' +
        '<div class="set-row" id="sReset"><div class="t" style="color:#e05a55">恢复初始数据</div><div class="s">清空全部角色与聊天</div></div>' +
      '</div>';
    $('#sSave', box).onclick = function () { window.Store.save(); toast('已保存'); };
    $('#sExport', box).onclick = function () {
      var txt = JSON.stringify(S);
      if (navigator.clipboard) navigator.clipboard.writeText(txt).then(function () { toast('已复制到剪贴板'); }, function () { toast('复制失败'); });
      else toast('当前环境不支持剪贴板');
    };
    $('#sImport', box).onclick = function () {
      showSheet('导入方式', [
        { label: '从剪贴板读取', onClick: function () {
          if (!navigator.clipboard) { toast('不支持剪贴板'); return; }
          navigator.clipboard.readText().then(function (t) {
            try {
              var o = JSON.parse(t);
              S = window.Store.state = window.Store.migrate(o);
              window.Store.save(); render(); toast('已导入');
            } catch (e) { toast('JSON 解析失败'); }
          });
        } }
      ]);
    };
    $('#sReset', box).onclick = function () {
      showSheet('恢复初始数据？', [{ label: '确认', onClick: function () { window.Store.reset(); S = window.Store.state; render(); toast('已重置'); } }]);
    };
  };

  /* ---- 朋友圈 ---- */
  function postHtml(m) {
    var c = window.Store.char(m.charId) || { name: '?', avatar: 'img/av_guyongqing.jpg' };
    var liked = (m.likes || []).indexOf('me') >= 0;
    var likes = (m.likes || []).map(function (id) { return id === 'me' ? S.me.name : window.Store.charName(id); });
    var html = '<div class="mo-post" data-mid="' + m.id + '">' +
      '<img class="av" data-who="' + (m.charId === 'me' ? 'me' : esc(m.charId)) + '" src="' + esc(c.avatar) + '">' +
      '<div class="mo-main">' +
        '<div class="mo-name">' + esc(c.name) + '</div>' +
        '<div class="mo-text">' + bubbleHtml({ text: m.text }).html + '</div>' +
        (m.image === 'ph' ? '<div class="mo-ph"></div>' : (m.image ? '<img class="mo-img" src="' + esc(m.image) + '">' : '')) +
        '<div class="mo-foot"><span class="mo-time">' + esc(m.time) + '</span>' +
          '<div class="mo-acts"><span class="act-like' + (liked ? ' on' : '') + '">' + (liked ? '取消' : '赞') + '</span><span class="act-cmt">评论</span></div>' +
        '</div>';
    if (likes.length) html += '<div class="mo-likes">♥ ' + likes.map(esc).join('、') + '</div>';
    if ((m.comments || []).length) {
      html += '<div class="mo-cmts">' + m.comments.map(function (cm) {
        var nm = cm.charId === 'me' ? S.me.name : window.Store.charName(cm.charId);
        var rep = cm.replyTo ? '<b>' + esc(nm) + '</b> 回复 <b>' + esc(cm.replyTo === 'me' ? S.me.name : window.Store.charName(cm.replyTo)) + '</b>' : '<b>' + esc(nm) + '</b>';
        return rep + '：' + esc(stripActions(cm.text));
      }).join('<br>') + '</div>';
    }
    html += '</div></div>';
    return html;
  }


  /* ---------- 朋友圈下拉刷新 ---------- */
  var pulling = false, pullStart = 0, pullDy = 0, pullBusy = false;

  function bindPullRefresh(scroller, onRefresh) {
    if (!scroller) return;
    var tip = $('#pullTip');
    function paint(dy, text) {
      if (!tip) return;
      tip.classList.add('on');
      tip.style.transform = 'translateY(' + Math.min(dy * 0.5, 90) + 'px)';
      tip.textContent = text || (dy > 90 ? '松开刷新' : '下拉刷新');
    }
    function reset() {
      if (tip) { tip.classList.remove('on'); tip.style.transform = 'translateY(0)'; }
      pullDy = 0;
    }
    scroller.addEventListener('touchstart', function (e) {
      if (pullBusy || scroller.scrollTop > 2) return;
      pulling = true; pullStart = e.touches[0].clientY; pullDy = 0;
    }, { passive: true });
    scroller.addEventListener('touchmove', function (e) {
      if (!pulling || pullBusy) return;
      pullDy = e.touches[0].clientY - pullStart;
      if (pullDy > 0) paint(pullDy);
    }, { passive: true });
    scroller.addEventListener('touchend', function () {
      if (!pulling) return;
      pulling = false;
      if (pullDy > 90 && !pullBusy) {
        pullBusy = true;
        if (tip) { tip.textContent = '刷新中…'; tip.classList.add('on'); }
        onRefresh(function () {
          pullBusy = false;
          reset();
        });
      } else {
        reset();
      }
    });
  }

  /* 随机让一个角色发朋友圈 */
  function randomMomentFromAI(done) {
    var chars = S.characters.filter(function (c) { return c.id !== 'me'; });
    if (!chars.length) { toast('还没有角色，先去添加一个'); done(); return; }
    var c = chars[Math.floor(Math.random() * chars.length)];
    var withMedia = Math.random() < 0.6;
    var sys = '你是「' + c.name + '」，微信朋友圈的作者。人设：' + (c.persona || '普通朋友')
      + '；外貌：' + (c.appearance || '') + '。请用第一人称、口语化，像真人发朋友圈。';
    var ask = withMedia
      ? '写一条朋友圈：第一行是正文（30到70字）；第二行必须以 [图片] 或 [视频] 开头，只写画面描写（80到160字：人物发型衣着表情、动作、场景、背景细节、光线色调、构图镜头），不许出现台词和心理活动。只输出这两行。'
      : '写一条纯文字朋友圈：80到150字，记录此刻的心情或近况，有细节，口语化。只输出正文。';
    if (!S.settings.apiKey) { addCannedMoment(c); done(); return; }
    window.AI.once([{ role: 'system', content: sys }, { role: 'user', content: ask }], function (txt) {
      if (!txt) { addCannedMoment(c); done(); return; }
      pushMoment(c.id, String(txt).trim());
      done();
    }, function () { addCannedMoment(c); done(); });
  }

  function addCannedMoment(c) {
    var pool = window.SEED.cannedMoments || [];
    var txt = pool.length ? pool[Math.floor(Math.random() * pool.length)] : '今天天气不错。';
    pushMoment(c.id, txt);
  }

  function pushMoment(charId, text) {
    S.moments.unshift({
      id: 'm' + Date.now() + Math.floor(Math.random() * 1000),
      charId: charId,
      time: fmtDate(new Date()).replace(/:\d\d$/, ''),
      text: text,
      image: '',
      likes: Math.random() < 0.5 ? [charId] : [],
      comments: []
    });
    window.Store.save();
    render();
  }

  pageRenderers.moments = function () {
    var box = $('#momentsBody');
    var html = '<div class="mo-cover"><img src="img/cover_moments.jpg">' +
      '<div class="me"><b>' + esc(S.me.name) + '</b><img src="' + esc(S.me.avatar) + '"></div></div>' +
      '<div class="mo-feed">';
    each(S.moments, function (m) { html += postHtml(m); });
    html += '</div>';
    box.innerHTML = html;
    bindMoments(box);
    bindPullRefresh($('#momentsBody'), function (done) {
      randomMomentFromAI(done);
      setTimeout(done, 12000);   // 兜底，避免一直转
    });
    $('#navAction').onclick = function () {
      showSheet('发朋友圈', [
        { label: 'AI 帮我发一条（纯文字）', onClick: function () { aiMoment('text'); } },
        { label: 'AI 帮我发一条（配图）', onClick: function () { aiMoment('image'); } },
        { label: '自己写一条', onClick: function () { selfMoment(); } }
      ]);
    };
  };

  pageRenderers.usermoments = function () {
    var c = window.Store.char(cur.param);
    var box = $('#usermomentsBody');
    var list = S.moments.filter(function (m) { return m.charId === cur.param; });
    var html = '<div class="mo-cover" style="height:820px"><img src="img/cover_moments.jpg">' +
      '<div class="me"><b>' + esc(c ? c.name : '') + '</b><img src="' + esc(c ? c.avatar : '') + '"></div></div><div class="mo-feed">';
    if (!list.length) html += '<p class="empty">还没有朋友圈</p>';
    each(list, function (m) { html += postHtml(m); });
    html += '</div>';
    box.innerHTML = html;
    bindMoments(box);
  };

  function bindMoments(box) {
    each($$('.mo-post .av', box), function (av) {
      av.onclick = function () {
        var who = av.getAttribute('data-who');
        if (who === 'me') go('meprofile');
        else go('card', who);
      };
    });
    each($$('.mo-post', box), function (p) {
      var mid = p.getAttribute('data-mid');
      var m = null;
      each(S.moments, function (x) { if (x.id === mid) m = x; });
      if (!m) return;
      var likeBtn = $('.act-like', p);
      if (likeBtn) likeBtn.onclick = function () {
        m.likes = m.likes || [];
        var i = m.likes.indexOf('me');
        if (i >= 0) m.likes.splice(i, 1); else m.likes.push('me');
        window.Store.save(); render();
      };
      var cmtBtn = $('.act-cmt', p);
      if (cmtBtn) cmtBtn.onclick = function () { openComment(m); };
    });
  }

  function openComment(m) {
    var wrap = document.createElement('div');
    wrap.style.cssText = 'padding:20px';
    wrap.innerHTML = '<input id="cmtInput" style="width:100%;height:110px;border:2px solid #e6e6e6;border-radius:12px;padding:0 24px;font-size:60px" placeholder="写评论…">' +
      '<button class="btn-primary" id="cmtSend" style="margin:24px 0 0;width:100%">发送</button>';
    showSheet('评论', []);
    // 直接把自定义内容塞进 sheet
    var body = $('#sheetBody');
    body.innerHTML = '';
    body.appendChild(wrap);
    $('#cmtSend', wrap).onclick = function () {
      var v = $('#cmtInput', wrap).value.trim();
      if (!v) return;
      m.comments = m.comments || [];
      m.comments.push({ charId: 'me', text: v });
      window.Store.save();
      hideSheet();
      render();
      // AI 角色回评
      aiReplyComment(m, v);
    };
    setTimeout(function () { var i = $('#cmtInput', wrap); if (i) i.focus(); }, 100);
  }

  function aiReplyComment(m, userText) {
    var c = window.Store.char(m.charId);
    if (!c || !S.settings.apiKey) return;
    var prompt = '你在朋友圈发了一条动态：' + m.text + '。玩家评论："' + userText + '"。请以「' + c.name + '」的身份自然地回复这条评论，25到60字，只输出回复内容，不要写任何括号里的动作描写（例如“（笑）”），也不要旁白。';
    window.AI.once([{ role: 'system', content: '你是「' + c.name + '」，人设：' + (c.persona || '') + '，外貌：' + (c.appearance || '') },
      { role: 'user', content: prompt }], function (txt) {
      if (!txt) return;
      m.comments.push({ charId: c.id, text: stripActions(txt).trim() || txt.trim(), replyTo: 'me' });
      window.Store.save(); render();
    }, function () {});
  }

  function selfMoment() {
    var body = $('#sheetBody');
    showSheet('发朋友圈', []);
    body.innerHTML = '';
    var wrap = document.createElement('div');
    wrap.style.cssText = 'padding:20px';
    wrap.innerHTML = '<textarea id="nmText" style="width:100%;height:300px;border:2px solid #e6e6e6;border-radius:12px;padding:24px;font-size:58px" placeholder="这一刻的想法…"></textarea>' +
      '<button class="btn-primary" id="nmSend" style="margin:24px 0 0;width:100%">发表</button>';
    body.appendChild(wrap);
    $('#nmSend', wrap).onclick = function () {
      var v = $('#nmText', wrap).value.trim();
      if (!v) return;
      S.moments.unshift({ id: 'm' + Date.now(), charId: 'me', time: fmtDate(new Date()).replace(/:\d\d$/, ''), text: v, image: '', likes: [], comments: [] });
      window.Store.save(); hideSheet(); render(); toast('已发表');
    };
  }

  function aiMoment(kind) {
    if (!S.settings.apiKey) { toast('请先配置 API Key'); return; }
    toast('AI 正在写…');
    var c = S.characters[0];
    var prompt = kind === 'text'
      ? '请以「' + c.name + '」的身份写一条微信纯文字朋友圈，60到120字，自然有细节，只输出正文。'
      : '请以「' + c.name + '」的身份写一条微信朋友圈，30到60字，配一张海边照片的感觉，只输出正文。';
    window.AI.once([{ role: 'system', content: '你是「' + c.name + '」，人设：' + (c.persona || '') }, { role: 'user', content: prompt }],
      function (txt) {
        if (!txt) { toast('生成失败'); return; }
        S.moments.unshift({
          id: 'm' + Date.now(), charId: c.id, time: fmtDate(new Date()).replace(/:\d\d$/, ''),
          text: txt.trim(), image: kind === 'image' ? 'img/cover_moments.jpg' : '', likes: [], comments: []
        });
        window.Store.save(); render(); toast('已发布');
      }, function (e) { toast('失败：' + e); });
  }

  /* ---- 我的资料 ---- */
  pageRenderers.meprofile = function () {
    var box = $('#meprofileBody');
    box.innerHTML =
      '<div class="mp-head"><img id="mpAv" src="' + esc(S.me.avatar) + '">' +
        '<div><h2 id="mpName">' + esc(S.me.name) + '</h2><p>微信号：' + esc(S.me.wxid) + '</p></div></div>' +
      '<div class="set-group">' +
        '<div class="set-row"><div class="t">昵称</div><input id="mpNameIn" class="form-val" style="width:100%;text-align:left;margin-top:16px" value="' + esc(S.me.name) + '"></div>' +
        '<div class="set-row"><div class="t">签名</div><input id="mpSigIn" class="form-val" style="width:100%;text-align:left;margin-top:16px" value="' + esc(S.me.signature) + '"></div>' +
      '</div>' +
      '<button class="btn-primary" id="mpSave">保存</button>';
    $('#mpAv', box).onclick = function () {
      avatarPicker(S.me.avatar, function (src) { S.me.avatar = src; $('#mpAv', box).src = src; });
    };
    $('#mpSave', box).onclick = function () {
      S.me.name = $('#mpNameIn', box).value.trim() || '我';
      S.me.signature = $('#mpSigIn', box).value.trim();
      window.Store.save(); toast('已保存'); render();
    };
  };

  /* ================= 登录 ================= */
  function doLogin() {
    var phone = $('#loginPhone').value.trim();
    if (!/^\d{6,}$/.test(phone)) { toast('请输入正确的手机号'); return; }
    S.loggedIn = true;
    window.Store.save();
    go('chats', null, true);
  }

  /* ================= 事件绑定 ================= */
  function bindGlobal() {
    $('#navBack').onclick = back;
    each($$('#tabbar .tab'), function (t) {
      t.onclick = function (e) {
        e.preventDefault();
        var tab = t.getAttribute('data-tab');
        history = [];
        cur.page = tab; cur.param = null;
        S.ui.lastTab = tab; window.Store.save();
        render();
        location.hash = '#/' + tab;
      };
    });
    $('#loginBtn').onclick = doLogin;
    each($$('.login-link'), function (a) {
      a.onclick = function () {
        each($$('.login-link'), function (x) { x.classList.remove('is-active'); });
        a.classList.add('is-active');
        if (a.getAttribute('data-link') === 'login') doLogin();
        else toast(a.textContent + '功能暂未开放');
      };
    });
    $('#chatSend').onclick = sendChat;
    $('#chatInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') sendChat(); });
    var _sb = $('#chatListScroll .searchbar');
  if (_sb) _sb.onclick = function () { go('search'); };
  $('#chatPlus').onclick = function () {
    var c = window.Store.char(chatCid) || {};
    var items = [{ label: '表情', onClick: toggleEmojiPanel }];
    var lastMedia = findLastMedia(chatCid);
    if (lastMedia) items.push({ label: '查看原图', onClick: function () { openMedia(lastMedia); } });
    if (c.chatMode === 'offline') {
      items.push({ label: '结束线下见面', onClick: endMeet });
    } else {
      items.push({ label: '发起线下见面', onClick: startMeet });
    }
    showSheet('', items);
  };
    $('#sheetCancel').onclick = hideSheet;
    $('#sheet').onclick = function (e) { if (e.target.id === 'sheet') hideSheet(); };

    // 顶栏 action 行为（按页面）
    var nav = $('#navAction');
    nav.addEventListener('click', function () {
      if (cur.page === 'chats' || cur.page === 'contacts') {
        showSheet('添加朋友', [
          { label: '新建角色资料', onClick: function () { go('add'); } },
          { label: '从通讯录添加', onClick: function () { go('contacts'); } }
        ]);
      } else if (cur.page === 'discover') {
        toast('搜索暂未接入');
      }
    });

    window.addEventListener('hashchange', function () {
      var h = (location.hash || '').replace(/^#\/?/, '');
      if (!h) return;
      var parts = h.split('/');
      var page = parts[0], param = parts[1] || null;
      if (page !== cur.page || param !== cur.param) {
        cur.page = page; cur.param = param; render();
      }
    });
  }


  /* ---------- 角色随机主动发消息 ---------- */
  var proactiveTimer = null;

  function startProactive() {
    if (proactiveTimer) return;
    proactiveTimer = setInterval(function () {
      if (S.settings.dnd) return;           // 免打扰：不发主动消息
      if (document.hidden) return;          // App 在后台不打扰
      if (streaming) return;                // 正在回复时不插话
      if (Math.random() > 0.45) return;     // 不是每次都发，随缘
      var chars = S.characters.filter(function (c) { return c.id !== 'me'; });
      if (!chars.length) return;
      var c = chars[Math.floor(Math.random() * chars.length)];
      var inThisChat = (cur.page === 'chat' && cur.param === c.id);
      generateProactive(c, inThisChat);
    }, 90000);   // 每 90 秒掷一次骰子
  }

  function generateProactive(c, inThisChat) {
    var roll = Math.random();
    var send = function (text) {
      if (!text) return;
      var arr = window.Store.chatOf(c.id);
      var now = new Date();
      var lastDate = null;
      for (var i = arr.length - 1; i >= 0; i--) if (arr[i].role === 'date') { lastDate = arr[i]; break; }
      if (!lastDate || lastDate._d !== dayKey(now)) {
        arr.push({ role: 'date', text: fmtDate(now), _d: dayKey(now) });
      }
      arr.push({ role: 'ai', text: text, ts: fmtTime(now) });
      if (!inThisChat) {
        c.unread = (c.unread || 0) + 1;
      }
      window.Store.save();
      if (inThisChat) renderChat();
      else { toast(c.name + ' 发来一条消息'); render(); }
    };

    if (!S.settings.apiKey || roll < 0.35) {
      var pool = window.SEED.proactiveLines || [];
      send(pool.length ? pool[Math.floor(Math.random() * pool.length)] : '[表情]🙂');
      return;
    }
    var sys = '你是「' + c.name + '」，正在和玩家微信私聊。人设：' + (c.persona || '') + '；外貌：' + (c.appearance || '')
      + '。说话口语化、简短（40字内），不要解释你是AI。';
    var ask = '主动找玩家搭话：可以问他现在在干嘛、分享你此刻在做的事、或者发一句撒娇/吐槽。只输出一条消息，不超过40字。';
    window.AI.once([{ role: 'system', content: sys }, { role: 'user', content: ask }], function (txt) {
      if (!txt) return;
      send(String(txt).trim());
    }, function () {});
  }

  /* ================= 启动 ================= */
  function boot() {
    fit();
    bindGlobal();
    // 预览模式：?preview=1 时跳过登录（用于设计比对/截图）
    if (/[?&]preview=1/.test(location.search)) S.loggedIn = true;
    // 状态栏时间
    function tick() {
      var d = new Date();
      var el = $('.sb-time');
      if (el) el.textContent = fmtTime(d);
    }
    tick(); setInterval(tick, 20000);

    var h = (location.hash || '').replace(/^#\/?/, '');
    if (h) {
      var parts = h.split('/');
      cur.page = parts[0]; cur.param = parts[1] || null;
    } else {
      cur.page = S.loggedIn ? (S.ui.lastTab || 'chats') : 'login';
    }
    if (!S.loggedIn && cur.page !== 'login') cur.page = 'login';
    fit();
    render();
    fit();
    location.hash = '#/' + cur.page + (cur.param ? '/' + cur.param : '');
    var d = document.getElementById('bootDiag');
    if (d) d.style.display = 'none';
    window.__booted = true;
    startProactive();
  }

  window.__UI = {
    go: go, back: back, render: render, toast: toast, sheet: showSheet,
    depth: function () { return history.length; }
  };
  document.addEventListener('DOMContentLoaded', boot);
  if (document.readyState !== 'loading') boot();
})();
