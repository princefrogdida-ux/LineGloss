import {githubOptions, githubDisplay, githubRegion, githubTextPlan} from '@/src/core/translation/githubRegions';
import {normalizeSiteAdaptationSettings} from '@/src/core/site-adaptation/schema';
import {createSiteAdaptationSession} from '@/src/core/site-adaptation/session';
import {keepGitHubSource} from '@/src/core/translation/githubReading';
import {readFileSync} from 'node:fs';
import {parseHTML} from 'linkedom';
import {afterEach, describe, expect, it, vi} from 'vitest';

import {
    collectLiveTranslationTextSlots,
    createDeclarativeAdapter,
    extractTranslationText,
    extractTranslationTextFromNodes,
    getCurrentTranslationCore,
    setCurrentTranslationAdapters,
    resolveTranslationCandidateAtPoint,
    getTranslationCandidateKey,
} from '@/src/core/translation/public';
import {createTranslationCore} from './helpers/translationCore';
import {defaultTranslationAdapters} from '@/src/core/translation/registry';
import {isTranslationCandidateCurrent} from '@/src/features/full-page-translation/content/translationStability';
import type {TranslationCandidate, TranslationScope} from '@/src/core/translation/public';

function page(html: string, url = 'https://example.test/application') {
    const {document} = parseHTML(`<html><head></head><body>${html}</body></html>`);
    return {
        document,
        core: (scope: TranslationScope = 'all') => createTranslationCore({scope, url: new URL(url)}),
    };
}

function source(candidate: TranslationCandidate): string {
    return candidate.nodes
        ? extractTranslationTextFromNodes(candidate.nodes)
        : extractTranslationText(candidate.element);
}

afterEach(() => {
    setCurrentTranslationAdapters(defaultTranslationAdapters);
    vi.unstubAllGlobals();
});

describe('explicit all-nodes translation scope', () => {
    it('Epoch 导航与页脚链接进入全部节点范围，并保持整段正文及内联链接为一个候选', () => {
        const {document, core} = page(`
            <header><nav><a id="research" href="/research"><span>Research</span></a><a id="data" href="/data">Data</a></nav></header>
            <main><article><h1 id="title">AI <em>data centers</em></h1>
                <p id="prose">Explore <a id="inline-link" href="/reports">our reports</a> and <strong>read the methodology</strong>.</p>
            </article></main>
            <footer><a id="about" href="/about">About us</a><a id="contact" href="/contact">Contact</a></footer>
        `, 'https://epoch.ai/data/ai-data-centers');
        const content = core('content').discover(document);
        const all = core().discover(document);

        expect(content.map((candidate) => candidate.element.id)).toEqual(['title', 'prose']);
        expect(content.every((candidate) => candidate.scope === undefined)).toBe(true);
        expect(all.map((candidate) => [candidate.element.id, candidate.kind])).toEqual([
            ['research', 'control'], ['data', 'control'], ['title', 'content'],
            ['prose', 'content'], ['about', 'control'], ['contact', 'control'],
        ]);
        expect(all.every((candidate) => candidate.scope === 'all')).toBe(true);
        expect(core().resolve(document.querySelector('#inline-link'))?.element.id).toBe('prose');
        expect(core().resolve(document.querySelector('#research span'))?.element.id).toBe('research');
    });

    it('n8n 类节点编辑器覆盖独立标签、节点按钮和菜单，保留宿主与 Text 对象身份', () => {
        const {document, core} = page(`
            <div role="application"><div class="vue-flow__node"><span id="trigger">When chat message received</span>
                <span id="model">OpenAI Chat Model</span><button id="execute"><span>Execute workflow</span></button>
            </div></div>
            <div role="menu"><div role="menuitem" id="rename"><span>Rename</span></div>
                <div role="menuitemcheckbox" id="pin">Pin node</div><div role="menuitemradio" id="mode">Run once</div></div>
        `);
        const trigger = document.querySelector('#trigger') as HTMLElement;
        const text = trigger.firstChild as Text;
        const click = vi.fn();
        trigger.addEventListener('click', click);
        const candidates = core().discover(document);

        expect(candidates.map((candidate) => [candidate.element.id, candidate.kind])).toEqual([
            ['trigger', 'control'], ['model', 'control'], ['execute', 'control'],
            ['rename', 'control'], ['pin', 'control'], ['mode', 'control'],
        ]);
        const slots = collectLiveTranslationTextSlots(trigger);
        expect(slots.map((slot) => slot.node)).toEqual([text]);
        slots[0]!.node.nodeValue = '收到聊天消息时';
        expect(document.querySelector('#trigger')).toBe(trigger);
        expect(trigger.firstChild).toBe(text);
        trigger.dispatchEvent(new document.defaultView!.Event('click'));
        expect(click).toHaveBeenCalledOnce();
        slots[0]!.node.nodeValue = slots[0]!.source;
        expect(trigger.textContent).toBe('When chat message received');
    });

    it('树形与标签页保留控件边界，并在动态 portal 增删后重新发现可见文字', () => {
        const {document, core} = page(`
            <aside><div role="tree"><div role="treeitem" id="folder">Project files</div></div></aside>
            <div role="tablist"><div role="tab" id="overview"><span>Overview</span></div><a role="tab" id="settings">Settings</a></div>
            <div role="tabpanel"><p id="description">Select a file to inspect its contents.</p></div>
        `);
        const all = core();
        expect(all.discover(document).map((candidate) => candidate.element.id)).toEqual([
            'folder', 'overview', 'settings', 'description',
        ]);
        const portal = document.createElement('div');
        portal.setAttribute('role', 'menu');
        portal.innerHTML = '<button id="duplicate">Duplicate node</button><div role="menuitem" id="delete">Delete node</div>';
        document.body.append(portal);
        expect(all.discover(portal).map(source)).toEqual(['Duplicate node', 'Delete node']);
        portal.querySelector('#duplicate')!.textContent = 'Duplicate workflow';
        expect(all.discover(portal).map(source)).toEqual(['Duplicate workflow', 'Delete node']);
        portal.setAttribute('hidden', '');
        expect(all.discover(portal)).toEqual([]);
        portal.removeAttribute('hidden');
        expect(all.discover(portal)).toHaveLength(2);
    });

    it('显式 article 中的 div 正文保留整段粒度，同时独立翻译内部工具栏', () => {
        const {document, core} = page(`
            <article><div id="paragraph">Read <a href="/guide">the guide</a> with <em>care</em>.</div>
                <nav><a id="article-tool">Download report</a></nav></article>
            <section role="article"><div id="aria-paragraph"><span>A semantic article remains readable content.</span></div></section>
        `);
        expect(core().discover(document).map((candidate) => [candidate.element.id, candidate.kind])).toEqual([
            ['paragraph', 'content'], ['article-tool', 'control'], ['aria-paragraph', 'content'],
        ]);
        expect(core().resolve(document.querySelector('#paragraph a'))?.element.id).toBe('paragraph');
    });

    it('导航列表与站点页脚文字可翻译，而正文列表保留双语内容粒度', () => {
        const {document, core} = page(`
            <nav><ul><li id="nav-item">Research tools</li></ul></nav>
            <div role="menu"><ul><li id="menu-item">Import workflow</li></ul></div>
            <main><ul><li id="content-item">A complete explanation with <em>useful emphasis</em>.</li></ul></main>
            <footer id="footer">All rights reserved.</footer>
        `);
        expect(core().discover(document).map((candidate) => [candidate.element.id, candidate.kind])).toEqual([
            ['nav-item', 'control'], ['menu-item', 'control'], ['content-item', 'content'], ['footer', 'control'],
        ]);
    });

    it('绕过阅读白名单、控件剪枝和动态 UI 排除，但硬保护仍先于适配器', () => {
        const {document} = page(`
            <nav><button id="tool">Search projects</button></nav>
            <p id="prose">Readable project description.</p>
            <div class="metadata" id="status">Queued for processing</div>
            <div translate="no"><button id="protected">Never translate this</button></div>
        `);
        const adapter = createDeclarativeAdapter({
            id: 'content-only-fixture', hosts: ['example.test'], genericCandidatePolicy: 'targets-only',
            targets: [{selector: '#prose', reason: 'prose'}],
            prune: [{selector: 'nav', reason: 'navigation'}],
            keepOriginal: [{selector: '.metadata', reason: 'controlled-metadata'}],
            mutationExclude: [{selector: 'nav, .metadata', reason: 'controlled-ui'}],
        });
        const content = createTranslationCore({url: new URL('https://example.test/'), adapters: [adapter]});
        const all = createTranslationCore({url: new URL('https://example.test/'), adapters: [adapter], scope: 'all'});

        expect(content.discover(document).map((candidate) => candidate.element.id)).toEqual(['prose']);
        expect(all.discover(document).map((candidate) => candidate.element.id)).toEqual(['tool', 'prose', 'status']);
        expect(content.shouldStayOriginal(document.querySelector('#status')!)).toBe(true);
        expect(all.shouldStayOriginal(document.querySelector('#status')!)).toBe(false);
        expect(content.shouldIgnoreMutation(document.querySelector('#tool')!)).toBe(true);
        expect(all.shouldIgnoreMutation(document.querySelector('#tool')!)).toBe(false);
        expect(all.inspect(document.querySelector('#protected')!).candidate).toBeNull();
        expect(all.resolve(document.querySelector('#protected'))).toBeNull();
    });

    it.each(['content', 'all'] as const)('GitHub 专业阅读覆盖 %s 与侧栏设置，并保护动态评论旁的操作', scope => {
        const url = new URL('https://github.com/org/repo/pull/42');
        const {document} = page(`
            <nav><a id="home">Home</a><button id="search">Search</button></nav>
            <main><a id="title" data-testid="listitem-title-link" href="/org/repo/pull/42">Improve the parser</a>
            <div class="markdown-body"><p id="review">Please review this change.</p></div>
            <div class="timeline-comment-header"><strong>Example bot</strong> commented</div>
            <div data-listview-item-title-container><h4><a href="/org/repo">example-repo</a></h4></div>
            <button id="reply">Reply</button><div role="menuitem" id="share">Share</div>
            <a class="commit-ref">feature-branch</a><div role="toolbar">Add a comment</div></main>`);
        for (const includeSidebarRegions of [false, true]) {
            const core = createTranslationCore({scope, url, includeSidebarRegions});
            expect(core.scope).toBe('content');
            expect(core.includeSidebarRegions).toBe(false);
            expect(core.discover(document).map(c => c.element.id)).toEqual(['title', 'review']);
            for (const id of ['reply', 'share', 'home', 'search']) expect(core.resolve(document.getElementById(id)!)).toBeNull();
            const added = document.createElement('p');
            added.textContent = 'Please verify the new behavior.';
            document.querySelector('.markdown-body')!.append(added);
            expect(core.discover(added).map(c => c.element)).toEqual([added]);
            added.remove();
        }
    });

    it('保留平台、版本、校验值和独立命令，仅跳过已有中文的技术说明', () => {
        for (const source of ['npm test', 'git clone', 'cargo build', '平台', 'macOS 13+、Windows 10 / 11', 'Android 8.0+', 'Linux', 'deb / rpm 包，候选使用 Fcitx5、IBus 或 Fcitx4。',
            '预览版，arm64 的 APK 在 GitHub Releases 下载，见 apps/android', 'pnpm install --frozen-lockfile', 'v1.3.2', 'a1b2c3d', 'sample.tar.gz']) {
            expect(keepGitHubSource(source, 'zh-Hans'), source).toBe(true);
        }
        for (const source of ['Please install the dependencies.', '更新 Install dependencies', '请查看 release', '使い方', '在 Windows 上 실행', '示例 Привет']) {
            expect(keepGitHubSource(source, 'zh-Hans'), source).toBe(false);
        }
        expect(keepGitHubSource('安装说明', 'en')).toBe(false);
        expect(keepGitHubSource('安装说明', 'zh-Hant')).toBe(false);
    });

    it('Reddit、Gist 和普通网页仍然沿用全部节点偏好', () => {
        for (const url of ['https://www.reddit.com/r/example/comments/example', 'https://gist.github.com/org', 'https://example.org/']) {
            const {document, core} = page('<nav><a id="home">Home</a><button id="search">Search</button></nav><main><button id="reply">Reply</button><div role="menuitem" id="share">Share</div></main>', url);
            if (url.includes('reddit')) expect(core('content').discover(document)).toEqual([]);
            expect(core().discover(document).map(c => c.element.id)).toEqual(['home', 'search', 'reply', 'share']);
        }
    });

    it('代码、输入框、编辑区、隐藏文字、公式、显式不翻译和扩展 UI 都不进入请求', () => {
        const {document, core} = page(`
            <p id="prose">Read the guide <code>doNotTranslate()</code> <kbd>Control</kbd>
                <span translate="no">Protected brand</span><span aria-hidden="true">Hidden copy</span>.</p>
            <pre><span>source code block</span></pre><input value="Private entry"><textarea>Secret message</textarea>
            <select><option>Choose private item</option></select><div contenteditable="true">Draft message</div>
            <div hidden>Hidden panel</div><div inert>Inactive menu</div><div class="sr-only">Screen reader label</div>
            <div class="notranslate"><p>No translation requested</p></div><div data-notranslate="true">Keep this original</div>
            <script>executePrivateCode()</script><style>privateStyleRule</style><svg><text>Vector title</text></svg>
            <div class="katex"><span>Mathematical formula</span></div>
            <div data-fluent-read-ui><button>Extension settings</button></div>
        `);
        const candidates = core().discover(document);
        expect(candidates.map((candidate) => candidate.element.id)).toEqual(['prose']);
        expect(candidates.map(source)).toEqual(['Read the guide .']);
        expect(collectLiveTranslationTextSlots(document.querySelector('#prose') as HTMLElement).map((slot) => slot.source))
            .toEqual(['Read the guide', '.']);
    });

    it('CSS 隐藏父级和 Shadow DOM 外层保护继续约束全部节点发现', () => {
        const {document, core} = page(`
            <div class="closed"><button>Hidden dialog action</button></div>
            <div class="invisible"><span>Hidden app label</span></div>
            <custom-editor translate="no" id="protected-host"></custom-editor>
            <button id="disabled" disabled>Disabled action label</button>
        `);
        Object.defineProperty(document.defaultView, 'getComputedStyle', {
            configurable: true,
            value: (element: Element) => ({
                display: element.classList.contains('closed') ? 'none' : '',
                visibility: element.classList.contains('invisible') ? 'hidden' : 'visible',
            }),
        });
        const shadow = document.querySelector('#protected-host')!.attachShadow({mode: 'open'});
        shadow.innerHTML = '<button id="shadow-button">Protected editor action</button>';
        const all = core();
        expect(all.discover(document).map((candidate) => candidate.element.id)).toEqual(['disabled']);
        expect(all.discover(shadow)).toEqual([]);
        expect(all.resolve(shadow.querySelector('#shadow-button'))).toBeNull();
    });

    it('直接正文、内联混合标签和开放 Shadow DOM 可发现，保护节点不被并入合成 run', () => {
        const {document, core} = page(`Loose readable text
            <span id="mixed">Before label <strong id="inner">Inner label</strong> after label <code id="code">doNotMove()</code></span>
            <custom-panel id="host"></custom-panel>
        `);
        const host = document.querySelector('#host')!;
        const shadow = host.attachShadow({mode: 'open'});
        shadow.innerHTML = '<span id="shadow-label">Shadow settings</span><button id="shadow-action">Save changes</button>';
        const all = core();
        const candidates = all.discover(document);
        const sources = candidates.map(source);
        expect(sources).toEqual(expect.arrayContaining([
            'Loose readable text', 'Before label', 'Inner label', 'after label', 'Shadow settings', 'Save changes',
        ]));
        expect(sources).toHaveLength(6);
        expect(candidates.flatMap((candidate) => candidate.nodes ?? [])).not.toContain(document.querySelector('#code'));
        for (const candidate of candidates) {
            const resolved = all.resolve(getTranslationCandidateKey(candidate));
            expect(resolved?.element).toBe(candidate.element);
            expect(resolved?.kind).toBe(candidate.kind);
            expect(resolved?.scope).toBe('all');
            expect(getTranslationCandidateKey(resolved!)).toBe(getTranslationCandidateKey(candidate));
        }
    });

    it('嵌套导航中的标题仍是正文，新增范围只补充其旁边的菜单文字', () => {
        const {document, core} = page(`
            <header><nav><h2 id="heading">Research collections</h2><a id="browse">Browse all</a></nav></header>
        `);
        expect(core('content').discover(document).map((candidate) => candidate.element.id)).toEqual(['heading']);
        expect(core().discover(document).map((candidate) => [candidate.element.id, candidate.kind])).toEqual([
            ['heading', 'content'], ['browse', 'control'],
        ]);
    });

    it('已物化的全部节点 run 重试保留范围和正文或控件类型', () => {
        const {document, core} = page(`
            <div><span id="control" data-fr-translation-segment="true">Menu label</span></div>
            <p><span id="content" data-fr-translation-segment="true">Paragraph fragment</span></p>
        `);
        const all = core();
        expect(all.resolve(document.querySelector('#control'))).toMatchObject({
            kind: 'control', scope: 'all', reason: 'owned-inline-run',
        });
        expect(all.resolve(document.querySelector('#content'))).toMatchObject({
            kind: 'content', scope: 'all', reason: 'owned-inline-run',
        });
        const detached = document.createElement('span');
        detached.setAttribute('data-fr-translation-segment', 'true');
        expect(all.resolve(detached)).toMatchObject({kind: 'control', scope: 'all'});
    });

    it('真实复合树节点标签和关联输入框的 label 都拥有可重校验候选', () => {
        const {document} = parseHTML(readFileSync(new URL('./fixtures/all-nodes-translation-fixture.html', import.meta.url), 'utf8'));
        const all = createTranslationCore({scope: 'all', url: new URL('https://example.test/application')});
        const candidates = all.discover(document);
        for (const id of ['tree-label', 'input-label']) {
            const element = document.querySelector(`#${id}`)!;
            const candidate = candidates.find((item) => item.element === element || item.nodes?.includes(element));
            expect(candidate, id).toBeDefined();
            const resolved = all.resolve(getTranslationCandidateKey(candidate!));
            expect(resolved?.element, `${id} owner`).toBe(candidate!.element);
            expect(resolved?.kind, `${id} kind`).toBe(candidate!.kind);
            expect(getTranslationCandidateKey(resolved!), `${id} key`).toBe(getTranslationCandidateKey(candidate!));
        }
    });

    it('按坐标悬浮入口只在显式全部节点范围识别菜单，并继续保护输入内容', () => {
        const {document} = page('<nav><button id="menu">Execute workflow</button></nav><textarea>Private draft</textarea>');
        vi.stubGlobal('document', document);
        vi.stubGlobal('location', {href: 'https://example.test/application'});
        const button = document.querySelector<HTMLElement>('button')!;
        const textarea = document.querySelector('textarea')!;
        Object.defineProperty(document, 'elementsFromPoint', {configurable: true, value: () => [button]});
        expect(resolveTranslationCandidateAtPoint(20, 20)).toBeNull();
        expect(resolveTranslationCandidateAtPoint(20, 20, 'all')).toMatchObject({element: button, kind: 'control', scope: 'all'});
        Object.defineProperty(document, 'elementsFromPoint', {configurable: true, value: () => [textarea]});
        expect(resolveTranslationCandidateAtPoint(20, 20, 'all')).toBeNull();
    });

    it('站点适配器更新同时清空两个范围，已有全部节点候选按自身范围复验', () => {
        const {document} = page('<nav><a id="menu" href="/projects">Project navigation</a></nav>');
        vi.stubGlobal('location', {href: 'https://example.test/application'});
        const content = getCurrentTranslationCore();
        const all = getCurrentTranslationCore('all');
        const link = document.querySelector<HTMLElement>('a')!;
        const candidate = all.resolve(link)!;
        expect(isTranslationCandidateCurrent(candidate)).toBe(true);
        expect(isTranslationCandidateCurrent({...candidate, scope: 'content'})).toBe(false);
        const adapters = [...defaultTranslationAdapters];
        setCurrentTranslationAdapters(adapters);
        expect(getCurrentTranslationCore()).not.toBe(content);
        expect(getCurrentTranslationCore('all')).not.toBe(all);
        expect(isTranslationCandidateCurrent(candidate)).toBe(true);
        const rebuilt = getCurrentTranslationCore('all');
        setCurrentTranslationAdapters(adapters);
        expect(getCurrentTranslationCore('all')).toBe(rebuilt);
    });

    it('URL 与范围分别隔离共享核心，并在导航后同时重新创建', () => {
        vi.stubGlobal('location', {href: 'https://example.test/first'});
        const content = getCurrentTranslationCore();
        const all = getCurrentTranslationCore('all');
        expect(getCurrentTranslationCore('content')).toBe(content);
        expect(getCurrentTranslationCore('all')).toBe(all);
        expect(content).not.toBe(all);
        expect(content.scope).toBe('content');
        expect(all.scope).toBe('all');
        vi.stubGlobal('location', {href: 'https://example.test/second'});
        expect(getCurrentTranslationCore()).not.toBe(content);
        expect(getCurrentTranslationCore('all')).not.toBe(all);
        expect(getCurrentTranslationCore('all').url.pathname).toBe('/second');
    });
});

describe('GitHub 智能分区域显示', () => {
    it.each(['content', 'all'] as const)('Trending 在 %s 范围只翻译仓库简介，保留标题、统计和操作', scope => {
        const {document, core} = page(`<main>
          <article class="Box-row">
            <button>Star</button>
            <h2><a href="/NVIDIA/NOCA">NVIDIA / NOCA</a></h2>
            <p class="col-9 color-fg-muted my-1 tmp-pr-4">An agent for <a href="/guide">desktop workflows</a>.</p>
            <div class="f6"><span itemprop="programmingLanguage">Python</span> <span>250 stars today</span></div>
          </article>
          <article class="Box-row"><h2><a href="/a/b">a / b</a></h2><div>Built by developers</div></article>
          <article class="Box-row"><h2>Filter</h2><p>Choose a language</p></article>
        </main>`, 'https://github.com/trending/python?since=weekly');
        const engine = core(scope);
        const description = document.querySelector('p')!;
        const targets = engine.discover(document).filter(candidate => githubRegion(candidate.element));
        expect(targets.map(candidate => candidate.element)).toEqual([description]);
        expect(targets[0]?.reason).toContain('github-repository-description');
        expect(engine.resolve(description.querySelector('a')!)?.element).toBe(description);
        expect(githubRegion(description)).toBe('title');
        expect(githubDisplay(githubRegion(description)!, 'smart')).toBe('single');
    });

    it('按语义决定提交、仓库说明、详情、评审、搜索和表格的模式', () => {
        const {document} = page(`<main>
          <h1><span class="markdownTitle__abcd" id="pr">fix: restore name</span> #243</h1>
          <div class="react-directory-commit-message"><a id="message">fix: simplify example</a></div>
          <div class="markdown-body"><p id="text">Documentation</p>
            <table><tr><td id="short">Example</td><td id="long">${'A detailed explanation. '.repeat(9)}</td></tr></table></div>
          <div data-testid="results-list"><li><p id="summary">Result</p></li></div>
          <div data-testid="workflow-description" id="workflow">Service description</div>
          <p data-testid="package-description" id="package">${'A detailed explanation. '.repeat(9)}</p>
          <aside><p itemprop="about" id="about">Project overview</p></aside>
          <div class="commit-desc" id="desc">More details</div><button id="unknown">Save</button>
        </main>`);
        document.body.insertAdjacentHTML('beforeend', '<div data-listview-item-title-container><h4><span id="history"><a href="/a/b/commit/cafebabe">Change defaults</a></span></h4></div><div data-component="SplitPageLayout.Pane"><h2>About</h2><p id="project" data-component="Text">Read this!</p></div>');
        const el = (id: string) => document.getElementById(id)!;
        expect(githubRegion(el('history'))).toBe('commit');
        expect(githubRegion(el('project'))).toBe('title');
        expect(githubRegion(el('message'))).toBe('commit');
        for (const key of ['text','long','package','desc']) expect(githubRegion(el(key))).toBe('prose');
        for (const key of ['workflow','short','summary','about','pr']) expect(githubRegion(el(key))).toBe('title');
        Object.defineProperty(el('long'), 'clientWidth', {value: 150, configurable: true});
        expect(githubRegion(el('long'))).toBe('title');
        Object.defineProperty(el('long'), 'clientWidth', {value: 350});
        expect(githubRegion(el('long'))).toBe('prose');
        expect(githubRegion(el('unknown'))).toBeUndefined();
        expect(githubDisplay('prose','smart')).toBe('bilingual');
        expect(githubDisplay('title','smart')).toBe('single');
        expect(githubDisplay('commit','bilingual')).toBe('bilingual');
        expect(githubDisplay('prose','single')).toBe('single');
    });
    it('按原槽还原提交结构和技术标识，缺少片段时保留整行原文', () => {
        const options = githubOptions();
        for (const lead of ['feat','fix','docs','style','refactor','perf','test','build','ci','chore','revert','release','feat(skills)','fix(api)','chore(deps)','refactor(core)','feat(auth)!','FEAT(UI)']) {
            const plan = githubTextPlan([lead+': add After Effects tools (','#459',')'], options);
            expect(plan.texts).toEqual(['add','tools']);
            expect(plan.apply(['添加','工具'])).toEqual([lead+': 添加 After Effects 工具 (','#459',')']);
            expect(plan.apply(['添加'])).toEqual([]);
            expect(plan.apply(['添加',' '])).toEqual([]);
        }
        const technical = 'Python JavaScript TypeScript Java C++ C# Rust Go Swift Kotlin Lua Luau GDScript Ruby PHP HTML CSS SQL React Vue Angular Node.js Next.js Vite Docker Kubernetes Redis PostgreSQL MySQL GitHub GitLab npm pnpm Yarn Blender After Effects';
        const refs = 'v1.2.3 v2.0.0-beta.1 GH-123 @username owner/repository 75ab672d feat/new-api apiKey getUser() --dry-run API_KEY src/index.ts https://example.org/api `test` (#247)';
        expect(githubTextPlan([technical, refs], options).texts).toEqual([]);
        expect(githubTextPlan(['Go to the next step and go back'], options).texts).toEqual(['Go to the next step and go back']);
        expect(githubTextPlan(['fix(api): use React'], githubOptions({prefixes:false,terms:false})).texts).toEqual(['fix(api): use React']);
        expect(githubTextPlan(['feat(API): use Vue'], options).apply(['使用'])).toEqual(['feat(API): 使用 Vue']);
    });
    it('配置缺失或非法时使用推荐值，模式切换复用会话，显式停用不被覆盖', () => {
        const raw = {disabledRuleIds:['github'],github:{mode:'other', terms:false, preview:false,compact:false}};
        expect(normalizeSiteAdaptationSettings(raw)).toMatchObject({disabledRuleIds:['github'], github:{mode:'smart',terms:false,preview:false,compact:false,prefixes:true}});
        const invalidate = vi.fn();
        const session = createSiteAdaptationSession({version:1,rules:[{
            id: 'github', name: 'GitHub', match:{hosts:['github.com']}, content:[{css:['p']}],
        }]},{apply:vi.fn(),invalidate});
        session.update({}, new URL('https://github.com/a/b'));
        expect(session.update({github:{mode:'single',compact:false}})).toBe(false);
        expect(session.update({github:{mode:'bilingual',preview:false}})).toBe(false);
        expect(invalidate).not.toHaveBeenCalled();
        expect(session.update({github:{terms:false}})).toBe(true);
        expect(session.update(raw)).toBe(true);
    });
    it('代码和统计区域不进入快照，文件名和 PR 行号保留，比较视图评审可翻译', () => {
        const core = createTranslationCore({url:new URL('https://github.com/a/b'), scope:'all',includeSidebarRegions:true});
        const {document} = page(`<main><div class="react-directory-filename-column"><a id="file">SECURITY.md</a></div>
          <div id="commit" class="react-directory-commit-message"><a href="/a/b/commit/cafebabe">style: wrap markdown prose (</a><a class="issue-link" data-hovercard-type="pull_request" href="/a/b/pull/247">#247</a><a href="/a/b/commit/cafebabe">)</a></div>
          <div class="BorderGrid-cell"><a id="lang" href="?language=python">Python</a></div>
          <aside><p itemprop="about" id="about">A new tool for documents</p></aside>
          <div class="diff-table"><div class="blob-code" id="diff">Code sample</div><div class="markdown-body"><p id="review">Please review this update</p></div></div></main>`);
        const ids = core.discover(document).map(candidate=>candidate.element.id);
        expect(ids).toEqual(['commit','about','review']);
        for (const id of ['file','lang','diff']) expect(core.resolve(document.getElementById(id)!)).toBeNull();
        expect(core.shouldIgnoreMutation(document.getElementById('lang')!.parentElement!)).toBe(true);
    });
});
