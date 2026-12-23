// ==UserScript==
// @name         微博全页面采集器
// @namespace    local.weibo.research.collector
// @version      2.1.0
// @description  采集当前页面已加载的微博文字，分列保存转发原文，并导出JSON或CSV。
// @match        https://weibo.com/*
// @match        https://*.weibo.com/*
// @match        https://weibo.cn/*
// @match        https://*.weibo.cn/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==
(() => {
  'use strict';
  const VERSION = '2.1.0';
  const PANEL = 'weibo-universal-collector-v2';
  if (!/(^|\.)weibo\.(com|cn)$/i.test(location.hostname)) {
    alert('请在微博网页中运行采集书签。支持 weibo.com、s.weibo.com、m.weibo.cn 和 weibo.cn。');
    return;
  }
  const existing = document.getElementById(PANEL);
  if (existing) { if(existing.dataset.version!==VERSION) alert('旧版面板仍在运行。请先导出数据，刷新微博后直接点击 2.1.0 书签。'); existing.style.display = ''; return; }
  if (document.getElementById('weibo-research-collector') || document.getElementById('luhanbar-research-collector')) {
    alert('请先导出并关闭旧采集面板，再运行新版采集器。');
    return;
  }

  const CARD = 'article, .card-wrap[mid], .WB_feed_type[mid], [action-type="feed_list_item"], [data-testid="feed-item"], .card[mblogid], .card[data-id], div.c[id^="M_"]';
  const BODY = '.wbpro-feed-content, [node-type="feed_list_content_full"], [node-type="feed_list_content"], .WB_text, .weibo-text, .ctt, [data-testid="post-content"]';
  const QUOTE = '.WB_feed_expand, [node-type="feed_list_forwardContent"], [class*="Feed_retweet"], [class*="feed_retweet"], [class*="retweeted"], .card-comment, [data-testid="retweet"]';
  const COMMENT = '.wbpro-list > .item1, .wbpro-list .list2 > .item2:has(> .con2), [data-testid="comment"], [class*="CommentItem_root"], [class*="CommentItem_wrap"], [node-type="root_comment"], .list_li[comment_id], [data-comment-id], .c[id^="C_"]';
  const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let records = new Map();
  let batch = new Date().toISOString();
  let running = false;
  let generation = 0;
  let sourceURL = location.href;
  let scanTimer;
  let saveTimer;
  let saveChain = Promise.resolve();
  let database;
  let storageOK = false;
  let loading = true;
  let captureCount = 0;
  let exported = false;
  let revision = 0;
  let storageKey = 'current';
  try {
    const slot = `${PANEL}-tab`;
    storageKey = sessionStorage.getItem(slot) || `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    sessionStorage.setItem(slot, storageKey);
  } catch { /* A memory-only session remains usable if browser storage is disabled. */ }

  const host = document.createElement('aside');
  host.id = PANEL; host.dataset.version=VERSION;
  host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;width:min(380px,calc(100vw - 24px));color-scheme:light;';
  const ui = host.attachShadow({ mode: 'open' });
  ui.innerHTML = `
    <style>
      *{box-sizing:border-box}section{background:#fff;color:#172b40;border:1px solid #cad5e2;border-radius:16px;box-shadow:0 10px 48px #172b4033;font:14px/1.6 system-ui,sans-serif;max-height:85vh;overflow:auto}
      header{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;border-bottom:1px solid #e6edf4}strong{font-size:17px}header small{color:#7b8b9b;font-size:11px;margin-left:8px}
      .content{padding:12px 16px 16px}p{margin:7px 0}.source{font-size:12px;color:#62758a;overflow-wrap:anywhere}.counter{font-size:25px;font-weight:700;color:#1d5379}.counter small{font-size:12px;font-weight:400;color:#62758a}
      input[type=text],input[type=number],select{width:100%;background:white;border:1px solid #cad5e2;border-radius:7px;padding:7px;color:#172b40;font:inherit}label{display:block;margin:8px 0 3px}label.check{display:flex;gap:7px;align-items:center;font-size:13px}input[type=checkbox]{accent-color:#245e89}
      .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}button{border:1px solid #cad5e2;background:#f4f7fa;color:#243d54;border-radius:7px;padding:8px 10px;cursor:pointer;font:inherit}button.primary{background:#245e89;color:white;border-color:#245e89}button:disabled{opacity:.45;cursor:wait}button:hover:not(:disabled){filter:brightness(.96)}header button{padding:2px 8px;border:0;background:white;font-size:18px}
      .actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:10px}.actions button{flex:1;white-space:nowrap}#status{padding:9px 11px;background:#edf4f9;border-radius:8px;min-height:58px;font-size:13px}details{margin-top:10px}summary{cursor:pointer;color:#245e89}#preview{max-height:185px;overflow:auto;font-size:12px}#preview article{padding:9px 0;border-bottom:1px solid #e5edf5;white-space:pre-wrap;overflow-wrap:anywhere}.muted{color:#687d91;font-size:12px}.danger{color:#92423a}#storage{min-height:18px}
    </style>
    <section aria-label="微博全页面采集器">
      <header><span><strong>微博全页面采集</strong><small>v${VERSION}</small></span><button id="hide" aria-label="收起采集面板">×</button></header>
      <div class="content">
        <p class="source" id="source"></p>
        <div class="counter"><span id="count">0</span> <small id="counts">条记录</small></div>
        <p id="status" role="status">正在恢复当前浏览器中的采集记录…</p>
        <label for="name">本批文件名称</label><input id="name" type="text" maxlength="80" value="微博网页采集">
        <label class="check"><input id="comments" type="checkbox">同时采集已加载的评论和回复</label>
        <div class="actions"><button id="scan" disabled>采集当前页</button><button id="start" class="primary" disabled>自动向下采集</button><button id="stop" disabled>停止</button></div>
        <div class="actions"><button id="json" disabled>导出 JSON</button><button id="csv" disabled>导出 CSV</button><button id="import" disabled>合并 JSON</button></div>
        <input id="file" type="file" accept=".json,application/json" hidden>
        <details><summary>采集设置</summary>
          <div class="grid"><label>每次等待秒数<input id="interval" type="number" min="1" max="30" value="2.5" step="0.5"></label><label>本轮最多滚动次数<input id="cycles" type="number" min="1" max="2000" value="300"></label></div>
          <label for="uid">只收集指定作者 UID，可留空</label><input id="uid" type="text" placeholder="留空时收集页面上的所有作者">
          <label class="check"><input id="expand" type="checkbox" checked>尝试展开正文和已加载评论的全文</label>
          <p class="muted">到达底部并连续 6 次没有新记录时停止。搜索分页请点击下一页，再运行书签。日期缺少年份时保留原显示。</p>
          <button id="clear" class="danger">清空本批记录</button>
        </details>
        <details><summary>最近采集预览</summary><div id="preview">尚无记录</div></details>
        <p class="muted" id="storage"></p>
        <p class="muted">保存当前网页实际加载的文字。图片和视频内的文字需要另行整理。不同站点的记录可用“合并 JSON”汇总。</p>
      </div>
    </section>`;
  document.body.appendChild(host);
  const $ = id => ui.getElementById(id);
  const message = text => { $('status').textContent = text; };
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const visible = el => !!el && !el.hidden && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden';
  const isUI = el => el === host || host.contains(el);
  const short = value => String(value || '').replace(/\s+/g, ' ').trim();
  const pageKind = () => location.hostname === 's.weibo.com' ? '微博搜索' : /\/p\/100808|\/p\/100[0-9]+|\/topic|\/huati|\/ct\//.test(location.pathname) ? '超话或话题' : pagePost() ? '微博详情' : /^\/(?:u\/)?\d{5,}\/?$/.test(location.pathname) ? '账号主页' : '微博列表或其他页面';

  // Preserve emoji alt text and paragraph breaks without executing or exporting HTML.
  function read(element, exclude = '') {
    if (!element) return '';
    const visit = node => {
      if (node.nodeType === 3) return node.nodeValue;
      if (node.nodeType !== 1 || isUI(node)) return '';
      if (/^(SCRIPT|STYLE|NOSCRIPT|IFRAME|INPUT|TEXTAREA|SELECT)$/.test(node.tagName) || node.hidden || (exclude && node.matches(exclude))) return '';
      if (node !== element && !visible(node)) return '';
      if (node.tagName === 'IMG') return node.getAttribute('alt') || '';
      if (node.tagName === 'BR') return '\n';
      const text = Array.from(node.childNodes, visit).join('');
      return /^(DIV|P|SECTION|ARTICLE|LI|HEADER|FOOTER|BLOCKQUOTE)$/.test(node.tagName) ? `\n${text}\n` : text;
    };
    return visit(element).replace(/\r/g, '').replace(/[\t ]+\n/g, '\n').replace(/\n[\t ]+/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function midFromBid(bid) {
    if (!/^[a-zA-Z0-9]{5,16}$/.test(bid)) return '';
    let result = '';
    for (let end = bid.length; end > 0; end -= 4) {
      const start = Math.max(0, end - 4);
      let n = 0;
      for (const char of bid.slice(start, end)) n = n * 62 + ALPHABET.indexOf(char);
      if (n > 9999999) return '';
      result = (start ? String(n).padStart(7, '0') : String(n)) + result;
    }
    return result.replace(/^0+(?=\d)/, '');
  }

  function identity(token) {
    token = String(token || '').replace(/^M_/, '');
    if (/^\d{15,20}$/.test(token)) return { mid: token, bid: '' };
    const mid = midFromBid(token);
    return mid ? { mid, bid: token } : null;
  }

  function permalink(raw) {
    let url;
    try { url = new URL(raw, location.href); } catch { return null; }
    if (!/(^|\.)weibo\.(com|cn)$/i.test(url.hostname)) return null;
    const match = url.pathname.match(/^\/(\d{5,})\/([\da-zA-Z]{5,20})\/?$/);
    const other = url.pathname.match(/^\/(?:detail|status|comment)\/([\da-zA-Z]{5,20})\/?$/);
    const token = match ? match[2] : other ? other[1] : '';
    const id = identity(token);
    if (!id) return null;
    return { ...id, uid: match ? match[1] : '', url: match ? `https://weibo.com/${match[1]}/${token}` : `https://m.weibo.cn/detail/${id.mid}` };
  }
  function pagePost() { return permalink(location.href); }
  function uidFromLink(anchor) {
    if (!anchor) return '';
    let url;
    try { url = new URL(anchor.getAttribute('href') || '', location.href); } catch { return ''; }
    if (!/(^|\.)weibo\.(com|cn)$/i.test(url.hostname)) return '';
    return url.pathname.match(/^\/(?:u\/|profile\/)?(\d{5,})\/?$/)?.[1] || '';
  }
  function own(el, root) {
    const quote = el.closest(QUOTE);
    const comment = el.closest(COMMENT);
    return (!quote || quote === root) && (!comment || comment === root) && !isUI(el);
  }
  function selectOwn(root, selector) { return [...root.querySelectorAll(selector)].filter(el => own(el, root)); }

  function author(root, uid = '') {
    const named = selectOwn(root, 'header [class*="_nick_"] a[href], .wbpro-list .text > a[href]:first-child, a.name, a.W_f14, a[nick-name], a[node-type="feed_list_originNick"], a[class*="head_name"], a[class*="Head_name"], a[class*="user-name"], .m-text-cut a, a.nk, a[data-testid="author"]');
    const all = selectOwn(root, 'a[href]').filter(link => uidFromLink(link));
    const chosen = [...named, ...all].find(link => !uid || uidFromLink(link) === uid) || named[0] || all[0];
    return { name: chosen ? (chosen.getAttribute('nick-name') || short(read(chosen))) : '', uid: uid || uidFromLink(chosen) };
  }
  function postInfo(card) {
    const rawId = card.getAttribute('mid') || card.getAttribute('mblogid') || card.getAttribute('data-mid') || card.getAttribute('data-id') || (card.id.startsWith('M_') ? card.id : '');
    const declared = identity(rawId);
    const links = selectOwn(card, 'a[href]').map(link => ({ link, post: permalink(link.getAttribute('href')) })).filter(item => item.post);
    for (const item of links) {
      const label = read(item.link);
      item.score = 0;
      if (/\d{1,2}[:月-]\d{1,2}|刚刚|分钟前|小时前|昨天|今天|前天/.test(label)) item.score += 10;
      if (item.link.matches('[node-type="feed_list_item_date"], .time, .from, [class*="head-info_time"], [class*="HeadInfo_time"]') || item.link.querySelector('time')) item.score += 12;
      if (item.link.closest(BODY)) item.score -= 30;
      if (declared?.mid === item.post.mid) item.score += 50;
    }
    links.sort((a, b) => b.score - a.score);
    const best = links[0];
    if (declared && (!best || best.post.mid !== declared.mid)) {
      return { post: { ...declared, uid: '', url: `https://m.weibo.cn/detail/${declared.mid}` }, link: null };
    }
    return best || (pagePost() && card.contains(document.querySelector(BODY)) ? { post: pagePost(), link: null } : null);
  }

  function dateInfo(link, root) {
    const time = link?.querySelector('time') || selectOwn(root, 'time, [node-type="feed_list_item_date"], .from .time, .ct, [class*="head-info_time"], [class*="HeadInfo_time"]')[0];
    const linkLooksLikeTime = /\d{1,2}[:月/-]\d{1,2}|刚刚|分钟|小时|昨天|今天|前天/.test(short(read(link)));
    const node = link && (linkLooksLikeTime || !time) ? link : time;
    const raw = short(read(node));
    const candidates = [link?.getAttribute('title'), link?.getAttribute('datetime'), node?.getAttribute('title'), node?.getAttribute('datetime'), time?.getAttribute('datetime'), raw].filter(Boolean);
    for (const value of candidates) {
      const match = value.match(/(20\d{2})[-/年](\d{1,2})[-/月](\d{1,2})日?(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
      if (!match) continue;
      const [, y, m, d, hour, min, sec] = match;
      const check = new Date(Date.UTC(+y, +m - 1, +d));
      if (check.getUTCFullYear() !== +y || check.getUTCMonth() + 1 !== +m || check.getUTCDate() !== +d || (+hour || 0) > 23 || (+min || 0) > 59) continue;
      const pad = s => String(s || '00').padStart(2, '0');
      return { raw: raw || value, standard: `${y}-${pad(m)}-${pad(d)}${hour ? ` ${pad(hour)}:${pad(min)}:${pad(sec)}` : ''}`, basis: '页面明确年月日', evidence: value };
    }
    const milliseconds = node?.getAttribute('date') || node?.getAttribute('data-date');
    if (/^\d{13}$/.test(milliseconds || '')) return { raw, standard: new Date(+milliseconds).toISOString(), basis: '页面时间戳，标准时间为UTC', evidence: milliseconds };
    return { raw, standard: '', basis: '缺少明确年月日，保留原显示', evidence: '' };
  }

  function regions(root, selector = BODY) {
    const nodes = [...root.querySelectorAll(selector)].filter(visible).filter(el => own(el, root));
    return nodes.filter(el => !nodes.some(parent => parent !== el && parent.contains(el)));
  }
  function postCards() {
    let found = [...document.querySelectorAll(CARD)].filter(el => !isUI(el) && visible(el) && !el.closest(COMMENT) && !el.closest(QUOTE));
    if (!found.length) {
      // Mobile cards sometimes omit an explicit post identifier on their outer wrapper.
      found = [...document.querySelectorAll('.card .weibo-text')].map(el => el.closest('.card')).filter(Boolean);
    }
    if (!found.length && pagePost()) {
      const body = [...document.querySelectorAll(BODY)].find(el => !el.closest(COMMENT) && !el.closest(QUOTE));
      const root = body?.closest('main, [role="main"], .weibo-detail, .WB_feed');
      if (root) found = [root];
    }
    return [...new Set(found)].filter(el => !found.some(parent => parent !== el && parent.contains(el)));
  }
  function metric(card, kind) {
    const actions = { '转发': 'feed_list_forward', '评论': 'feed_list_comment', '点赞': 'feed_list_like' };
    const exactSelector = `[action-type="${actions[kind]}"], [data-testid="${kind === '点赞' ? 'like' : kind === '评论' ? 'comment-count' : 'repost-count'}"]`;
    let controls = selectOwn(card, exactSelector);
    const footer = selectOwn(card, 'footer, [class*="toolbar_main"], .card-act, .WB_feed_handle')[0];
    if (footer) controls = controls.concat([...footer.querySelectorAll('button, a, [role="button"]')]);
    for (const control of controls) {
      const label = `${control.getAttribute('aria-label') || ''} ${control.getAttribute('title') || ''} ${read(control)}`;
      if (!control.matches(exactSelector) && !(kind === '点赞' ? /点赞|赞/ : new RegExp(kind)).test(label)) continue;
      const count = label.match(/\d[\d,.]*(?:万|亿|[kKmM])?/);
      if (count) return count[0];
    }
    if (footer) {
      const iconWord = kind === '转发' ? 'retweet|repost|forward' : kind === '评论' ? 'comment' : 'like';
      const icon = [...footer.querySelectorAll('[class], [data-icon]')].find(el => new RegExp(`(?:--|_|-|\\b)(${iconWord})(?:_|-|\\b)`, 'i').test(`${el.className} ${el.getAttribute('data-icon') || ''}`));
      const container = icon?.closest('button, a, [role="button"], [class*="toolbar_item"]');
      return container ? read(container).match(/\d[\d,.]*(?:万|亿)?/)?.[0] || '' : '';
    }
    return '';
  }
  function fingerprint(value) {
    let a = 2166136261, b = 5381;
    for (let i = 0; i < value.length; i++) { a = Math.imul(a ^ value.charCodeAt(i), 16777619); b = Math.imul(b, 33) ^ value.charCodeAt(i); }
    return `${(a >>> 0).toString(16)}${(b >>> 0).toString(16)}`;
  }
  function update(record, key) {
    const previous = records.get(key);
    const contentLength = row => String(row['发布正文页面可见'] || '').length + String(row['其余正文区页面可见'] || '').length;
    if (previous) {
      const urls = [...new Set([...(previous['出现页面列表'] || [previous['采集页面']]), ...(record['出现页面列表'] || [record['采集页面']])].filter(Boolean))];
      const first = previous['首次采集时间'] || previous['采集时间'];
      const best = contentLength(record) >= contentLength(previous) ? { ...previous, ...record } : { ...record, ...previous };
      for (const field of ['博主昵称', '作者UID', '发布时间原始显示', '发布时间标准', '详情链接']) if (!best[field]) best[field] = record[field] || previous[field] || '';
      if(record['记录类型']!=='博文'){
        for(const f of ['点赞数原始显示','回评总数原始显示']) best[f]=record[f]||previous[f]||'';
        best['已加载回评数']=record['已加载回评数']??previous['已加载回评数']??'';
      }
      Object.assign(best, { '出现页面列表': urls, '首次采集时间': first, '最近采集时间': record['采集时间'] || new Date().toISOString() });
      records.set(key, best);
    } else records.set(key, { ...record, '记录键': key });
    exported = false;
    revision++;
    storageOK = false;
  }
  function allowedUID(uid) { return !$('uid').value.trim() || $('uid').value.trim().split(/[\s,，；;]+/).includes(uid); }

  function scan() {
    if (loading) return 0;
    captureCount = 0;
    for (const card of postCards()) {
      const info = postInfo(card);
      if (!info) continue;
      const who = author(card, info.post.uid);
      if (!allowedUID(who.uid)) continue;
      const quote = [...card.querySelectorAll(QUOTE)].find(visible);
      const texts = regions(card).map(el => read(el, QUOTE)).filter(Boolean);
      const body = texts.join('\n\n');
      const quoteRegions = quote ? regions(quote) : [];
      const quoteText = quote ? (quoteRegions.map(el => read(el)).filter(Boolean).join('\n\n') || read(quote)) : '';
      const quoteInfo = quote ? postInfo(quote) : null;
      const quoteAuthor = quote ? author(quote, quoteInfo?.post.uid || '') : { name: '', uid: '' };
      const date = dateInfo(info.link, card);
      const now = new Date().toISOString();
      update({
        '记录类型': '博文', '微博ID': info.post.bid || info.post.mid, '微博MID': info.post.mid,
        '博主昵称': who.name, '作者UID': who.uid,
        '发布时间原始显示': date.raw, '发布时间标准': date.standard, '时间核验说明': date.basis, '时间原始属性': date.evidence,
        '详情链接': info.post.url, '发布正文页面可见': body, '其余正文区页面可见': quoteText,
        '引用博主昵称': quoteAuthor.name, '引用详情链接': quoteInfo?.post.url || '',
        '转发数原始显示': metric(card, '转发'), '评论数原始显示': metric(card, '评论'), '点赞数原始显示': metric(card, '点赞'),
        '整卡原文': read(card, COMMENT), '正文状态': !body ? '正文区域未识别，保留整卡原文' : /(?:\.{3}|…)\s*展开|展开全文|全文\s*$/.test(body + quoteText) ? '页面含展开提示，可能存在截断' : '未见明确截断提示，图片及链接内文字未提取',
        '采集页面': location.href, '出现页面列表': [location.href], '页面标题': document.title, '页面类型': pageKind(),
        '采集时间': now, '首次采集时间': now, '最近采集时间': now, '采集批次': batch, '去重依据': '微博MID',
      }, `post:${info.post.mid}`);
      captureCount++;
    }
    if ($('comments').checked) scanComments();
    refresh();
    queueSave();
    return captureCount;
  }
  function countsForComment(root) {
    const ownNodes = selector => selectOwn(root, selector).filter(visible);
    const like = ownNodes('.woo-like-count, button.woo-like-main, button[title="赞"], [data-testid="like-count"]')
      .map(el => short(read(el)).match(/^(?:赞\s*)?([\d,]+(?:\.\d+)?[万亿kK]?\+?)\s*赞?$/)?.[1]).find(Boolean);
    const replies = ownNodes('.list2 a, .list2 [role="button"], [data-testid="reply-count"], .info .opt [title="回复"]')
      .map(el => short(read(el)).match(/^(?:共|查看全部)?\s*([\d,]+(?:\.\d+)?[万亿]?\+?)\s*条?回复/)?.[1]).find(Boolean);
    const loaded = [...root.querySelectorAll(COMMENT)].filter(el => el.parentElement.closest(COMMENT) === root && visible(el) && el.querySelector('.con2 > .text, [data-testid="comment-content"], [class*="CommentItem_text"], .WB_text, .ctt')).length;
    return { '点赞数原始显示': like || '', '回评总数原始显示': replies || '', '已加载回评数': loaded };
  }
  function stats(r) {
    if (r['记录类型']==='博文') return '';
    return ' · 赞 ' + (r['点赞数原始显示'] || '—') + ' · 回评 ' + (r['回评总数原始显示'] || (r['已加载回评数'] ? '至少 ' + r['已加载回评数'] : '—'));
  }
  function scanComments() {
    const candidates = [...document.querySelectorAll(COMMENT)].filter(el => !isUI(el) && visible(el));
    for (const comment of candidates) {
      const textCandidates = [...comment.querySelectorAll('.wbpro-list :is(.con1,.con2) > .text > [class*="_colon_"] + span, [data-testid="comment-content"], [class*="CommentItem_text"], [class*="CommentItem_content"], .WB_text, .weibo-text, .ctt')].filter(el => el.closest(COMMENT) === comment && visible(el));
      const content = textCandidates.filter(el => !textCandidates.some(parent => parent !== el && parent.contains(el))).map(el => read(el)).join('\n');
      if (!content) continue;
      const who = author(comment);
      if (!allowedUID(who.uid)) continue;
      const parentCard = comment.closest(CARD);
      const parentPost = (parentCard ? postInfo(parentCard)?.post : null) || pagePost();
      // A parent post anchors replies and avoids merging comments from unrelated detail pages.
      if (!parentPost) continue;
      const ancestor = comment.parentElement?.closest(COMMENT);
      const parentCommentId = ancestor?.getAttribute('comment_id') || ancestor?.getAttribute('data-comment-id') || ancestor?.getAttribute('data-id') || (ancestor?.id || '').replace(/^C_/, '');
      const id = comment.getAttribute('comment_id') || comment.getAttribute('data-comment-id') || comment.getAttribute('data-id') || (comment.id || '').replace(/^C_/, '');
      const dateNode = selectOwn(comment, '.wbpro-list .info > :first-child, time, .time, .from, [class*="CommentItem_time"], .ct')[0];
      const date = dateInfo(dateNode, comment);
      const now = new Date().toISOString();
      const key = id ? `comment:${parentPost.mid}:${id}` : `comment:${parentPost.mid}:fp:${fingerprint(`${who.uid || who.name}|${date.raw}|${content}`)}`;
      update({
        ...countsForComment(comment), '记录类型': ancestor ? '回复' : '评论', '评论ID': id, '父评论ID': parentCommentId || '', '所属微博MID': parentPost.mid,
        '微博ID': '', '微博MID': '', '博主昵称': who.name, '作者UID': who.uid,
        '发布时间原始显示': date.raw, '发布时间标准': date.standard, '时间核验说明': date.basis, '时间原始属性': date.evidence,
        '详情链接': parentPost.url, '发布正文页面可见': content, '其余正文区页面可见': '',
        '整卡原文': content, '正文状态': /展开全文/.test(content) ? '页面含展开提示，可能存在截断' : '当前页面可见评论文字',
        '采集页面': location.href, '出现页面列表': [location.href], '页面标题': document.title, '页面类型': pageKind(),
        '采集时间': now, '首次采集时间': now, '最近采集时间': now, '采集批次': batch,
        '去重依据': id ? '所属微博MID与评论ID' : '作者、时间原显示和内容指纹，可能合并同文评论',
      }, key);
      captureCount++;
    }
  }
  function refresh() {
    const rows = [...records.values()];
    const posts = rows.filter(row => row['记录类型'] === '博文').length;
    $('count').textContent = rows.length;
    $('counts').textContent = `条 · 博文 ${posts} · 评论及回复 ${rows.length - posts}`;
    $('source').textContent = `${pageKind()} · ${location.hostname}${location.pathname}`;
    $('preview').replaceChildren();
    for (const record of rows.slice(-3).reverse()) {
      const element = document.createElement('article');
      element.textContent = `${record['记录类型']} · ${record['博主昵称'] || '作者未识别'} · ${record['发布时间原始显示'] || '时间未识别'}${stats(record)}\n${(record['发布正文页面可见'] || record['整卡原文'] || '').slice(0, 240)}`;
      $('preview').appendChild(element);
    }
    if (!rows.length) $('preview').textContent = '尚无记录';
  }
  function controls() {
    for (const id of ['scan', 'start', 'json', 'csv', 'import', 'clear']) $(id).disabled = loading || (running && ['scan', 'start', 'import', 'clear'].includes(id));
    $('stop').disabled = !running;
  }
  function stop(reason) { running = false; generation++; controls(); if (reason) message(reason); }
  function scrollTarget() {
    const first = postCards()[0] || document.querySelector(COMMENT);
    for (let element = first?.parentElement; element && element !== document.body; element = element.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(element).overflowY) && element.scrollHeight > element.clientHeight + 80) return element;
    }
    return document.scrollingElement || document.documentElement;
  }
  async function expandText(token) {
    const roots = [...postCards(), ...($('comments').checked ? document.querySelectorAll(COMMENT) : [])];
    let clicked = 0;
    for (const root of roots) {
      for (const element of root.querySelectorAll('a, button, span[role="button"], span[class*="expand"]')) {
        if (!running || token !== generation || clicked >= 30) return;
        if (!visible(element) || !element.getClientRects().length || !/^(?:展开全文|展开|全文)[\s\uE000-\uF8FF]*$/.test(short(read(element)))) continue;
        const href = element.getAttribute('href');
        if (href && href !== '#' && !/^javascript:/i.test(href)) continue;
        if (element.closest('footer, .WB_feed_handle, .card-act')) continue;
        element.click(); clicked++;
        await sleep(100);
      }
    }
  }
  async function start() {
    if (running || loading) return;
    const uid = $('uid').value.trim();
    if (uid && !/^\d{5,}(?:[\s,，；;]+\d{5,})*$/.test(uid)) { message('作者UID应为数字，多个UID用逗号分隔，也可以留空。'); return; }
    sourceURL = location.href;
    running = true;
    const token = ++generation;
    controls();
    const limit = Math.max(1, Math.min(2000, Number($('cycles').value) || 300));
    const interval = Math.max(1, Math.min(30, Number($('interval').value) || 2.5)) * 1000;
    let quiet = 0, empty = 0;
    try {
      for (let round = 1; running && token === generation && round <= limit; round++) {
        if (location.href !== sourceURL) { stop('页面已切换。已保留记录，点击采集按钮即可追加当前页面。'); return; }
        const before = records.size;
        scan();
        if ($('expand').checked) await expandText(token);
        if (!running || token !== generation) return;
        scan();
        const target = scrollTarget();
        const atBottom = target.scrollHeight - target.clientHeight - target.scrollTop < 12;
        quiet = atBottom && records.size === before ? quiet + 1 : 0;
        empty = captureCount ? 0 : empty + 1;
        message(`正在采集，第 ${round} 次加载。本批已保存 ${records.size} 条，当前页面识别 ${captureCount} 条。`);
        if (quiet >= 6) { message(`页面底部连续 6 次没有新记录，已停止。本批共 ${records.size} 条。分页结果可手动进入下一页继续。`); break; }
        if (empty >= 4) { message('当前页面未识别到微博或所选评论。请先加载正文列表，再尝试“采集当前页”。本批已有记录仍可导出。'); break; }
        target.scrollBy({ top: Math.max(400, Math.round(target.clientHeight * 0.8)), behavior: 'auto' });
        await sleep(interval);
        if (round === limit && token === generation) message(`达到本轮 ${limit} 次滚动上限。已保留 ${records.size} 条，可继续采集或导出。`);
      }
    } catch (error) { message(`本轮停止，${error.message}。已识别记录仍可导出。`); }
    finally { if (token === generation) { running = false; controls(); } queueSave(); }
  }

  async function openDatabase() {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('缓存初始化超时')), 3000);
      const request = indexedDB.open('weibo-universal-collector-v2', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('batches');
      request.onerror = () => { clearTimeout(timer); reject(request.error); };
      request.onblocked = () => { clearTimeout(timer); reject(new Error('缓存正在升级')); };
      request.onsuccess = () => { clearTimeout(timer); resolve(request.result); };
    });
  }
  async function databaseRead() {
    return new Promise((resolve, reject) => {
      const request = database.transaction('batches', 'readonly').objectStore('batches').get(storageKey);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  function queueSave() { clearTimeout(saveTimer); saveTimer = setTimeout(persist, 500); }
  function persist() {
    clearTimeout(saveTimer);
    if (!database) return Promise.resolve();
    saveChain = saveChain.catch(() => {}).then(() => new Promise((resolve, reject) => {
      const savingRevision = revision;
      const tx = database.transaction('batches', 'readwrite');
      tx.objectStore('batches').put({ batch, name: $('name').value, records: [...records.entries()] }, storageKey);
      tx.oncomplete = () => { storageOK = savingRevision === revision; $('storage').textContent = `已在当前站点本地缓存 ${records.size} 条。建议定期导出 JSON。`; resolve(); };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('缓存未完成'));
    })).catch(() => { storageOK = false; $('storage').textContent = '本地缓存写入失败，请及时导出 JSON。'; });
    return saveChain;
  }

  function jsonPayload() {
    return { tool_version: VERSION, batch, name: $('name').value.trim() || '微博网页采集', exported_at: new Date().toISOString(), collected_count: records.size,
      coverage: '当前浏览器实际加载并成功识别的博文、已选评论与回复。分页内容需继续加载，不代表全部历史或全部评论。',
      notes: '正文和引用分列，保留网页原显示。缺少年份的日期不补写年份。仅读取当前网页，不上传采集数据。', records: [...records.values()] };
  }
  function csvContent(rows) {
    const columns = [...new Set(rows.flatMap(row => Object.keys(row)))];
    const cell = value => {
      let text = Array.isArray(value) ? value.join('\n') : String(value ?? '');
      if (/^[\s\uFEFF]*[=+@-]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    return '\uFEFF' + [columns, ...rows.map(row => columns.map(column => row[column]))].map(row => row.map(cell).join(',')).join('\r\n');
  }
  async function download(type) {
    if (!records.size) { message('尚无可导出的记录，请先采集当前页。'); return; }
    const content = type === 'json' ? JSON.stringify(jsonPayload(), null, 2) : csvContent([...records.values()]);
    const blob = new Blob([content], { type: type === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    link.download = `${($('name').value.trim() || '微博网页采集').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')}_${date}.${type}`;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    exported = true;
    message(`已导出 ${records.size} 条${type === 'csv' ? '，CSV 可用 Excel 打开' : '，JSON 保留原始文字'}。`);
    await persist();
  }
  async function importFile(file) {
    if (!file || running) return;
    try {
      const payload = JSON.parse(await file.text());
      const incoming = Array.isArray(payload) ? payload : payload.records;
      if (!Array.isArray(incoming)) throw new Error('未找到 records 博文数组');
      const staged = [];
      for (const original of incoming) {
        if (!original || typeof original !== 'object' || Array.isArray(original)) throw new Error('记录格式不正确');
        const hasText = ['发布正文页面可见', '采集主体全文', '整卡原文', '正文'].some(field => typeof original[field] === 'string');
        if (!hasText) throw new Error('缺少博文或评论文字字段');
        const record = { ...original };
        record['记录类型'] ||= '博文';
        record['发布正文页面可见'] ??= record['采集主体全文'] || record['正文'] || '';
        record['其余正文区页面可见'] ??= record['采集引用全文'] || '';
        const id = permalink(record['详情链接'] || record['微博链接'] || '') || identity(record['微博MID'] || record['微博ID'] || '');
        const key = record['记录类型'] === '博文' && id ? `post:${id.mid}` : record['记录类型'] !== '博文' && /^comment:/.test(record['记录键'] || '') ? record['记录键'] : '';
        if (!key) throw new Error('有记录缺少可核对的微博ID或评论记录键');
        staged.push([record, key]);
      }
      const before = records.size;
      for (const [record, key] of staged) update(record, key);
      refresh(); await persist();
      message(`合并完成，读取 ${incoming.length} 条，新增 ${records.size - before} 条。本批共 ${records.size} 条。`);
    } catch (error) { message(`导入未完成，${error.message}。请使用本工具或旧采集器导出的 JSON。`); }
    finally { $('file').value = ''; }
  }

  $('scan').onclick = () => { scan(); message(captureCount ? `当前页识别 ${captureCount} 条，本批去重后 ${records.size} 条。` : '当前页未识别到博文。请等待列表加载，或进入含正文的微博页面后重试。'); };
  $('start').onclick = start;
  $('stop').onclick = () => stop(`已停止，本批保留 ${records.size} 条，可导出或继续采集。`);
  $('json').onclick = () => download('json');
  $('csv').onclick = () => download('csv');
  $('import').onclick = () => $('file').click();
  $('file').onchange = () => importFile($('file').files[0]);
  $('name').onchange = queueSave;
  $('hide').onclick = () => { stop(); host.style.display = 'none'; persist(); };
  $('clear').onclick = async () => {
    if (!confirm('确定清空本批记录和本地缓存？已下载的文件会保留。')) return;
    stop(); records.clear(); revision++; storageOK = false; batch = new Date().toISOString(); refresh(); await persist(); message('已清空，可以开始新一批采集。');
  };

  const observer = new MutationObserver(() => {
    if (!running || scanTimer) return;
    scanTimer = setTimeout(() => { scanTimer = null; if (running && location.href === sourceURL) scan(); }, 300);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  setInterval(() => {
    if (location.href !== sourceURL) {
      const wasRunning = running;
      sourceURL = location.href;
      if (wasRunning) stop('页面已切换，已暂停采集。点击采集按钮可追加当前页面，来源链接会逐条保留。');
      refresh();
    }
  }, 700);
  window.addEventListener('beforeunload', event => { if (records.size && !storageOK && !exported) { event.preventDefault(); event.returnValue = ''; } });
  window.addEventListener('pagehide', persist);
  (async () => {
    try {
      database = await openDatabase();
      const saved = await databaseRead();
      if (saved?.records) { records = new Map(saved.records); batch = saved.batch || batch; $('name').value = saved.name || '微博网页采集'; }
      storageOK = true;
      $('storage').textContent = '本地缓存已启用，刷新后重新点击书签可恢复。';
    } catch { $('storage').textContent = '当前环境无法启用缓存，请在离开页面前导出 JSON。'; }
    finally {
      loading = false; refresh(); controls();
      message(records.size ? `已恢复 ${records.size} 条。可继续追加当前页面，或清空后开始新一批。` : '准备就绪。先点击“采集当前页”核对预览，也可以自动向下采集。');
    }
  })();
})();
