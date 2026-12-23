import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const source = await fs.readFile(path.join(dir, 'collector.js'), 'utf8');
const bookmark = 'javascript:' + encodeURIComponent(source);
const metadata = `// ==UserScript==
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
`;
await fs.writeFile(path.join(dir, '微博全页面采集器.user.js'), metadata + source);
const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>微博全页面采集器</title>
  <style>
    :root{color-scheme:light;--ink:#20384d;--muted:#60788b;--blue:#245e89;--line:#d9e3eb;--paper:#fff;--bg:#f4f7fa}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.85 system-ui,-apple-system,"PingFang SC",sans-serif}main{max-width:1060px;margin:48px auto;padding:0 30px 60px}.eyebrow{font-size:13px;letter-spacing:2px;color:var(--muted)}h1{font-size:38px;line-height:1.3;margin:10px 0 16px;letter-spacing:-1px}h2{font-size:21px;margin:0 0 14px}p{margin:10px 0}.intro{max-width:760px;color:var(--muted);font-size:18px}.hero{padding:32px 0 27px;border-bottom:1px solid var(--line)}.action{display:inline-block;margin:12px 12px 4px 0;padding:12px 25px;border-radius:9px;background:var(--blue);color:white;text-decoration:none;font-weight:650;cursor:grab;box-shadow:0 4px 14px #245e8922}.subtle{font-size:13px;color:var(--muted)}.section{background:var(--paper);border:1px solid var(--line);border-radius:13px;padding:26px 30px;margin-top:22px}.two{display:grid;grid-template-columns:1fr 1fr;gap:22px}.two .section{margin:22px 0 0}ol{padding-left:24px;margin:0}li{padding:5px 0 7px}strong{font-weight:650}a{color:var(--blue)}button{background:white;border:1px solid #b8c9d8;color:var(--blue);border-radius:7px;font:inherit;padding:7px 14px;cursor:pointer}button:hover{background:#edf4fa}.tags{display:flex;gap:8px;flex-wrap:wrap;margin:18px 0}.tags span{background:#eaf1f7;padding:3px 13px;font-size:13px;border-radius:5px}.note{background:#edf4fa;border-left:3px solid #6c94b2;padding:14px 18px;color:#34516a;margin-top:20px}table{border-collapse:collapse;width:100%;font-size:14px}th{text-align:left;color:var(--muted);font-weight:500}td,th{padding:10px 14px 10px 0;border-bottom:1px solid #e8eef3;vertical-align:top}td:first-child{white-space:nowrap}details{margin-top:15px}summary{cursor:pointer;color:var(--blue)}textarea{width:100%;height:130px;margin-top:10px;font:12px/1.6 monospace;border:1px solid var(--line);border-radius:8px;padding:10px;resize:vertical}code{font-size:13px;background:#f0f4f7;padding:2px 5px;border-radius:3px}footer{font-size:13px;color:var(--muted);padding:24px 0}#copy-status{color:var(--blue);font-size:13px}#instructions{padding-top:14px}@media(max-width:720px){main{padding:0 18px 30px;margin-top:20px}h1{font-size:30px}.two{grid-template-columns:1fr;gap:0}.section{padding:22px}.intro{font-size:16px}}
  </style>
</head>
<body><main>
  <div class="hero">
    <div class="eyebrow">研究资料采集工具 · V2.1.0</div>
    <h1>微博全页面采集器</h1>
    <p class="intro">从账号主页、搜索结果、超话与微博详情页收集已加载的文字，保留作者、来源链接和采集时间，供后续整理与质性编码。</p>
    <div class="tags"><span>自动向下采集</span><span>正文与引用分列</span><span>评论可选</span><span>本地恢复</span><span>按微博去重</span></div>
    <a id="bookmark" class="action" href="${bookmark}" title="拖到浏览器书签栏">微博全页面采集 2.1.0</a>
    <p class="subtle">将蓝色按钮拖到 Chrome 或 Edge 的书签栏，然后在微博页面点击书签。</p>
  </div>
  <section class="section"><h2>采集评论和楼中楼回复</h2>
  <div class="note"><strong>评论互动数据</strong>　打开“最近采集预览”查看赞和回评。CSV 与 JSON 分列保存点赞数原始显示、回评总数原始显示和已加载回评数。没有总数时，预览用“至少”标注已加载的回复。横线表示未知。旧记录需要重新采集才能补充数据。</div><p>从旧版升级时，先导出已有数据，再刷新微博页面，点击新版书签。确认面板显示 <strong>v2.1.0</strong>。</p>
  <ol><li>点击微博发布时间进入详情页，等评论出现。需要更多回复时，手动点开“共 × 条回复”。</li><li>勾选<strong>“同时采集已加载的评论和回复”</strong>，在“采集设置”里将作者 UID 留空。</li><li>点击“采集当前页”，核对“评论及回复”计数。加载更多后再次采集，最后导出 JSON 或 CSV。</li></ol>
  <p class="subtle">页面显示的评论总数包括尚未加载的内容。若计数为 0，请核对版本、评论开关及 UID 筛选条件。</p></section>
  <div class="two">
    <section class="section"><h2>四步开始采集</h2><ol>
      <li>在 Chrome 或 Edge 中打开本文件，把上方按钮拖入书签栏。</li>
      <li>在同一浏览器登录微博，打开需要采集的页面，等待博文加载。</li>
      <li>点击“微博全页面采集”书签，先选“采集当前页”，查看最近采集预览并核对作者。</li>
      <li>需要更多记录时选“自动向下采集”，结束后导出 JSON 或 CSV。</li>
    </ol></section>
    <section class="section"><h2>保存与继续</h2>
      <p><strong>JSON</strong> 保留原始文字和完整字段，适合后续合并、编码。</p>
      <p><strong>CSV</strong> 可以用 Excel 打开。多行正文保存在同一单元格。</p>
      <p>刷新或进入下一页后，重新点击书签可恢复当前站点的本批记录。换到另一个微博站点时，可通过“合并 JSON”汇总采集结果。</p>
    </section>
  </div>
  <section class="section"><h2>页面与采集范围</h2>
    <table><thead><tr><th>页面</th><th>采集方式</th></tr></thead><tbody>
      <tr><td>任意账号主页</td><td>自动识别作者。可在设置中填写 UID，仅收集指定作者。</td></tr>
      <tr><td>搜索结果</td><td>适配 s.weibo.com 的博文卡片。手动进入下一页后再运行书签，记录按微博去重。</td></tr>
      <tr><td>首页、关注流、超话、话题</td><td>收集当前列表内不同作者的微博，每条记录保留所在页面链接。</td></tr>
      <tr><td>微博详情</td><td>保存正文。勾选“同时采集已加载的评论和回复”后，评论另作记录并关联原微博。</td></tr>
      <tr><td>移动网页版</td><td>包含 m.weibo.cn、weibo.cn 的常见卡片适配，保留可识别的链接与作者。</td></tr>
    </tbody></table>
    <div class="note">“全页面”指可以在不同微博页面运行。实际结果取决于网页加载与页面结构。未加载的历史、折叠回复和图片视频内的文字需要继续加载或另行整理。原网页若已截断，导出记录会保留相应提示。</div>
  </section>
  <section class="section"><h2>采集结果如何对应原文</h2>
    <p>博文和评论用“记录类型”区分。发布正文与转发引用分别保存，引用另带原作者和链接。每条记录保留首次采集时间、最近采集时间、所在页面和去重依据。</p>
    <p>日期缺少年份时保留原显示。转评赞采用可识别的页面显示值，无法识别时留空。评论缺少独立 ID 时会标注内容指纹去重，同一作者的同文评论可能合并。</p>
    <p class="subtle">采集器仅读取已打开页面，并使用本地缓存保存本批记录。工具自身没有上传功能。请定期导出 JSON。浏览器清理站点数据后，本地缓存可能消失。</p>
  </section>
  <section class="section"><h2>其他使用方式</h2>
    <p>如果页面翻页频繁，可以在已安装的脚本管理器中导入 <a href="data:application/octet-stream;base64,${Buffer.from(metadata + source).toString('base64')}" download="微博全页面采集器.user.js">用户脚本版本</a>。启用后进入微博会自动显示面板，采集仍由你点击开始。</p>
    <details><summary>无法拖入书签栏时，手动添加书签</summary>
      <div id="instructions"><p>新建一个书签，将名称设为“微博全页面采集”，把下方代码完整填入书签的网址栏。保存后前往微博使用。</p>
      <button id="copy" type="button">复制书签代码</button> <span id="copy-status" role="status"></span>
      <textarea id="code" spellcheck="false" aria-label="采集书签代码" readonly></textarea></div>
    </details>
    <details><summary>识别不到内容时</summary><p>先确认正文列表已经出现，退出图片查看器或视频全屏，回到微博列表或详情页面，再点击“采集当前页”。微博页面改版后可能需要调整适配。面板未识别到记录时不会导出空文件。</p></details>
  </section>
  <footer>微博全页面采集器 · 2.1.0 · 本文件已内嵌书签和用户脚本，任选一种即可。</footer>
</main>
<script>
  const link = document.getElementById('bookmark');
  const code = document.getElementById('code');
  code.value = link.getAttribute('href');
  link.addEventListener('click', event => { event.preventDefault(); document.getElementById('copy-status').textContent = '请把蓝色按钮拖入书签栏，或展开手动添加说明。'; document.getElementById('instructions').parentElement.open = true; });
  document.getElementById('copy').onclick = async () => {
    try { await navigator.clipboard.writeText(code.value); document.getElementById('copy-status').textContent = '已复制，可粘贴到书签的网址栏。'; }
    catch { code.select(); document.getElementById('copy-status').textContent = '代码已选中，请按复制快捷键。'; }
  };
</script></body></html>`;
await fs.writeFile(path.join(dir, '微博全页面采集器.html'), html);
console.log(`已生成独立HTML及用户脚本，书签地址 ${bookmark.length} 个字符。`);
