import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const directory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = await fs.readFile(path.join(directory, 'collector.js'), 'utf8');
const output = path.join(os.tmpdir(), 'weibo-universal-collector-qa');
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
const checks = [];
const mid = '5070034146268891';
const secondMid = '5070034146268892';

function bidFromMid(value) {
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let result = '';
  for (let end = value.length; end > 0; end -= 7) {
    const start = Math.max(0, end - 7);
    let number = BigInt(value.slice(start, end));
    let part = '';
    do { part = alphabet[Number(number % 62n)] + part; number /= 62n; } while (number);
    result = (start ? part.padStart(4, '0') : part) + result;
  }
  return result;
}
const bid = bidFromMid(mid);
const bid2 = bidFromMid(secondMid);
const styles = '<style>body{font:16px sans-serif;margin:20px}article,.card-wrap,.card,div.c{padding:15px;border-bottom:1px solid #ddd}.wbpro-feed-content,.WB_text,.weibo-text{margin:10px 0}a{color:#245e89}footer{display:flex;gap:20px}</style>';
const wrap = body => `<!doctype html><html lang="zh"><meta charset="utf-8"><title>测试微博页面</title>${styles}<body>${body}</body></html>`;
const modern = (id = mid, text = '发布正文第一段<br>第二段<img alt="[加油]" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">', quote = true) => `
<article mid="${id}"><header><a class="head_name_x" href="/u/1111111111">发布者甲</a><a class="head-info_time_x" title="2026-12-12 10:20:00" href="/1111111111/${bidFromMid(id)}">今天 10:20</a></header>
<div class="wbpro-feed-content">${text}</div>
${quote ? `<div class="Feed_retweet_x"><a class="head_name_x" href="/u/2222222222">原作者乙</a><a href="/2222222222/${bid2}">2026-12-11 09:00</a><div class="wbpro-feed-content">这里是引用原文，不能与发布者的正文混在一起。</div></div>` : ''}
<footer><button aria-label="转发 12">12</button><button aria-label="评论 3">3</button><button aria-label="点赞 1.2万">1.2万</button></footer></article>`;

async function setup(html, url = 'https://weibo.com/u/1111111111', context) {
  context ||= await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: wrap(html) }));
  await page.goto(url);
  await page.addScriptTag({ content: source });
  await page.locator('#weibo-universal-collector-v2').locator('#scan').waitFor({ state: 'visible' });
  await page.waitForFunction(() => !document.querySelector('#weibo-universal-collector-v2').shadowRoot.getElementById('scan').disabled);
  return { page, context, errors };
}
const button = (page, id) => page.locator('#weibo-universal-collector-v2').locator(`#${id}`);
async function scan(page) { await button(page, 'scan').click(); }
async function download(page, type = 'json') {
  const event = page.waitForEvent('download');
  await button(page, type).click();
  const file = await event;
  const text = await fs.readFile(await file.path(), 'utf8');
  return type === 'json' ? JSON.parse(text) : text;
}

try {
  {
    const { page, context, errors } = await setup(modern());
    await scan(page);
    let data = await download(page);
    assert.equal(data.collected_count, 1);
    const record = data.records[0];
    assert.equal(record['博主昵称'], '发布者甲');
    assert.equal(record['作者UID'], '1111111111');
    assert.equal(record['微博MID'], mid);
    assert.equal(record['发布正文页面可见'], '发布正文第一段\n第二段[加油]');
    assert.equal(record['其余正文区页面可见'], '这里是引用原文，不能与发布者的正文混在一起。');
    assert.equal(record['引用博主昵称'], '原作者乙');
    assert.equal(record['发布时间原始显示'], '今天 10:20');
    assert.equal(record['发布时间标准'], '2026-12-12 10:20:00');
    assert.equal(record['转发数原始显示'], '12');
    assert.equal(record['评论数原始显示'], '3');
    assert.equal(record['点赞数原始显示'], '1.2万');
    await scan(page);
    data = await download(page);
    assert.equal(data.collected_count, 1);
    assert.equal(errors.length, 0);
    await page.evaluate(() => document.querySelector('.wbpro-feed-content').textContent = '比原来更完整的发布正文，用于检查同一微博在后续展开时能够更新。');
    await scan(page);
    data = await download(page);
    assert.match(data.records[0]['发布正文页面可见'], /更完整/);
    await page.waitForTimeout(700);
    await page.reload();
    await page.addScriptTag({ content: source });
    await page.waitForFunction(() => !document.querySelector('#weibo-universal-collector-v2').shadowRoot.getElementById('scan').disabled);
    assert.equal(await button(page, 'count').innerText(), '1');
    await page.evaluate(() => history.pushState({}, '', '/u/2222222222'));
    await page.waitForTimeout(850);
    await scan(page);
    data = await download(page);
    assert.equal(data.records[0]['出现页面列表'].length, 2);
    await page.screenshot({ path: path.join(output, 'panel.png') });
    checks.push('桌面微博正文、引用、作者、emoji、日期、转评赞、去重更新、刷新恢复及多来源合并');
    await context.close();
  }
  {
    const html = `<div class="card-wrap" mid="${mid}"><div class="info"><a class="name" href="//weibo.com/u/1111111111">搜索作者</a></div><p class="from"><a href="https://weibo.com/1111111111/${bid}" title="2026-11-01 12:30">11月01日</a></p><p node-type="feed_list_content" style="display:none">被折叠的短文…</p><p node-type="feed_list_content_full">已经展开的完整搜索结果文本</p><div class="WB_feed_expand"><a class="name" href="//weibo.com/u/2222222222">引用作者</a><p node-type="feed_list_content">搜索引用</p></div><div class="card-act"><a action-type="feed_list_forward">转发 0</a><a action-type="feed_list_comment">评论 20</a><a action-type="feed_list_like">赞</a></div></div>`;
    const { page, context } = await setup(html, 'https://s.weibo.com/weibo?q=测试');
    await scan(page);
    const data = await download(page);
    assert.equal(data.records[0]['发布正文页面可见'], '已经展开的完整搜索结果文本');
    assert.equal(data.records[0]['其余正文区页面可见'], '搜索引用');
    assert.equal(data.records[0]['转发数原始显示'], '0');
    assert.equal(data.records[0]['点赞数原始显示'], '');
    assert.equal(data.records[0]['页面类型'], '微博搜索');
    checks.push('搜索卡片、隐藏摘要排除、明确零值与未知计数区分');
    await context.close();
  }
  {
    const html = `<div class="WB_feed_type" mid="${mid}"><a class="W_f14" href="/u/1111111111">旧版作者</a><a node-type="feed_list_item_date" href="/1111111111/${bid}">12-10 08:00</a><div class="WB_text">旧版微博正文</div></div>`;
    const { page, context } = await setup(html, 'https://weibo.com/p/100808abc');
    await scan(page);
    const data = await download(page);
    assert.equal(data.collected_count, 1);
    assert.equal(data.records[0]['发布时间标准'], '');
    assert.equal(data.records[0]['页面类型'], '超话或话题');
    checks.push('旧版与超话结构、缺少年份不补写');
    await context.close();
  }
  {
    const html = `<div class="card" data-id="${mid}"><a class="name" href="/profile/1111111111">移动作者</a><a href="/detail/${mid}"><time datetime="2026-12-12T10:20:00+08:00">刚刚</time></a><div class="weibo-text">移动端内容</div></div>`;
    const { page, context } = await setup(html, 'https://m.weibo.cn/profile/1111111111');
    await scan(page);
    const data = await download(page);
    assert.equal(data.collected_count, 1);
    assert.equal(data.records[0]['博主昵称'], '移动作者');
    assert.equal(data.records[0]['微博MID'], mid);
    checks.push('m.weibo.cn移动卡片与数字MID');
    await context.close();
  }
  {
    const html = `<div class="c" id="M_${bid}"><a class="nk" href="/u/1111111111">轻量版作者</a><span class="ctt">轻量版正文</span><span class="ct">12月11日 09:10</span><a href="/comment/${bid}">评论[3]</a></div>`;
    const { page, context } = await setup(html, 'https://weibo.cn/u/1111111111');
    await scan(page);
    const data = await download(page);
    assert.equal(data.collected_count, 1);
    assert.equal(data.records[0]['发布正文页面可见'], '轻量版正文');
    assert.equal(data.records[0]['发布时间原始显示'], '12月11日 09:10');
    assert.equal(data.records[0]['发布时间标准'], '');
    checks.push('weibo.cn轻量版博文ID与正文');
    await context.close();
  }
  {
    const row = (n, text) => `<div class="con${n}"><div class="text"><a href="/u/333333333${n}">作者${n}</a><span class="_colon_test">:</span><span>${text}</span></div><div class="info"><div>22-1-29 14:08</div><button class="woo-like-main" title="赞"><span class="woo-like-count">${n===1?"49":"0"}</span></button></div></div>`;
    const html = modern(mid, '主帖内容', false) + `<div class="wbpro-list"><div class="item1"><div class="item1in"><a href="/u/3333333331"></a>${row(1,'主评论')}</div><div class="list2"><div class="item2">${row(2,'回复内容')}</div><div class="item2"><a>共18条回复 </a></div></div></div></div>`;
    const {page, context} = await setup(html, `https://weibo.com/1111111111/${bid}`);
    await button(page,'comments').check();
    await scan(page);
    await scan(page);
    const data = await download(page);
    assert.equal(data.collected_count,3);
    const [c,r]=data.records.filter(x=>x['记录类型']!=='博文');
    assert.deepEqual([c.点赞数原始显示,c.回评总数原始显示,c.已加载回评数,r.点赞数原始显示,r.回评总数原始显示],['49','18',1,'0','']);
    assert.match(await button(page,'preview').textContent(),/赞 49 · 回评 18/);
    assert.match(await download(page,'csv'),/回评总数原始显示/);

    await page.locator('.list2 a').last().evaluate(e=>e.remove());
    await scan(page);
    assert.match(await button(page,'preview').textContent(),/回评 18/);
    for(const [type,name,body] of [['评论','作者1','主评论'],['回复','作者2','回复内容']]){
      const r=data.records.find(x=>x['记录类型']===type);
      assert.equal(r['发布正文页面可见'],body);
      assert.equal(r['博主昵称'],name);
      assert.equal(r['发布时间原始显示'],'22-1-29 14:08');
    }
    await context.close();
    checks.push('桌面 wbpro 评论和回复分列、作者、时间与去重');
  }
  {
    const html = modern(mid, '主帖内容', false) + `<div class="CommentItem_root_x" data-comment-id="7788"><a class="name" href="/u/3333333333">评论者甲</a><div class="CommentItem_text_x">这是一条评论</div><time datetime="2026-12-12T11:10">今天11:10</time><div class="CommentItem_root_x" data-comment-id="7789"><a class="name" href="/u/4444444444">回复者乙</a><div class="CommentItem_text_x">这是回复</div></div></div><div data-testid="comment"><a class="name" href="/u/3333333333">评论者甲</a><div data-testid="comment-content">没有ID的评论</div></div>`;
    const { page, context } = await setup(html, `https://weibo.com/1111111111/${bid}`);
    await scan(page);
    assert.equal((await download(page)).collected_count, 1);
    await button(page, 'comments').check();
    await scan(page);
    const data = await download(page);
    assert.equal(data.collected_count, 4);
    const comment = data.records.find(row => row['评论ID'] === '7788');
    const reply = data.records.find(row => row['评论ID'] === '7789');
    assert.equal(comment['发布正文页面可见'], '这是一条评论');
    assert.equal(reply['记录类型'], '回复');
    assert.equal(reply['父评论ID'], '7788');
    assert.equal(reply['所属微博MID'], mid);
    assert.match(data.records.find(row => row['发布正文页面可见'] === '没有ID的评论')['去重依据'], /可能合并同文评论/);
    checks.push('详情页可选评论、嵌套回复、原帖关联与缺ID说明');
    await context.close();
  }
  {
    const { page, context } = await setup(modern(mid, '=1+1<br>"含逗号,引号"', false));
    await scan(page);
    let csv = await download(page, 'csv');
    assert.match(csv, /'\=1\+1/);
    assert.match(csv, /""含逗号,引号""/);
    const data = await download(page);
    assert.match(data.records[0]['发布正文页面可见'], /^=1\+1/);
    await button(page, 'file').setInputFiles({ name: 'legacy.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ records: [{ '微博ID': secondMid, '博主昵称': '旧版导入', '发布正文页面可见': '<img src=x onerror=alert(1)>旧版记录' }] })) });
    await page.waitForTimeout(500);
    assert.equal(await button(page, 'count').innerText(), '2');
    await button(page, 'file').setInputFiles({ name: 'duplicate.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ records: [{ '微博ID': bid, '发布正文页面可见': '=1+1' }] })) });
    await page.waitForTimeout(500);
    assert.equal(await button(page, 'count').innerText(), '2');
    assert.equal(await button(page, 'preview').locator('img').count(), 0);
    await button(page, 'file').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ records: [{ '微博ID': bid2, '发布正文页面可见': '有效记录' }, { hello: 'invalid' }] })) });
    await page.waitForTimeout(500);
    assert.equal(await button(page, 'count').innerText(), '2');
    checks.push('CSV防公式执行、引号转义、JSON原文保真、旧版导入、MID/BID统一去重、预览文字安全及无效导入完整性');
    await context.close();
  }
  {
    const { page, context } = await setup(`<div style="height:1800px;overflow:auto" id="scroller">${modern(mid, '短文…<a href="#" onclick="event.preventDefault();this.parentElement.textContent=\'展开后的完整文字内容\'">展开全文</a>', false)}<div style="height:2500px"></div></div>`);
    await page.locator('#weibo-universal-collector-v2').getByText('采集设置', { exact: true }).click();
    await button(page, 'interval').fill('1');
    await button(page, 'cycles').fill('1');
    await button(page, 'start').click();
    await page.waitForTimeout(1500);
    assert.equal((await download(page)).records[0]['发布正文页面可见'], '展开后的完整文字内容');
    assert.equal(await page.locator('#scroller').evaluate(element => element.scrollTop > 0), true);
    await button(page, 'cycles').fill('10');
    await button(page, 'start').click();
    await page.waitForTimeout(250);
    await page.evaluate(() => history.pushState({}, '', '/newpage'));
    await page.waitForTimeout(850);
    assert.equal(await button(page, 'stop').isDisabled(), true);
    assert.match(await button(page, 'status').innerText(), /页面已切换/);
    checks.push('自动展开、滚动循环上限、SPA切页停止');
    await context.close();
  }
  {
    const { page, context } = await setup('<p>未加载博文</p>');
    await scan(page);
    await button(page, 'json').click();
    assert.equal(await button(page, 'count').innerText(), '0');
    assert.match(await button(page, 'status').innerText(), /尚无可导出/);
    await context.close();
    checks.push('空页面识别与空文件拦截');
  }
  {
    const page = await browser.newPage({ viewport: { width: 1180, height: 920 } });
    await page.goto(`file://${path.join(directory, '微博全页面采集器.html')}`);
    const bookmark = await page.locator('#bookmark').getAttribute('href');
    assert.equal(decodeURIComponent(bookmark.slice('javascript:'.length)), source);
    await page.screenshot({ path: path.join(output, 'guide.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: path.join(output, 'guide-mobile.png'), fullPage: true });
    await page.close();
    checks.push('独立HTML书签与源码一致、桌面与窄屏说明页布局');
  }
  await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ status: 'passed', checks, note: '本地模拟页面验证，未连接实际微博服务。' }, null, 2));
  console.log(JSON.stringify({ status: 'passed', groups: checks.length, checks, output }, null, 2));
} finally { await browser.close(); }
