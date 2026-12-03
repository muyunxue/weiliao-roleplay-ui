/* 本地存储：优先走 Android 原生 KV（SharedPreferences），浏览器回退 localStorage */
(function () {
  var B = window.AndroidBridge || null;
  var NS = 'weiliao.';

  function nativeGet(k) {
    try { var v = B.kvGet(k); return (v === null || v === undefined || v === '') ? null : v; } catch (e) { return null; }
  }
  function nativeSet(k, v) { try { B.kvSet(k, v); return true; } catch (e) { return false; } }

  var Store = {
    state: null,

    read: function (k) {
      if (B && B.kvGet) return nativeGet(k);
      try { return localStorage.getItem(k); } catch (e) { return null; }
    },
    write: function (k, v) {
      if (B && B.kvSet) return nativeSet(k, v);
      try { localStorage.setItem(k, v); return true; } catch (e) { return false; }
    },

    load: function () {
      var raw = Store.read(NS + 'state');
      var st = null;
      if (raw) { try { st = JSON.parse(raw); } catch (e) { st = null; } }
      if (!st) st = Store.fresh();
      Store.state = Store.migrate(st);
      return Store.state;
    },

    fresh: function () {
      return {
        loggedIn: false,
        settings: JSON.parse(JSON.stringify(window.SEED.defaultSettings)),
        me: JSON.parse(JSON.stringify(window.SEED.me)),
        characters: JSON.parse(JSON.stringify(window.SEED.characters)),
        chats: JSON.parse(JSON.stringify(window.SEED.chats)),
        moments: JSON.parse(JSON.stringify(window.SEED.moments)),
        prompts: JSON.parse(JSON.stringify(window.SEED.prompts)),
        toggles: { appearance: true, persona: true, recent10: false, moments5: false },
        ui: { lastTab: 'chats' }
      };
    },

    ensureProfiles: function (st) {
      if (!st.settings) return;
      var s = st.settings;
      s.profiles = s.profiles || [];
      if (!s.profiles.length && s.baseUrl) {
        s.profiles.push({
          id: 'p' + Date.now(),
          label: (s.model || '默认模型'),
          baseUrl: s.baseUrl, apiKey: s.apiKey, model: s.model,
          temperature: s.temperature, maxTokens: s.maxTokens, stream: s.stream
        });
        s.activeProfile = s.profiles[0].id;
      }
      Store.ensureProfiles(st);
      return st;
    },

    migrate: function (st) {
      var f = Store.fresh();
      if (!st.settings) st.settings = f.settings;
      for (var k in f.settings) if (st.settings[k] === undefined) st.settings[k] = f.settings[k];
      if (!st.me) st.me = f.me;
      if (!st.characters) st.characters = f.characters;
      if (!st.chats) st.chats = f.chats;
      if (!st.moments) st.moments = f.moments;
      if (!st.prompts) st.prompts = f.prompts;
      if (!st.toggles) st.toggles = f.toggles;
      if (!st.ui) st.ui = f.ui;
      // v2 迁移：老存档补上「图片/视频用文字描述」的格式约定
      if (st.schema !== 2) {
        var mediaTip = '如果要发图片或视频，必须单独占一行输出：[图片]画面的具体描述 或 [视频]画面的具体描述（写清人物、场景、动作、光线、氛围，40字以内），不要输出链接、不要用markdown。';
        var list = st.prompts || [];
        for (var i = 0; i < list.length; i++) {
          if (list[i].key === 'chatFormat' && String(list[i].body).indexOf('[图片]') < 0) {
            list[i].body = String(list[i].body).replace('不要解释你是AI。', '不要解释你是AI。' + mediaTip);
          }
        }
        st.schema = 2;
      }
      // v3 迁移：清掉旧版流式解析留下的 "nullnull..." 脏消息（每次启动都跑，幂等）
      {
        var chats = st.chats || {};
        for (var cid in chats) {
          if (!Object.prototype.hasOwnProperty.call(chats, cid)) continue;
          var arr = chats[cid];
          if (!arr || !arr.length) continue;
          var cleaned = [];
          for (var k = 0; k < arr.length; k++) {
            var msg = arr[k];
            if (msg && typeof msg.text === 'string' && /^(?:null){2,}/.test(msg.text)) {
              var fixed = msg.text.replace(/^(?:null)+/, '');
              if (!fixed.replace(/\s/g, '')) continue;   // 整条都是 null，直接丢弃
              msg.text = fixed;
            }
            cleaned.push(msg);
          }
          chats[cid] = cleaned;
        }
        st.schema = 3;
      }
      // v4 迁移：提示词补新规则（只追加，不覆盖用户自定义内容）
      if (st.schema !== 4) {
        var list2 = st.prompts || [];
        var mediaRule = '【图片/视频这条只写画面，不许写台词、对话、心理活动或解释性的话】'
          + '只描述镜头里能看到的东西：人物（发型、衣服、表情、姿势）、动作、场景、背景细节、光线色调、构图镜头，80到160字；想说话请另起一条消息。';
        var actionRule = '不要写任何括号里的动作描写（例如“（低头摸了摸猫耳朵）”），只写说的话本身。';
        for (var j = 0; j < list2.length; j++) {
          var body = String(list2[j].body || '');
          if (list2[j].key === 'chatFormat' && body.indexOf('只写画面') < 0) {
            list2[j].body = body.replace('如果要发图片或视频', mediaRule + '如果要发图片或视频');
          }
          if (/Comment|Reply|relComment|momentReply|captionPrompt|textPrompt/.test(list2[j].key)) {
            if (body.indexOf('动作描写') < 0) {
              list2[j].body = body + actionRule;
            }
          }
        }
        st.schema = 4;
      }
      return st;
    },

    save: function () {
      try { Store.write(NS + 'state', JSON.stringify(Store.state)); } catch (e) { console.warn('save fail', e); }
    },

    reset: function () {
      Store.state = Store.fresh();
      Store.save();
    },

    /* ---- 便捷访问 ---- */
    char: function (id) {
      var cs = Store.state.characters;
      for (var i = 0; i < cs.length; i++) if (cs[i].id === id) return cs[i];
      return null;
    },
    charName: function (id) { var c = Store.char(id); return c ? c.name : '我'; },
    charAvatar: function (id) { var c = Store.char(id); return c ? c.avatar : Store.state.me.avatar; },
    chatOf: function (id) {
      if (!Store.state.chats[id]) Store.state.chats[id] = [];
      return Store.state.chats[id];
    },
    pushMsg: function (cid, msg) {
      var arr = Store.chatOf(cid);
      arr.push(msg);
      Store.save();
      return msg;
    },
    unreadOf: function (cid) { var c = Store.char(cid); return c ? (c.unread || 0) : 0; },
    clearUnread: function (cid) { var c = Store.char(cid); if (c) { c.unread = 0; Store.save(); } },
    lastMsg: function (cid) {
      var a = Store.chatOf(cid);
      for (var i = a.length - 1; i >= 0; i--) if (a[i].role !== 'date') return a[i];
      return null;
    },
    newId: function () { return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }
  };

  window.Store = Store;
})();
