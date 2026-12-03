/* AI 接口：OpenAI 兼容 /v1/chat/completions，流式优先
   - 安卓端：走原生 HttpURLConnection（无 CORS，且能带自定义 Header）
   - 浏览器预览：走 fetch + ReadableStream
*/
(function () {
  var seq = 0;
  var pending = {};      // id -> {onDelta,onDone,onError}
  var B = window.AndroidBridge || null;

  function isNative() { return !!(B && B.aiStream); }

  function buildReq(messages, opt) {
    var s = window.Store.state.settings;
    var body = {
      model: (opt && opt.model) || s.model,
      messages: messages,
      temperature: Number(s.temperature) || 0.9,
      max_tokens: Number(s.maxTokens) || 1024,
      stream: !!s.stream
    };
    var base = (s.baseUrl || '').replace(/\/+$/, '');
    if (!/\/chat\/completions$/.test(base)) base += '/chat/completions';
    var headers = {
      'Content-Type': 'application/json',
      'Accept': s.stream ? 'text/event-stream' : 'application/json'
    };
    if (s.apiKey) headers['Authorization'] = 'Bearer ' + s.apiKey;
    return { url: base, headers: headers, body: body };
  }

  function parseSSEChunk(text, acc) {
    // 解析可能跨包的多行 SSE
    var out = '';
    var lines = text.split('\n');
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line || line.indexOf('data:') !== 0) continue;
      var payload = line.slice(5).trim();
      if (payload === '[DONE]') { acc.done = true; continue; }
      try {
        var j = JSON.parse(payload);
        var d = j.choices && j.choices[0] && (j.choices[0].delta || j.choices[0].message);
        if (d && typeof d.content === 'string') out += d.content;
      } catch (e) { /* 忽略不完整帧 */ }
    }
    return out;
  }

  /* ---- 原生回调入口（Java 调用） ---- */
  var pendingOnce = {}, onceSeq = 0;

  window.__ai = {
    once: function (id, text) {
      var p = pendingOnce[id];
      if (!p) return;
      delete pendingOnce[id];
      p.cb && p.cb(text || '');
    },
    onceErr: function (id, msg) {
      var p = pendingOnce[id];
      if (!p) return;
      delete pendingOnce[id];
      p.err && p.err(msg || '请求失败');
    },
    chunk: function (id, text) {
      var p = pending[id];
      if (!p || !p.onDelta || !text) return;
      // 防御：服务商分片里的 JSON null 被误转成字符串时丢弃，避免聊天气泡被 "null" 刷屏
      var t = String(text);
      if (t === 'null' || t === 'undefined') return;
      p.onDelta(t);
    },
    finish: function (id) {
      var p = pending[id];
      if (p) { delete pending[id]; if (p.onDone) p.onDone(); }
    },
    error: function (id, msg) {
      var p = pending[id];
      if (p) { delete pending[id]; if (p.onError) p.onError(msg || '请求失败'); }
    }
  };

  var AI = {
    isNative: isNative,

    /* 组装角色上下文 */
    buildMessages: function (charId, extra, upto) {
      var st = window.Store.state;
      var c = window.Store.char(charId) || {};
      var sys = [];
      sys.push(st.settings.systemPrompt || '');
      if (c.name) sys.push('你现在是「' + c.name + '」，微信号 ' + (c.wxid || '') + '，和玩家是' + (c.relation || '朋友') + '关系。');
      if (c.appearance && st.toggles.appearance) sys.push('你的外貌设定：' + c.appearance);
      if (c.persona && st.toggles.persona) sys.push('你的人设设定：' + c.persona);
      // 关联角色
      var rel = c.relations || [];
      var relLines = [];
      for (var i = 0; i < rel.length; i++) {
        var t = window.Store.char(rel[i].targetId);
        if (!t) continue;
        var line = t.name + '（' + (rel[i].label || '朋友') + '）';
        if (st.toggles.appearance && t.appearance) line += '，外貌：' + t.appearance;
        if (st.toggles.persona && t.persona) line += '，人设：' + t.persona;
        relLines.push(line);
      }
      if (relLines.length) sys.push('你认识的其他角色：' + relLines.join('；'));
      sys.push('回复要像真实微信私聊：口语化、有情绪、不要一次写太长，不要重复。');
      // ---- 线上 / 线下 分场景规则（设置→系统级提示词 可编辑）----
      var P2 = window.PROMPTS2;
      var mode = c.chatMode === 'offline' ? 'offline' : 'online';
      if (P2) {
        P2.ensure();
        var fmt = P2.get('chatFormat');
        if (fmt) sys.push(fmt);
        if (mode === 'offline') {
          var off = P2.get('offlineMeet', { scene: c.scene || '见面', time: new Date().toLocaleString() });
          if (off) sys.push(off);
        } else {
          var onl = P2.get('onlineRule');
          if (onl) sys.push(onl);
          if (c.lastMeet && c.lastMeet.scene) {
            var rc = P2.get('meetRecall', { scene: c.lastMeet.scene });
            if (rc) sys.push(rc);
            // 见面记忆：优先用详细摘要，保证线上提到的事和线下发生过的一致
            if (c.lastMeet.summary) sys.push('【上次见面的记忆（提起时必须与这里一致）】\n' + c.lastMeet.summary);
            else if (c.lastMeet.brief) sys.push('（你们上次见面：' + c.lastMeet.brief + '）');
          }
        }
      }

      var msgs = [{ role: 'system', content: sys.join('\n') }];

      // 最近上下文
      var arr = window.Store.chatOf(charId);
      if (typeof upto === 'number' && upto >= 0) arr = arr.slice(0, upto);
      var recent = [];
      for (var k = arr.length - 1; k >= 0 && recent.length < (st.toggles.recent10 ? 10 : 24); k--) {
        var m = arr[k];
        if (m.role === 'date' || m.role === 'meet' || m.role === 'meetend') continue;
        if (mode === 'online' && m._off) continue;
        if (!m.text) continue;
        recent.unshift({ role: m.role === 'me' ? 'user' : 'assistant', content: m.text });
      }
      msgs = msgs.concat(recent);
      if (extra) msgs = msgs.concat(extra);
      return msgs;
    },

    /* 发送一轮对话 */
    chat: function (charId, onDelta, onDone, onError, msgsOverride) {
      var s = window.Store.state.settings;
      if (!s.baseUrl) { onError && onError('请先在「设置 → AI 模型」里填写接口地址'); return; }
      if (!s.apiKey) { onError && onError('请先在「设置 → AI 模型」里填写 API Key'); return; }

      var messages = msgsOverride || AI.buildMessages(charId);
      var req = buildReq(messages, null);

      if (isNative()) {
        var id = 'r' + (++seq) + '_' + Date.now();
        pending[id] = { onDelta: onDelta, onDone: onDone, onError: onError };
        try {
          B.aiStream(id, req.url, JSON.stringify(req.headers), JSON.stringify(req.body));
        } catch (e) {
          delete pending[id];
          onError && onError('调用原生接口失败：' + e.message);
        }
        return;
      }

      // 浏览器预览
      var ctrl = new AbortController();
      fetch(req.url, {
        method: 'POST', headers: req.headers, body: JSON.stringify(req.body), signal: ctrl.signal
      }).then(function (res) {
        if (!res.ok) {
          return res.text().then(function (t) { throw new Error('HTTP ' + res.status + ' ' + t.slice(0, 300)); });
        }
        if (!s.stream) {
          return res.json().then(function (j) {
            var txt = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
            if (txt) onDelta && onDelta(txt);
            onDone && onDone();
          });
        }
        var reader = res.body.getReader();
        var dec = new TextDecoder('utf-8');
        var acc = { done: false };
        function pump() {
          return reader.read().then(function (r) {
            if (r.done) { onDone && onDone(); return; }
            var txt = dec.decode(r.value, { stream: true });
            var d = parseSSEChunk(txt, acc);
            if (d) onDelta && onDelta(d);
            return pump();
          });
        }
        return pump();
      }).catch(function (e) {
        if (e.name === 'AbortError') return;
        onError && onError(e.message || '网络错误');
      });
    },

    /* 非流式一次性请求（用于朋友圈生成等） */
    /* 通用流式补全：只累积文本，结束回调整段。复用聊天用的原生流式通道 */
    stream: function (messages, onDone, onErr, opt) {
      var s = window.Store.state.settings;
      if (!s.baseUrl || !s.apiKey) { onErr && onErr('未配置 AI 接口'); return; }
      var req = buildReq(messages, opt || null);
      req.body.stream = true;
      var id = 'st' + (++onceSeq);
      var buf = '';
      pending[id] = {
        onDelta: function (t) { buf += t; },
        onDone: function () { var t = buf; delete pending[id]; onDone && onDone(t); },
        onError: function (m) { delete pending[id]; onErr && onErr(m); }
      };
      if (window.AndroidBridge && window.AndroidBridge.aiStream) {
        try {
          window.AndroidBridge.aiStream(id, req.url, JSON.stringify(req.headers), JSON.stringify(req.body));
          return;
        } catch (e) {
          delete pending[id];
          onErr && onErr(String(e && e.message || e));
          return;
        }
      }
      // 浏览器兜底
      fetch(req.url, { method: 'POST', headers: req.headers, body: JSON.stringify(req.body) })
        .then(function (res) {
          var reader = res.body && res.body.getReader && res.body.getReader();
          if (!reader) return res.text().then(function (t) { onDone && onDone(t); });
          var dec = new TextDecoder();
          (function pump() {
            reader.read().then(function (r) {
              if (r.done) { onDone && onDone(buf); return; }
              var chunk = dec.decode(r.value, { stream: true });
              eachLine(chunk, function (line) {
                var d = parseSseLine(line);
                if (d) buf += d;
              });
              pump();
            }).catch(function (e) { onErr && onErr(e.message); });
          })();
        })
        .catch(function (e) { onErr && onErr(e.message); });
    },

    once: function (messages, cb, onErr, opt) {
      var s = window.Store.state.settings;
      if (!s.baseUrl || !s.apiKey) { onErr && onErr('未配置 AI 接口'); return; }
      var req = buildReq(messages, opt || null);
      req.body.stream = false;
      var headers = req.headers;
      headers['Accept'] = 'application/json';
      // 原生通道优先：file:// 页面里 fetch 会被 CORS 拦截
      if (window.AndroidBridge && window.AndroidBridge.aiOnce) {
        var oid = 'o' + (++onceSeq);
        pendingOnce[oid] = { cb: cb, err: onErr };
        try {
          window.AndroidBridge.aiOnce(oid, req.url, JSON.stringify(headers), JSON.stringify(req.body));
        } catch (e) {
          delete pendingOnce[oid];
          onErr && onErr(String(e && e.message || e));
        }
        return;
      }
      fetch(req.url, { method: 'POST', headers: headers, body: JSON.stringify(req.body) })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          var txt = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
          cb(txt || '');
        })
        .catch(function (e) { onErr && onErr(e.message); });
    }
  };

  window.AI = AI;
})();
