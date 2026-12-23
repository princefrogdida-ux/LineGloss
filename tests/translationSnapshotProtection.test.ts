import {readFileSync} from 'node:fs';
import {parseHTML} from 'linkedom';
import {asFreeRichText, asPlainMarkers, decodeFreeRichHtml, encodeFreeRichHtml, isFreeRichText} from '@/src/core/translation/freeRichText';
import {
    alignRichText, compactRichText, createRichTextTemplate, decodeRichText, extractRichTextLabels,
    projectRichTextSlots, readRichTextResponse, recoverRichText,
} from '@/src/core/translation/richText';
import {afterEach, describe, expect, it, vi} from 'vitest';

vi.mock('@/src/services/config/store', () => ({config: {style: 1, to: 'zh-Hans'}}));
vi.mock('@/src/core/config/catalog', () => ({options: {styles: []}}));
vi.mock('@/src/features/full-page-translation/content/layout', () => ({ensureTranslationTruncationLayout: vi.fn()}));

import {
    applyTranslationsToSnapshot,
    collectLiveTranslationTextSlots,
    createTranslationSourceSnapshot,
    extractTranslationText,
    type TranslationCandidateCore,
} from '@/src/core/translation/public';
import {createTranslationCore} from './helpers/translationCore';
import {appendBilingualTranslation, materializeCandidate} from '@/src/features/full-page-translation/content/renderer';
import {isTranslationStateCandidateCurrent} from '@/src/features/full-page-translation/content/translationStability';
import {
    beginTranslation,
    getTranslationState,
    markTranslationComplete,
    restoreAllTranslations,
    restoreTranslation,
    setBilingualContent,
} from '@/src/features/full-page-translation/content/state';

function page(markup: string, computedColor?: (element: HTMLElement) => string) {
    const {document, window} = parseHTML(`<html><head><base href="https://example.org/article"></head><body><p id="owner">Read this explanation ${markup} with its linked details.</p></body></html>`);
    Object.defineProperty(window, 'getComputedStyle', {
        configurable: true,
        value: (element: HTMLElement) => ({
            display: element.style.display || 'inline',
            visibility: element.style.visibility || 'visible',
            fontFamily: 'Arial',
            color: computedColor?.(element) ?? element.style.color ?? '',
        }),
    });
    // linkedom 将 contenteditable=false 也报告为可编辑；补齐浏览器的原生语义。
    document.querySelectorAll('[contenteditable="false"]').forEach(element =>
        Object.defineProperty(element, 'isContentEditable', {value: false}));
    vi.stubGlobal('document', document);
    vi.stubGlobal('Node', window.Node);
    return {document, window, owner: document.querySelector<HTMLElement>('#owner')!};
}

afterEach(() => {
    restoreAllTranslations();
    vi.unstubAllGlobals();
});

/** 功能层使用真实快照、renderer 与状态恢复；仅译文供应结果采用确定性文本。 */
function commitBilingual(owner: HTMLElement, core = createTranslationCore(), synthetic = false) {
    const sourceSlots = collectLiveTranslationTextSlots(owner, core.shouldStayOriginal);
    const attempt = beginTranslation(owner, 'bilingual', 'content', synthetic,
        extractTranslationText(owner, core.shouldStayOriginal), sourceSlots.map(slot => slot.node))!;
    expect(attempt).not.toBeNull();
    const snapshot = createTranslationSourceSnapshot(owner, core.shouldStayOriginal,
        undefined, undefined, core.shouldOmitFromTranslation);
    const sources = snapshot.slots.map(slot => slot.source);
    const translations = sources.map(source => `译:${source}`);
    const html = applyTranslationsToSnapshot(snapshot, translations);
    expect(markTranslationComplete(owner, attempt.state, attempt.generation)).toBe(true);
    const wrapper = appendBilingualTranslation(owner, html, {sourceSkeleton: snapshot.clone});
    setBilingualContent(owner, wrapper, {sources, translations, targetLanguage: 'zh-Hans', style: 1});
    return {wrapper, sources, snapshot, state: attempt.state};
}

describe('富文本整段语序和安全格式', () => {
    const create = (html: string) => {
        const {document} = parseHTML('<html><body><p>' + html + '</p></body></html>');
        return createTranslationSourceSnapshot(document.querySelector('p')!, () => false);
    };

    it('免费线路只发送固定的数字边界，返回的网页属性与错误闭合均不能转成原文链接', () => {
        const plan = createRichTextTemplate(create('Open <a href="/map">the <strong>map</strong></a> now'), 'Open the map now')!;
        const compact = compactRichText(plan);
        const encoded = asFreeRichText(compact, plan.ranges);
        expect(asPlainMarkers(encoded)).toBe(compact);
        expect(encodeFreeRichHtml(encoded)).toBe('Open <a id="fr1">the <span id="fr2">map</span></a> now');
        const output = decodeFreeRichHtml(encoded, '现在打开<a id="fr1">这张<span id="fr2">地图</span></a>');
        expect(readRichTextResponse(plan, output)?.parts).toEqual(['现在打开', 1, '这张', 2, '地图', -2, -1]);
        expect(decodeFreeRichHtml(encoded, '现在打开<id =“fr1”>这张<span id=“fr2”>地图</span></a>')).toBe(output);
        for (const malformed of ['<span id="fr1">错</span>', '<a id="fr8">错</a>',
            '<a href="https://bad.example">错</a>', '<a id="fr1">错</span>', '</a>', '<img src="x">无边界']) {
            const value = decodeFreeRichHtml(encoded, malformed);
            expect(value).not.toMatch(/[<>]/u);
            expect(readRichTextResponse(plan, value)).toBeUndefined();
        }
        for (const raw of ['plain text', '⟪fa1⟫no closing tag', '&lt;span&gt;', '⟪fa1⟫guide⟪/fa1⟫',
            encoded.slice(0, -1), encoded.replace(/⟪[^⟫]+⟫/gu, ''), encoded.replace('⟪fa1⟫', '⟪?⟫'),
            encoded.replaceAll('fr2', 'fr33'), encoded.replaceAll('fr2', 'fr1'), encoded.replace('⟪/fr2⟫', '⟪/fa1⟫'),
            encoded.replace('⟪/fa1⟫', ''), encoded.replace('⟪/fa1⟫', '⟪/fr1⟫')]) {
            expect(isFreeRichText(raw)).toBe(false);
            expect(encodeFreeRichHtml(raw)).toBe(raw);
            expect(decodeFreeRichHtml(raw, raw)).toBe(raw);
            expect(asPlainMarkers(raw)).toBe(raw);
        }
    });

    it('未定位的免费服务链接使用可读原文标签并沿用原地址，不猜位置或显示编号', () => {
        const snap = create('Read <a href="/docs">the manual</a>.');
        const plan = createRichTextTemplate(snap, 'Read the manual.')!;
        const slots = ['阅读', '手册', '。'];
        const draft = recoverRichText(plan, '阅读指南。', slots);
        applyTranslationsToSnapshot(snap, slots, {...draft, showLinkLabels: true});
        expect(snap.clone.textContent).toBe('阅读指南。 · the manual');
        expect(snap.clone.querySelector('a')?.getAttribute('href')).toBe('/docs');
        expect(snap.clone.querySelector('sup')).toBeNull();
    });

    it('收紧链接范围，不改动翻译服务返回的完整句子和 URL 字面标点', () => {
        const source = asFreeRichText('Read ⟪1⟫the guide⟪/1⟫ and ⟪2⟫the library⟪/2⟫.', [{tag: 'a'}, {tag: 'a'}]);
        const pair = decodeFreeRichHtml(source, '请阅读<a id="fr1">指南和</a><a id="fr2">标准库。</a>');
        expect(pair).toBe('请阅读⟪1⟫指南⟪/1⟫和⟪2⟫标准库⟪/2⟫。');
        const acronym = asFreeRichText('See ⟪1⟫POSTGRES⟪/1⟫.', [{tag: 'a'}]);
        expect(decodeFreeRichHtml(acronym, '<a id="fr1">POSTGRES 项目</a>')).toBe('⟪1⟫POSTGRES⟪/1⟫ 项目');
        for (const label of ['Postgres', 'POSTGRESQL', '。', ' ']) {
            expect(decodeFreeRichHtml(acronym, '<a id="fr1">' + label + '</a>')).toBe('⟪1⟫' + label + '⟪/1⟫');
        }
        expect(decodeFreeRichHtml(asFreeRichText('⟪1⟫Why?⟪/1⟫', [{tag: 'a'}]), '<a id="fr1">为什么？</a>')).toBe('⟪1⟫为什么？⟪/1⟫');
    });

    it('排除其他单词包含的前缀后才判断词组唯一性', () => {
        const plan = createRichTextTemplate(create('See <a href="/g">POSTGRES</a>'), 'See POSTGRES')!;
        const text = 'PostgreSQL 起源于 POSTGRES 项目。';
        expect(alignRichText(plan, text, ['阅读', 'POSTGRES'])?.parts).toEqual(['PostgreSQL 起源于 ', 1, 'POSTGRES', -1, ' 项目。']);
        expect(recoverRichText(plan, text + 'POSTGRES', ['阅读', 'POSTGRES']).references).toEqual([1]);
    });

    it('链接随目标语序移动，重挂仍读取新的地址，整段校订优先', () => {
        const html = 'Open <a href="/old"><strong>the map</strong></a> before <em>leaving</em>.';
        const snapshot = create(html);
        const template = createRichTextTemplate(snapshot, 'Open the map before leaving.')!;
        expect(template.marked).toBe('Open 【1】【2】the map【/2】【/1】 before 【3】leaving【/3】.');
        const slots = ['打开', '地图', '之前', '出发', '。'];
        const rich = alignRichText(template, '出发之前，请打开地图。', slots)!;
        const fresh = create(html.replace('/old', '/fresh'));
        const translated = applyTranslationsToSnapshot(fresh, slots, rich);
        expect(translated).toBe('<em>出发</em>之前，请打开<a href="/fresh"><strong>地图</strong></a>。');
        expect(snapshot.clone.querySelector('a')?.getAttribute('href')).toBe('/old');
        expect(applyTranslationsToSnapshot(create(html), ['人工校订', '', '', '', ''], rich)).toBe('人工校订');
        expect(applyTranslationsToSnapshot(create(html.replaceAll('em>', 'i>')), slots, rich)).toContain('<i>出发</i>');
        expect(applyTranslationsToSnapshot(create(html + '<code>XYZ</code>'), slots, rich)).toContain('XYZ');
    });

    it('连在一起的标签先闭合再打开，译文中的 HTML 只能变成文字', () => {
        const snapshot = create('<a href="/a">A</a> and <b>B</b>');
        const template = createRichTextTemplate(snapshot, 'A and B')!;
        const rich = alignRichText(template, '乙甲', ['甲', '和', '乙'])!;
        expect(rich.parts).toEqual([2, '乙', -2, 1, '甲', -1]);
        const text = decodeRichText(template, '【2】<img onerror=1>【/2】【1】甲【/1】')!;
        applyTranslationsToSnapshot(snapshot, ['甲', '和', '乙'], text);
        expect(snapshot.clone.querySelector('img')).toBeNull();
        expect(snapshot.clone.querySelector('b')!.textContent).toBe('<img onerror=1>');
    });

    it('同名、子串、重叠和不完整的词组不能猜测链接位置', () => {
        const snapshot = create('<a href="/a">A</a> and <b>B</b>');
        const template = createRichTextTemplate(snapshot, 'A and B')!;
        for (const text of ['', '【1】X', '甲甲乙', '甲']) expect(alignRichText(template, text, ['甲', '和', '乙'])).toBeUndefined();
        for (const [text, a, b] of [['cat dog', 'at', 'dog'], ['cat dog', 'ca', 'dog'], ['甲乙', '甲乙', '乙'], ['甲乙', '', '乙']]) {
            expect(alignRichText(template, text!, [a!, '和', b!])).toBeUndefined();
        }
        for (const broken of ['【1】甲【/1】', '【1】甲【/1】【1】乙【/1】', '【1】 【/1】【2】乙【/2】',
            '【1】甲【/2】【2】乙【/1】', '【3】甲【/3】', '【2】乙【/2】【1】甲', '【1】甲【2】乙【/1】【/2】',
            '【1】甲【/1】【2】乙【/2】【x】']) expect(decodeRichText(template, broken)).toBeUndefined();
        const nested = createRichTextTemplate(create('<a>Alpha <em>Beta</em></a> Gamma'), 'Alpha Beta Gamma')!;
        expect(alignRichText(nested, 'Alpha Beta Gamma', ['Alpha', 'Beta', 'Gamma'])?.text).toBe('Alpha Beta Gamma');
    });

    it('共用边界只发一个编号，兼容全角编号、空白及括号变体，拒绝伪造标记', () => {
        const plan = createRichTextTemplate(create('See <a href="/g"><b><em>guide</em></b></a> now'), 'See guide now')!;
        expect(compactRichText(plan)).toBe('See ⟪1⟫guide⟪/1⟫ now');
        for (const value of ['请看 《 １ 》 指南《 ／ １ 》 。', '请看<<1>>指南<</1>>。', '请看[1]指南[/1]。']) {
            const rich = readRichTextResponse(plan, value)!;
            expect(rich.parts).toEqual(['请看', 1, 2, 3, '指南', -3, -2, -1, '。']);
            expect(projectRichTextSlots(plan, rich, 3)).toEqual(['请看', '指南', '。']);
        }
        expect(readRichTextResponse(plan, 'Read ⟪1⟫the guide⟪/1⟫ now')?.text).toBe('Read the guide now');
        for (const value of ['⟪2⟫伪造⟪/2⟫', '⟪99⟫未知⟪/99⟫', '⟪1⟫指南⟪/1⟫⟪', '⟪1⟫指南⟪/1⟫《１２３']) {
            expect(readRichTextResponse(plan, value)).toBeUndefined();
        }
    });

    it('兼容服务剥掉括号或只保留闭括号的响应，不把正文数字当作链接标记', () => {
        const plan = createRichTextTemplate(create('Read <a href="/a">A</a> before <a href="/b">B</a>.'), 'Read A before B.')!;
        for (const value of ['在下载2应用程序/2之前，请阅读1指南/1。', '在下载⟪2⟫应用程序⟫之前，请阅读⟪1⟫指南⟫。']) {
            expect(readRichTextResponse(plan, value)?.parts).toEqual(['在下载', 2, '应用程序', -2, '之前，请阅读', 1, '指南', -1, '。']);
        }
        for (const value of ['先看1指南/1和2示例/1', '版本2026有1指南/1和2示例/2', '先看1指南/1', '看⟪1⟫指南⟫和⟪1⟫示例⟫']) {
            expect(readRichTextResponse(plan, value)).toBeUndefined();
        }
        const numeric = createRichTextTemplate(create('<a>A</a> in 2026 <b>B</b>'), 'A in 2026 B')!;
        expect(readRichTextResponse(numeric, '先看1指南/1和2示例/2')).toBeUndefined();
    });

    it('优先找回仍在正文的缩写、路径、残存的完整标签，不能使用重复、缺失或不匹配的提示', () => {
        const plan = createRichTextTemplate(create('Read <a href="/a">ACID</a> in <a href="/b">the docs</a>.'), 'Read ACID in the docs.')!;
        const originals = ['Read', 'ACID', 'in', 'the docs', '.'];
        const slots = ['阅读', '酸', '在', '官方文件', '。'];
        const text = '从官方文档了解 ACID。';
        const partial = '从⟪2⟫官方文档⟪/2⟫了解 ACID⟪/1⟫。';
        expect(recoverRichText(plan, text, slots, originals, partial).parts)
            .toEqual(['从', 2, '官方文档', -2, '了解 ', 1, 'ACID', -1, '。']);
        for (const damaged of [partial + partial, partial.replace('官方文档', '错误标签'), '⟪2⟫官方文档']) {
            expect(recoverRichText(plan, text, slots, originals, damaged).references).toEqual([2]);
        }
        expect(recoverRichText(plan, 'ACID 与 ACID', slots, originals).references).toEqual([1, 2]);
        expect(recoverRichText(plan, '请参阅 Docs/Install', slots, ['Read', 'A', 'in', 'Docs/Install', '.']).references).toEqual([1]);
    });

    it('局部匹配保留同一标签上的强调和链接，找不到的另一个词组独立回退', () => {
        const snap = create('<a href="/guide"><strong>the guide</strong></a> and <a href="/map">the map</a>');
        const plan = createRichTextTemplate(snap, 'the guide and the map')!;
        const rich = recoverRichText(plan, '阅读指南并查看路线图。', ['指南', '和', '地图']);
        expect(rich.parts).toEqual(['阅读', 1, 2, '指南', -2, -1, '并查看路线图。']);
        expect(rich.references).toEqual([3]);
    });

    it('按结构提取单槽链接，跳过空白，超出原文槽位或仅首槽有值时不能直接重放', () => {
        const pair = createRichTextTemplate(create('<a href="/a">A</a><b>B</b>'), 'AB')!;
        const rich = readRichTextResponse(pair, '⟪1⟫First⟪/1⟫ ⟪2⟫Second⟪/2⟫')!;
        expect(projectRichTextSlots(pair, rich, 2)).toEqual(['First', 'Second']);
        const expanded = readRichTextResponse(pair, '⟪1⟫甲⟪/1⟫，⟪2⟫乙⟪/2⟫。')!;
        expect(projectRichTextSlots(pair, expanded, 2)).toBeUndefined();
        expect([...extractRichTextLabels(pair, expanded)]).toEqual([[0, '甲'], [1, '乙']]);
        const long = createRichTextTemplate(create('<a href="/a">A <span>B</span></a>'), 'A B')!;
        const merged = readRichTextResponse(long, '⟪1⟫合并⟪/1⟫')!;
        expect(projectRichTextSlots(long, merged, 2)).toBeUndefined();
        expect(extractRichTextLabels(long, merged).size).toBe(0);
        const suffix = readRichTextResponse(long, '⟪1⟫合并⟪/1⟫以后')!;
        expect(projectRichTextSlots(long, suffix, 2)).toBeUndefined();
    });

    it('唯一匹配容忍全角英数和中英文空格差异，保留原译文，不能误配同名或拆开英文单词', () => {
        const plan = createRichTextTemplate(create('See <a href="/a">manual</a>'), 'See manual')!;
        const phrase = 'Ｐｙｔｈｏｎ ３入 门';
        const whole = '📚 参考' + phrase + '。';
        const slots = ['参考', 'python 3 入门'];
        expect(alignRichText(plan, whole, slots)?.parts).toEqual(['📚 参考', 1, phrase, -1, '。']);
        expect(recoverRichText(plan, whole, slots).references).toEqual([]);
        expect(alignRichText(plan, '打开 Web   API', ['打开', 'web api'])?.text).toBe('打开 Web   API');
        expect(alignRichText(plan, '打开 webapi', ['打开', 'web api'])).toBeUndefined();
        expect(recoverRichText(plan, 'API 和 ＡＰＩ', ['参考', 'api']).references).toEqual([1]);
    });

    it('同名时保留完整语序和引用，确定的链接随译文移动，悬停引用显示原标签', () => {
        const snap = create('<a href="/a">one</a> <em>two</em> <a href="/three">three</a> <a href="/four">four</a>');
        const template = createRichTextTemplate(snap, 'one two three four')!;
        const slots = ['甲', '乙', '丙', '丁'];
        const rich = recoverRichText(template, '丙在乙之前，甲和甲同名。', slots);
        const html = applyTranslationsToSnapshot(snap, slots, rich);
        expect(html).toContain('<a href="/three">丙</a>在<em>乙</em>之前，甲和甲同名。');
        expect(snap.clone.querySelector('sup a')?.getAttribute('title')).toBe('one');
        expect(snap.clone.querySelector('sup a')?.getAttribute('href')).toBe('/a');
        expect(snap.clone.querySelectorAll('sup')[1]?.textContent).toBe('[2]');
        // 重挂时链接的文字可能刚刚被应用框架替换为空白，仍保留原有的可访问标题。
        const blank = create('<a title="Guide" href="/x">one</a> and <a href="/y">two</a>');
        const plan = createRichTextTemplate(blank, 'one and two')!;
        const draft = recoverRichText(plan, '没有匹配词组。', ['甲', '和', '乙']);
        blank.slots[0]!.node.data = ' ';
        applyTranslationsToSnapshot(blank, ['甲', '和', '乙'], draft);
        expect(blank.clone.querySelector('a')?.getAttribute('title')).toBe('Guide');
    });

    it('对齐不确定时不复制无目标锚点，重叠强调与链接优先保留链接', () => {
        const snap = create('<a href="/guide"><strong>guide</strong></a> <a>documentation</a>');
        const template = createRichTextTemplate(snap, 'guide documentation')!;
        const slots = ['指南', '文档'];
        const rich = recoverRichText(template, '参考指南', slots);
        expect(applyTranslationsToSnapshot(snap, slots, rich)).toBe('参考<a href="/guide"><strong>指南</strong></a>');
        const nested = create('<a href="/guide">guide</a> <strong>documentation</strong>');
        const plan = createRichTextTemplate(nested, 'guide documentation')!;
        expect(recoverRichText(plan, '参考指南', ['指南', '参考指南']).parts).toEqual(['参考', 1, '指南', -1]);
        const both = create('<a href="/a">A</a> <a href="/b">B</a>');
        const duplicate = createRichTextTemplate(both, 'A B')!;
        expect(recoverRichText(duplicate, '相同', ['相同', '相同']).references).toEqual([1, 2]);
        expect(alignRichText(duplicate, 'A B', ['A', 'B'])?.text).toBe('A B');
    });

    it('不可可靠对齐或超过限制时只用已有的本地骨架', () => {
        const sample = create('<em>Hello</em> there');
        for (const source of ['Hi there', 'Hello there!', 'Extra Hello there', 'Hello\nthere', '【1】', 'X'.repeat(4001)]) {
            expect(createRichTextTemplate(sample, source)).toBeUndefined();
        }
        for (const marker of ['[1]', '⟪1⟫', '《／１》', '<<1>>']) {
            expect(createRichTextTemplate(create('<em>Hello</em> ' + marker), 'Hello ' + marker)).toBeUndefined();
        }
        expect(createRichTextTemplate(create('<span>Hello</span> there'), 'Hello there')).toBeUndefined();
        expect(createRichTextTemplate(create('<em>Hello</em><br>there'), 'Hello there')).toBeUndefined();
        expect(createRichTextTemplate(create('<em>X</em>'.repeat(33)), 'X'.repeat(33))).toBeUndefined();
        expect(createRichTextTemplate(create('<em>X</em>'.repeat(81)), 'X'.repeat(81))).toBeUndefined();
        expect(createRichTextTemplate(create('<em>'.repeat(25) + 'A' + '</em>'.repeat(25) + 'B'), 'AB')).toBeUndefined();
    });
});

describe('双语快照展示保护', () => {
    it('invalidates an earlier partial engagement owner when its missing action is mounted', () => {
        const {document} = page('');
        vi.stubGlobal('location', {href: 'https://x.com/NASA/status/1571977394151383042'});
        document.body.innerHTML = `<main><article><div id="engagement" style="display:block">
            <div data-engagement-action="retweet"><button><span>1万</span></button></div>
            <div data-engagement-action="like"><button><span>2.2万</span></button></div>
            <div><div data-engagement-action="bookmark"><button><span>430</span></button></div></div>
        </div></article></main>`;
        const core = createTranslationCore({url: new URL('https://x.com/NASA/status/1571977394151383042')});
        const bar = document.getElementById('engagement') as HTMLElement;
        const candidate = core.discover(document).find(item => item.element === bar || bar.contains(item.element));
        expect(candidate).toBeDefined();
        const owner = candidate!.element as HTMLElement;
        const {state} = commitBilingual(owner, core);
        expect(isTranslationStateCandidateCurrent(owner, state)).toBe(true);
        const reply = document.createElement('div');
        reply.setAttribute('data-engagement-action', 'reply');
        reply.innerHTML = '<a href="/compose/post"><span>318</span></a>';
        bar.insertBefore(reply, bar.firstChild);
        expect(isTranslationStateCandidateCurrent(owner, state)).toBe(false);
        expect(restoreTranslation(owner)).toBe(true);
        expect(bar.contains(reply)).toBe(true);
        expect(bar.querySelector('.fluent-read-bilingual-content')).toBeNull();
        expect(bar.textContent).toContain('318');
    });

    it('preserves the X engagement bar while translating and restoring neighboring post prose', () => {
        const {document} = page('');
        document.body.innerHTML = `<main><article id="post">
            <div id="body" data-testid="tweetText">The Moon shines above our planet.</div>
            <p id="nearby">The neighboring explanation remains readable.</p>
            <div id="engagement">
                <div data-engagement-action="reply"><a id="reply" href="/compose/post"><span>318</span></a></div>
                <div data-engagement-action="retweet"><button><span>1万</span></button></div>
                <div data-engagement-action="like"><button><span>2.2万</span></button></div>
                <div><div data-engagement-action="bookmark"><button><span>430</span></button></div></div>
            </div>
        </article></main>`;
        const core = createTranslationCore({url: new URL('https://x.com/NASA/status/1571977394151383042')});
        const bar = document.getElementById('engagement')!;
        const reply = document.getElementById('reply')!;
        let original = document.body.innerHTML;
        let originalBar = bar.outerHTML;
        const originalText = reply.firstChild!.firstChild!;
        const likeCount = bar.querySelector('[data-engagement-action="like"] span')!.firstChild as Text;
        for (let cycle = 0; cycle < 2; cycle += 1) {
            const candidates = core.discover(document);
            expect(candidates.some(candidate => candidate.element === bar || bar.contains(candidate.element))).toBe(false);
            const rendered: HTMLElement[] = [];
            const payloads: string[] = [];
            for (const candidate of candidates) {
                const materialized = materializeCandidate(candidate, false)!;
                const {sources} = commitBilingual(materialized.node, core, materialized.synthetic);
                rendered.push(materialized.node);
                payloads.push(...sources);
            }
            expect(payloads.join(' ')).toContain('The Moon shines above our planet.');
            expect(payloads.join(' ')).toContain('The neighboring explanation remains readable.');
            expect(payloads.join(' ')).not.toMatch(/318|1万|2\.[23]万|430/u);
            if (cycle === 0) {
                likeCount.data = '2.3万';
                original = original.replace('2.2万', '2.3万');
                originalBar = originalBar.replace('2.2万', '2.3万');
            }
            expect(bar.outerHTML).toBe(originalBar);
            expect(bar.querySelector('[data-engagement-action="like"] span')!.firstChild).toBe(likeCount);
            expect(reply.firstChild!.firstChild).toBe(originalText);
            for (const owner of rendered.reverse()) expect(restoreTranslation(owner)).toBe(true);
            expect(document.body.innerHTML).toBe(original);
            expect(reply.firstChild!.firstChild).toBe(originalText);
        }
    });

    it('omits GitHub pull-list author metadata from an ancestor translation without changing the original', () => {
        const {document} = page('');
        document.body.innerHTML = `<main><ul data-listview-component="items-list"><li>
            <h3><a id="title" data-testid="listitem-title-link" href="/owner/repo/pull/100">A readable pull request title</a></h3>
            <div id="description" class="container__W45oI6 description__mZjLFE"><span><span>#100</span></span>
                <span id="metadata" data-testid="timestamp-container"><span aria-hidden="true">·</span>
                    <a id="author" data-testid="author-filter-link" href="/owner/repo/pulls?author=ExampleUser">ExampleUser</a>
                    <span> opened </span><relative-time id="time">Oct 27, 2026</relative-time>
                </span><span id="association" data-testid="comment-author-association">Member</span>
                <span><button data-testid="checks-status-badge-button">1/1</button></span>
            </div>
        </li></ul></main>`;
        const core = createTranslationCore({url: new URL('https://github.com/owner/repo/pulls')});
        const title = document.querySelector<HTMLElement>('#title')!;
        const owner = document.querySelector<HTMLElement>('#description')!;
        const metadata = document.querySelector<HTMLElement>('#metadata')!;
        const author = document.querySelector<HTMLElement>('#author')!;
        const time = document.querySelector<HTMLElement>('#time')!;
        const authorText = author.firstChild!, timeText = time.firstChild!;
        const original = owner.innerHTML, originalMetadata = metadata.outerHTML;
        expect(core.shouldOmitFromTranslation(metadata)).toBe(true);
        expect(core.shouldStayOriginal(metadata)).toBe(true);
        expect(core.shouldOmitFromTranslation(title)).toBe(false);
        expect(core.resolve(title.firstChild)).toMatchObject({element: title, adapterId: 'github'});

        for (let cycle = 0; cycle < 2; cycle += 1) {
            const {wrapper, sources} = commitBilingual(owner, core);
            expect(sources.join(' ')).not.toContain('ExampleUser');
            expect(sources.join(' ')).not.toContain('Oct 27, 2026');
            expect(sources.join(' ')).toContain('Member');
            expect(wrapper.textContent).toContain('译:Member');
            expect(wrapper.querySelector('[data-testid="timestamp-container"]')).toBeNull();
            expect(wrapper.textContent).not.toContain('ExampleUser');
            expect(metadata.outerHTML).toBe(originalMetadata);
            expect(author.firstChild).toBe(authorText);
            expect(time.firstChild).toBe(timeText);
            expect(author.getAttribute('href')).toBe('/owner/repo/pulls?author=ExampleUser');
            expect(restoreTranslation(owner)).toBe(true);
            expect(owner.innerHTML).toBe(original);
            expect(author.firstChild).toBe(authorText);
            expect(time.firstChild).toBe(timeText);
        }
    });

    it.each(['slot="comment"', 'id="t1_nested-comment-rtjson-content"'])(
        'Reddit %s 表格内分段翻译和恢复保持原始结构、链接及代码', (marker) => {
            const {document} = page('');
            document.body.innerHTML = `<main><shreddit-comment><div ${marker}><table><thead><tr>
                <th><p id="heading-one">The first readable heading.</p><p id="heading-two">The second readable heading.</p></th></tr></thead>
                <tbody><tr><td id="mixed">A readable introduction with <a id="link" href="/guide">the original guide</a> and <code id="code">KEEP_CODE</code>.
                <p id="first">The first paragraph has its own context.</p><p id="second">The second paragraph has its own context.</p>
                A closing sentence with <strong>important details</strong>.</td></tr>
                <tr><td><ul><li><p id="list-one">The first list paragraph remains readable.</p><p id="list-two">The second list paragraph remains readable.</p></li></ul>
                <blockquote><p id="quote-one">The first quoted paragraph remains readable.</p><p id="quote-two">The second quoted paragraph remains readable.</p></blockquote></td></tr>
                <tr><td id="plain">A plain cell with an independent explanation.</td></tr><tr><td><p id="single">A single paragraph keeps its complete source.</p></td></tr></tbody></table>
                <div contenteditable="true" id="editor"><p>A private draft stays original.</p></div></div></shreddit-comment></main>`;
            const core = createTranslationCore({url: new URL('https://www.reddit.com/r/example/comments/123/topic/')});
            const original = document.body.innerHTML;
            const originals: Array<{node: ChildNode; value: string | null}> = [];
            const walker = document.createTreeWalker(document.body, 4 /* NodeFilter.SHOW_TEXT */);
            while (walker.nextNode()) originals.push({node: walker.currentNode as ChildNode, value: walker.currentNode.nodeValue});
            const link = document.getElementById('link')!, code = document.getElementById('code')!;
            const expected = ['heading-one', 'heading-two', 'first', 'second', 'list-one', 'list-two',
                'quote-one', 'quote-two', 'plain', 'single'];
            for (let cycle = 0; cycle < 2; cycle += 1) {
                const candidates = core.discover(document);
                expect(candidates.filter(candidate => candidate.element.id === 'mixed' && candidate.nodes)).toHaveLength(2);
                for (const id of expected) expect(candidates.filter(candidate => candidate.element.id === id), id).toHaveLength(1);
                const active: HTMLElement[] = [];
                for (const candidate of candidates) {
                    const materialized = materializeCandidate(candidate, false)!;
                    expect(materialized).not.toBeNull();
                    const {wrapper, sources} = commitBilingual(materialized.node, core, materialized.synthetic);
                    active.push(materialized.node);
                    expect(sources.join(' ')).not.toContain('KEEP_CODE');
                    expect(wrapper.querySelector('[contenteditable]')).toBeNull();
                }
                expect(document.querySelectorAll('.fluent-read-bilingual-content')).toHaveLength(12);
                expect(document.getElementById('link')).toBe(link);
                expect(document.getElementById('code')).toBe(code);
                expect(link.getAttribute('href')).toBe('/guide');
                expect(code.textContent).toBe('KEEP_CODE');
                expect(document.querySelector('#editor .fluent-read-bilingual-content')).toBeNull();
                for (const id of expected) expect(document.querySelectorAll(`#${id} .fluent-read-bilingual-content`), id).toHaveLength(1);
                for (const owner of active.reverse()) expect(restoreTranslation(owner)).toBe(true);
                expect(document.body.innerHTML).toBe(original);
                expect(originals.every(entry => entry.node.isConnected && entry.node.nodeValue === entry.value)).toBe(true);
            }
        },
    );

    it.each(['slot="comment"', 'id="t1_wrapped-comment-rtjson-content"'])(
        'Reddit %s 的嵌套 DIV 正文两次翻译恢复保留所有文字与控件', (marker) => {
            const {document} = page('');
            document.body.innerHTML = `<main><shreddit-comment><div ${marker}><table><tbody><tr><td id="mixed">An opening explanation with <a id="wrapped-link" href="/guide">the original guide</a>.
                <div id="outer">The outer introduction provides useful background.
                    <div id="inner">The nested explanation keeps <code id="wrapped-code">DO_NOT_TRANSLATE</code> safe.</div>
                    <p id="inside">An inner paragraph remains independently readable.</p>
                    The outer conclusion remains readable.
                    <button id="wrapped-button"><div>A protected action remains unchanged.</div></button>
                    <div contenteditable="true" id="wrapped-editor"><p>A protected draft remains unchanged.</p></div>
                </div>
                <p id="peer">A peer paragraph remains independently readable.</p>
                A final explanation follows the paragraph.</td></tr></tbody></table></div></shreddit-comment></main>`;
            const core = createTranslationCore({url: new URL('https://www.reddit.com/r/example/comments/123/topic/')});
            const before = document.body.innerHTML;
            const ids = ['mixed', 'outer', 'inner', 'inside', 'peer', 'wrapped-link', 'wrapped-code', 'wrapped-button', 'wrapped-editor'];
            const nodes = ids.map(id => ({id, node: document.getElementById(id)!}));
            const protectedNodes = ['wrapped-code', 'wrapped-button', 'wrapped-editor'].map(id => ({node: document.getElementById(id)!, html: document.getElementById(id)!.outerHTML}));
            const originals: Array<{node: ChildNode; value: string | null}> = [];
            const walker = document.createTreeWalker(document.body, 4 /* NodeFilter.SHOW_TEXT */);
            while (walker.nextNode()) originals.push({node: walker.currentNode as ChildNode, value: walker.currentNode.nodeValue});
            for (let cycle = 0; cycle < 2; cycle += 1) {
                const candidates = core.discover(document);
                expect(candidates).toHaveLength(7);
                const owners: HTMLElement[] = [], sources: string[] = [];
                for (const candidate of candidates) {
                    const materialized = materializeCandidate(candidate, false)!;
                    expect(materialized).not.toBeNull();
                    const result = commitBilingual(materialized.node, core, materialized.synthetic);
                    owners.push(materialized.node);
                    sources.push(result.sources.join(' '));
                }
                for (const expected of ['An opening explanation', 'the original guide', 'The outer introduction', 'The nested explanation',
                    'An inner paragraph', 'The outer conclusion', 'A peer paragraph', 'A final explanation']) {
                    expect(sources.filter(source => source.includes(expected)), expected).toHaveLength(1);
                }
                expect(sources.join(' ')).not.toMatch(/DO_NOT_TRANSLATE|A protected action|A protected draft/);
                expect(document.querySelectorAll('.fluent-read-bilingual-content')).toHaveLength(7);
                expect(nodes.every(({id, node}) => document.getElementById(id) === node)).toBe(true);
                expect(protectedNodes.every(({node, html}) => node.outerHTML === html)).toBe(true);
                expect(document.querySelector('#wrapped-editor .fluent-read-bilingual-content')).toBeNull();
                expect(document.querySelector('#wrapped-button .fluent-read-bilingual-content')).toBeNull();
                for (const owner of owners.reverse()) expect(restoreTranslation(owner)).toBe(true);
                expect(document.body.innerHTML).toBe(before);
                expect(originals.every(entry => entry.node.isConnected && entry.node.nodeValue === entry.value)).toBe(true);
            }
        },
    );

    it('只迁移本地链接的安全打开方式、缩写和文字强调，不复制脚本或布局', () => {
        const {owner} = page('<a href="https://example.org/guide" target="_blank" onclick="bad()" id="x" rel="opener">' +
            '<strong>Read</strong> <em>quickly</em></a> <abbr title="Cascading Style Sheets">CSS</abbr> ' +
            '<span dir="rtl" style="font-weight:700;font-style:italic;position:fixed">Guide text</span> ' +
            '<a target="_blank" href="javascript:bad()">Unsafe example</a>');
        const initial = owner.innerHTML;
        const {wrapper} = commitBilingual(owner);
        const link = wrapper.querySelector('a')!;
        expect(link.getAttribute('target')).toBe('_blank');
        expect(link.getAttribute('rel')).toBe('noopener noreferrer');
        expect(link.querySelector('strong')).not.toBeNull();
        expect(link.querySelector('em')).not.toBeNull();
        expect(wrapper.querySelector('abbr')?.getAttribute('title')).toBe('Cascading Style Sheets');
        expect(wrapper.querySelector('[dir="rtl"]')?.getAttribute('style')).toContain('700');
        expect(wrapper.querySelector('[id], [onclick], [style*="fixed"]')).toBeNull();
        expect(wrapper.querySelectorAll('a[target]')).toHaveLength(1);
        expect(restoreTranslation(owner)).toBe(true);
        expect(owner.innerHTML).toBe(initial);
    });

    it.each(['del', 's'])('%s 删除语义保留在最终译文中，两轮翻译恢复不改宿主节点或安全边界', (tag) => {
        const {owner} = page(`Was <${tag} id="deleted" class="host-deletion" onclick="unsafe()">ten</${tag}> ` +
            'now <strong id="replacement">eight</strong>. <code id="source-code">const value = 10;</code> ' +
            '<a id="source-link" href="https://example.org/guide" title="Guide">Read the guide</a> ' +
            '<a id="unsafe-link" href="javascript:unsafe()">Read the warning</a>');
        const sourceHTML = owner.innerHTML;
        const sourceChildren = [...owner.childNodes];
        const deleted = owner.querySelector<HTMLElement>('#deleted')!;
        const deletedText = deleted.firstChild;
        const replacement = owner.querySelector('#replacement')!;
        const link = owner.querySelector<HTMLAnchorElement>('#source-link')!;
        const linkText = link.firstChild;
        const code = owner.querySelector('#source-code')!;
        const codeText = code.firstChild;
        const originalDeletedHTML = deleted.outerHTML;
        let previousWrapper: HTMLElement | undefined;

        for (let cycle = 0; cycle < 2; cycle += 1) {
            const {wrapper, sources, snapshot} = commitBilingual(owner);
            const translatedDeleted = wrapper.querySelector(tag)!;
            expect(translatedDeleted, '最终 wrapper 必须保留删除语义，而不只是快照含有标签').not.toBeNull();
            expect(translatedDeleted.textContent).toBe('译:ten');
            expect(snapshot.clone.querySelector(tag)?.textContent).toBe('译:ten');
            expect(wrapper.querySelector('strong')?.textContent).toBe('译:eight');
            expect(translatedDeleted.hasAttribute('id')).toBe(false);
            expect(translatedDeleted.hasAttribute('class')).toBe(false);
            expect(wrapper.querySelector('[onclick]')).toBeNull();
            expect(wrapper.querySelector('a')?.getAttribute('href')).toBe('https://example.org/guide');
            expect(wrapper.querySelector('a')?.getAttribute('title')).toBe('Guide');
            expect(wrapper.querySelectorAll('a')[1]?.hasAttribute('href')).toBe(false);
            expect(sources).not.toContain('const value = 10;');
            expect(wrapper.querySelector('code')?.textContent).toBe('const value = 10;');
            expect(wrapper).not.toBe(previousWrapper);
            expect(owner.querySelector('#deleted')).toBe(deleted);
            expect(deleted.firstChild).toBe(deletedText);
            expect(deleted.outerHTML).toBe(originalDeletedHTML);
            expect(owner.querySelector('#replacement')).toBe(replacement);
            expect(owner.querySelector('#source-link')).toBe(link);
            expect(link.firstChild).toBe(linkText);
            expect(owner.querySelector('#source-code')).toBe(code);
            expect(code.firstChild).toBe(codeText);

            expect(restoreTranslation(owner)).toBe(true);
            expect(getTranslationState(owner)).toBeUndefined();
            expect(owner.innerHTML).toBe(sourceHTML);
            expect([...owner.childNodes]).toEqual(sourceChildren);
            sourceChildren.forEach((node, index) => expect(owner.childNodes[index]).toBe(node));
            expect(wrapper.isConnected).toBe(false);
            previousWrapper = wrapper;
        }
    });

    it.each(['del', 's'])('服务 HTML 的 %s 仅保留删除语义，不放行属性、脚本或危险链接', (tag) => {
        const {owner} = page('Original source remains unchanged.');
        const sourceHTML = owner.innerHTML;
        vi.stubGlobal('DOMParser', class FixtureDOMParser {
            parseFromString(source: string) {
                return parseHTML(`<html><body>${source}</body></html>`).document;
            }
        });
        const wrapper = appendBilingualTranslation(owner,
            `<${tag} onclick="unsafe()" class="host" style="position:fixed" cite="javascript:unsafe()" datetime="2026-10-26">` +
            `<a href="javascript:unsafe()">已撤回的建议</a><script>unsafe()</script></${tag}>`);
        const deleted = wrapper.querySelector(tag)!;
        expect(deleted.textContent).toBe('已撤回的建议');
        expect([...deleted.attributes]).toEqual([]);
        expect(deleted.querySelector('a')?.hasAttribute('href')).toBe(false);
        expect(wrapper.querySelector('script')).toBeNull();
        wrapper.remove();
        expect(owner.innerHTML).toBe(sourceHTML);
    });

    it.each([
        ['inline RGB', '<a href="https://example.org/guide" style="color:rgb(220, 38, 38)"><span>@steipete</span></a>', 'rgb(220, 38, 38)'],
        ['class', '<a href="https://example.org/guide" class="host-link"><span>@steipete</span></a>', 'rgb(31, 111, 235)'],
        ['inherited', '<span class="host-accent"><a href="https://example.org/guide"><span>@steipete</span></a></span>', 'rgb(22, 163, 74)'],
    ])('%s 链接按实时颜色保留嵌套文本，两轮翻译与恢复均不修改宿主', (_kind, markup, color) => {
        let sourceLink: HTMLAnchorElement | undefined;
        const {owner} = page(markup, element => element === sourceLink ? color : '');
        sourceLink = owner.querySelector<HTMLAnchorElement>('a')!;
        const originalHTML = owner.innerHTML;
        const originalChildren = [...owner.childNodes];
        const originalLinkText = sourceLink.firstChild;
        for (let cycle = 0; cycle < 2; cycle += 1) {
            const {wrapper} = commitBilingual(owner);
            const translatedLink = wrapper.querySelector<HTMLAnchorElement>('a')!;
            expect(translatedLink.style.color).toBe(color);
            expect(translatedLink.querySelector('span')?.textContent).toBe('@steipete');
            expect(translatedLink.getAttribute('href')).toBe('https://example.org/guide');
            expect(translatedLink.hasAttribute('class')).toBe(false);
            expect(restoreTranslation(owner)).toBe(true);
            expect(owner.innerHTML).toBe(originalHTML);
            expect([...owner.childNodes]).toEqual(originalChildren);
            expect(owner.querySelector('a')).toBe(sourceLink);
            expect(sourceLink.firstChild).toBe(originalLinkText);
        }
    });

    it.each(['unavailable', 'throws'] as const)('computed style %s 时保留来源链接的 inline color', (mode) => {
        const {owner, window} = page('<a href="https://example.org/guide" style="color:rgb(220, 38, 38)">@steipete</a>');
        Object.defineProperty(window, 'getComputedStyle', {
            configurable: true,
            value: mode === 'unavailable' ? undefined : () => {throw new Error('Style unavailable');},
        });
        const {wrapper} = commitBilingual(owner);
        expect(wrapper.querySelector<HTMLAnchorElement>('a')?.style.color).toBe('rgb(220, 38, 38)');
        expect(restoreTranslation(owner)).toBe(true);
    });

    it.each([true, false])('仅本地骨架放行链接 color，sourceSkeleton=%s 仍拒绝其他样式、class、事件和危险链接', (sourceSkeleton) => {
        const markup = '<a href="https://example.org/guide" title="Guide" class="host-link" onclick="alert(1)" ' +
            'style="color:rgb(220, 38, 38);background:red;position:fixed"><span class="host-text" style="color:blue">@steipete</span></a> ' +
            '<a href="javascript:alert(1)" style="color:rgb(220, 38, 38)">@unsafe</a>';
        const {owner} = page(markup);
        vi.stubGlobal('DOMParser', class FixtureDOMParser {
            parseFromString(source: string) {
                return parseHTML(`<html><body>${source}</body></html>`).document;
            }
        });
        const snapshot = createTranslationSourceSnapshot(owner);
        const html = applyTranslationsToSnapshot(snapshot, snapshot.slots.map(slot => `译:${slot.source}`));
        const wrapper = appendBilingualTranslation(owner, sourceSkeleton ? html : markup,
            sourceSkeleton ? {sourceSkeleton: snapshot.clone} : {});
        const [safeLink, unsafeLink] = [...wrapper.querySelectorAll<HTMLAnchorElement>('a')];
        expect(safeLink!.getAttribute('href')).toBe('https://example.org/guide');
        expect(safeLink!.getAttribute('title')).toBe('Guide');
        expect(safeLink!.style.color || '').toBe(sourceSkeleton ? 'rgb(220, 38, 38)' : '');
        expect(safeLink!.style.background || '').toBe('');
        expect(safeLink!.style.position || '').toBe('');
        expect(wrapper.querySelector('[class], [onclick]')).toBeNull();
        expect(safeLink!.querySelector('span')?.hasAttribute('style')).toBe(false);
        expect(unsafeLink!.hasAttribute('href')).toBe(false);
    });

    it.each([
        '<span hidden>EXCLUDED_SOURCE</span>',
        '<span inert>EXCLUDED_SOURCE</span>',
        '<span aria-hidden="true">EXCLUDED_SOURCE</span>',
        '<span class="sr-only">EXCLUDED_SOURCE</span>',
        '<span class="visually-hidden">EXCLUDED_SOURCE</span>',
        '<span style="display:none">EXCLUDED_SOURCE</span>',
        '<span style="visibility:hidden">EXCLUDED_SOURCE</span>',
        '<span style="visibility:collapse">EXCLUDED_SOURCE</span>',
        '<span translate="no" hidden>EXCLUDED_SOURCE</span>',
        '<span contenteditable="true">EXCLUDED_SOURCE</span>',
        '<span contenteditable="plaintext-only">EXCLUDED_SOURCE</span>',
        '<span contenteditable>EXCLUDED_SOURCE</span>',
        '<span translate="no" contenteditable="true">EXCLUDED_SOURCE</span>',
        '<textarea>EXCLUDED_SOURCE</textarea>',
        '<select><option>EXCLUDED_SOURCE</option></select>',
        '<canvas>EXCLUDED_SOURCE</canvas>',
        '<video>EXCLUDED_SOURCE</video>',
        '<svg><text>EXCLUDED_SOURCE</text></svg>',
        '<noscript>EXCLUDED_SOURCE</noscript>',
    ])('省略 %s 的双语副本，保留原节点与恢复后的结构', (markup) => {
        const {owner} = page(markup);
        const originalHTML = owner.innerHTML;
        const originalChildren = Array.from(owner.childNodes);
        for (let cycle = 0; cycle < 2; cycle += 1) {
            const snapshot = createTranslationSourceSnapshot(owner);
            expect(snapshot.slots.map(slot => slot.source).join(' ')).not.toContain('EXCLUDED_SOURCE');
            const html = applyTranslationsToSnapshot(snapshot, snapshot.slots.map(slot => `译:${slot.source}`));
            const wrapper = appendBilingualTranslation(owner, html, {sourceSkeleton: snapshot.clone});
            expect(wrapper.textContent).toContain('译:Read this explanation');
            expect(wrapper.textContent).not.toContain('EXCLUDED_SOURCE');
            wrapper.remove();
            expect(owner.innerHTML).toBe(originalHTML);
            expect(Array.from(owner.childNodes)).toEqual(originalChildren);
        }
    });

    it('保留可见代码、禁译术语、contenteditable=false 和安全链接，不在宿主上复制事件', () => {
        const {owner} = page('<code>npm install</code> <span translate="no">OpenAI</span> <span contenteditable="false">A readable note</span> <a href="https://example.org/guide">the guide</a>');
        const anchor = owner.querySelector('a')!;
        const clicked = vi.fn();
        anchor.addEventListener('click', clicked);
        const snapshot = createTranslationSourceSnapshot(owner);
        expect(snapshot.slots.map(slot => slot.source)).toContain('A readable note');
        expect(snapshot.slots.map(slot => slot.source)).not.toContain('npm install');
        expect(snapshot.slots.map(slot => slot.source)).not.toContain('OpenAI');
        const html = applyTranslationsToSnapshot(snapshot, snapshot.slots.map(slot => `译:${slot.source}`));
        const wrapper = appendBilingualTranslation(owner, html, {sourceSkeleton: snapshot.clone});
        expect(wrapper.querySelector('code')?.textContent).toBe('npm install');
        expect(wrapper.textContent).toContain('OpenAI');
        expect(wrapper.textContent).toContain('译:A readable note');
        expect(wrapper.querySelector('a')?.getAttribute('href')).toBe('https://example.org/guide');
        wrapper.remove();
        expect(owner.querySelector('a')).toBe(anchor);
        anchor.dispatchEvent(new owner.ownerDocument.defaultView!.Event('click'));
        expect(clicked).toHaveBeenCalledOnce();
    });

    it('只翻译可读链接标题与周围正文，纯网址和域名保持原链接', () => {
        const {owner} = page('<a href="http://www.tubesnow.com/">http://www.tubesnow.com/</a> <a href="https://pub.dev/publishers/dash-overflow.net">dash-overflow.net</a> <a href="/guide">the guide</a>');
        const originalLinks = [...owner.querySelectorAll('a')];
        const snapshot = createTranslationSourceSnapshot(owner);
        const sources = snapshot.slots.map(slot => slot.source);
        expect(sources).toContain('Read this explanation');
        expect(sources).toContain('the guide');
        expect(sources).not.toContain('http://www.tubesnow.com/');
        expect(sources).not.toContain('dash-overflow.net');
        expect(collectLiveTranslationTextSlots(owner).map(slot => slot.source)).toEqual(sources);

        const html = applyTranslationsToSnapshot(snapshot, sources.map(source => `译:${source}`));
        const wrapper = appendBilingualTranslation(owner, html, {sourceSkeleton: snapshot.clone});
        expect([...wrapper.querySelectorAll('a')].map(link => link.textContent)).toEqual([
            'http://www.tubesnow.com/', 'dash-overflow.net', '译:the guide',
        ]);
        wrapper.remove();
        expect([...owner.querySelectorAll('a')]).toEqual(originalLinks);
    });

    it('依据实时隐藏状态重建副本，不因禁译祖先或已克隆的属性丢失漏出文字', () => {
        const {owner} = page('<span translate="no"><span id="changing">CURRENT_LITERAL</span></span>');
        const changing = owner.querySelector<HTMLElement>('#changing')!;
        expect(createTranslationSourceSnapshot(owner).clone.textContent).toContain('CURRENT_LITERAL');
        changing.hidden = true;
        expect(createTranslationSourceSnapshot(owner).clone.textContent).not.toContain('CURRENT_LITERAL');
        changing.hidden = false;
        expect(createTranslationSourceSnapshot(owner).clone.textContent).toContain('CURRENT_LITERAL');
    });

    it('可见公式保留 aria-hidden 排版子树，隐藏公式整体省略且辅助公式只保留一份', () => {
        const {owner} = page('<span class="katex"><span class="katex-mathml"><math><mi>x</mi></math></span><span class="katex-html" aria-hidden="true"><span>x</span></span></span> <span class="MathJax"><nobr aria-hidden="true">y</nobr><span class="MJX_Assistive_MathML"><math><mi>y</mi></math></span></span> <span class="katex" hidden><span class="katex-html">HIDDEN_FORMULA</span></span> <math><mi>z</mi></math>');
        const snapshot = createTranslationSourceSnapshot(owner);
        const html = applyTranslationsToSnapshot(snapshot, snapshot.slots.map(slot => `译:${slot.source}`));
        const wrapper = appendBilingualTranslation(owner, html, {sourceSkeleton: snapshot.clone});
        expect(wrapper.querySelector('.katex')?.textContent).toBe('x');
        expect(wrapper.querySelector('.MathJax')?.textContent).toBe('y');
        expect(wrapper.querySelector('math')?.textContent).toBe('z');
        expect(wrapper.querySelectorAll('.katex')).toHaveLength(1);
        expect(wrapper.querySelector('.katex-mathml, .MJX_Assistive_MathML')).toBeNull();
        expect(wrapper.textContent).not.toContain('HIDDEN_FORMULA');
    });

    it('隐藏文字显示再隐藏后，三轮最终译文与恢复均采用当前可见内容且工件唯一', () => {
        const {owner} = page('<span id="changing" hidden>Revealed explanatory details</span>');
        const changing = owner.querySelector<HTMLElement>('#changing')!;
        const sourceNode = changing.firstChild;
        for (const hidden of [true, false, true]) {
            changing.hidden = hidden;
            const currentSourceHTML = owner.innerHTML;
            const result = commitBilingual(owner);
            expect(result.sources.includes('Revealed explanatory details')).toBe(!hidden);
            expect(result.wrapper.textContent?.includes('译:Revealed explanatory details')).toBe(!hidden);
            expect(owner.querySelectorAll('.fluent-read-bilingual-content')).toHaveLength(1);
            expect(restoreTranslation(owner)).toBe(true);
            expect(result.state.controller.signal.aborted).toBe(true);
            expect(getTranslationState(owner)).toBeUndefined();
            expect(owner.innerHTML).toBe(currentSourceHTML);
            expect(changing.firstChild).toBe(sourceNode);
            expect(owner.querySelectorAll('.fluent-read-bilingual-content')).toHaveLength(0);
        }
    });

    it('只读表单值不进入双语副本，翻译后宿主更新的值在真实恢复时仍保留', () => {
        const {owner} = page('<textarea readonly>PRIVATE_READONLY_DRAFT</textarea><input readonly value="PRIVATE_READONLY_VALUE">');
        const textarea = owner.querySelector('textarea')!;
        const input = owner.querySelector('input')!;
        const result = commitBilingual(owner);
        expect(result.sources.join(' ')).not.toMatch(/PRIVATE_READONLY/u);
        expect(result.wrapper.textContent).not.toMatch(/PRIVATE_READONLY/u);
        expect(result.wrapper.querySelector('textarea,input')).toBeNull();
        textarea.value = 'HOST_UPDATED_DRAFT';
        input.value = 'HOST_UPDATED_VALUE';
        expect(restoreTranslation(owner)).toBe(true);
        expect(owner.querySelector('textarea')).toBe(textarea);
        expect(owner.querySelector('input')).toBe(input);
        expect(textarea.value).toBe('HOST_UPDATED_DRAFT');
        expect(input.value).toBe('HOST_UPDATED_VALUE');
        expect(owner.querySelectorAll('.fluent-read-bilingual-content')).toHaveLength(0);
    });

    it('SSR列表翻译后被hydrate替换，恢复不复活旧DOM，新任务行各自渲染并可恢复重译', () => {
        const {document} = page('');
        const href = 'https://github.com/kohya-ss/musubi-tuner/issues/1029';
        vi.stubGlobal('location', {href});
        document.body.innerHTML = '<main class="markdown-body"><ul id="list"><li>First server task.</li><li>Second server task.</li></ul></main>';
        const list = document.querySelector<HTMLElement>('#list')!;
        const core: TranslationCandidateCore = createTranslationCore({url: new URL(href)});
        const oldOwners = core.discover(list).map(candidate => candidate.element);
        expect(oldOwners).toHaveLength(2);
        oldOwners.forEach(owner => commitBilingual(owner, core));
        const fixture = parseHTML(readFileSync(new URL('./fixtures/translation-pages/github-task-list.html', import.meta.url), 'utf8')).document;
        list.innerHTML = fixture.querySelector('[data-testid="task-list"]')!.innerHTML;
        const hydratedHTML = list.innerHTML;
        const checkboxes = Array.from(list.querySelectorAll('input'));
        restoreAllTranslations();
        expect(list.innerHTML).toBe(hydratedHTML);
        expect(oldOwners.every(owner => !owner.isConnected && getTranslationState(owner) === undefined)).toBe(true);
        for (let cycle = 0; cycle < 2; cycle += 1) {
            const owners = core.discover(list).map(candidate => candidate.element);
            expect(owners.map(owner => owner.getAttribute('data-testid'))).toEqual([
                'task-content-0', 'task-content-1', 'task-content-2',
            ]);
            owners.forEach(owner => commitBilingual(owner, core));
            const wrappers = Array.from(list.querySelectorAll('.fluent-read-bilingual-content'));
            expect(wrappers).toHaveLength(3);
            expect(wrappers.map(wrapper => wrapper.parentElement)).toEqual(owners);
            expect(wrappers.every(wrapper => wrapper.textContent?.includes('译:'))).toBe(true);
            expect(list.querySelector('.fluent-read-bilingual-content .fluent-read-bilingual-content')).toBeNull();
            expect(list.querySelector('[data-testid="task-group"] > .fluent-read-bilingual-content')).toBeNull();
            restoreAllTranslations();
            expect(list.innerHTML).toBe(hydratedHTML);
            expect(Array.from(list.querySelectorAll('input'))).toEqual(checkboxes);
        }
    });
});
