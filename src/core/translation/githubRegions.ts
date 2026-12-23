/**
 * @file src/core/translation/githubRegions.ts
 * 文件职责：定义 GitHub 的阅读偏好和单个候选的区域显示策略。
 * 主要内容：依据结构区分紧凑提交、短标题、长正文和表格，技术内容按原始文本槽分段保留。
 * 模块边界：只读取传入的元素和选项，不访问页面全局配置、翻译服务或写入 DOM。
 */
export interface GitHubReadingOptions {
    mode: 'smart' | 'single' | 'bilingual';
    compact: boolean;
    preview: boolean;
    prefixes: boolean;
    terms: boolean;
}

export function githubOptions(value?: Partial<GitHubReadingOptions>): GitHubReadingOptions {
    return {
        mode: value?.mode === 'single' || value?.mode === 'bilingual' ? value.mode : 'smart',
        compact: value?.compact !== false, preview: value?.preview !== false,
        prefixes: value?.prefixes !== false, terms: value?.terms !== false,
    };
}

export type GitHubRegion = 'commit' | 'title' | 'prose';

const commitSelector = [
    '[data-listview-item-title-container] h4 > span:has(> a[href*="/commit/"])',
    '.react-directory-commit-message',
    '[data-testid="latest-commit-html"]',
    '.commit-title',
    '.commit-message',
    '[data-testid="commit-row-message"]',
    '[data-testid="commit-title"]',
    '.js-navigation-item .message',
    '.js-commits-list .message',
].join(',');

const titleSelector = [
    '[data-component="PageHeader.Description"] .ws-pre-wrap:not(.extended-commit-description-container) > div:has(a[href*="/pull/"], a[href*="/issues/"])',
    '[data-component="PageHeader.Description"] [class*="commitMessageContainer"] > .ws-pre-wrap:not(.extended-commit-description-container) > div',
    '[data-component="SplitPageLayout.Pane"] h2 + p[data-component="Text"]',
    '[class*="sidebarSection"] > h2 + p[data-component="Text"]',
    'section[aria-labelledby] .f1 a[href*="/releases/tag/"]',
    'section[aria-labelledby] a.Link--primary[href*="/releases/tag/"]',
    '.markdown-title',
    'main h1 > [class*="markdownTitle"]',
    '.gh-header-title',
    '.js-issue-title',
    '.release-title',
    '.discussion-title',
    '[data-testid$="-title-link"]',
    '[data-testid="issue-title"]',
    '[data-testid="pull-request-title"]',
    '[data-testid="discussion-title"]',
    '[itemprop="about"]',
    '[itemprop="description"]',
    '[data-testid="repository-description"]',
    '.repo-description',
    '.repos-list-description',
    // Trending 的仓库简介紧跟标题，不包含下方的语言、星数和贡献者。
    'main article.Box-row > h2:has(> a[href]) + p',
    'p.f4.my-3',
    '.search-title',
    '.search-match',
    '[data-testid="results-list"] li',
    '.discussion-list-item',
    '.Box-row a[href*="/discussions/"]',
    '#wiki-wrapper .gh-header-title',
].join(',');

const proseSelector = [
    '.line-comments',
    '.extended-commit-description-container',
    '.markdown-body',
    '.comment-body',
    '.js-comment-body',
    '.commit-desc',
    '[data-testid="commit-description"]',
    '.discussion-comment-body',
    '.wiki-body',
    '.release-body',
    '[data-testid="review-body"]',
].join(',');

export function githubRegion(el: Element): GitHubRegion | undefined {
    if (el.closest(commitSelector)) return 'commit';
    if (el.closest(titleSelector)) return 'title';
    const cell = el.closest('.markdown-body td, .markdown-body th');
    if (cell && (cell.textContent.trim().length < 80 || (cell.clientWidth > 0 && cell.clientWidth < 240))) return 'title';
    if (el.closest(proseSelector)) return 'prose';
    if (el.closest('[data-testid="project-description"], [data-testid="package-description"], [data-testid="workflow-description"], [data-testid="settings-description"]')) return el.textContent.trim().length < 100 ? 'title' : 'prose';
    return undefined;
}

export function githubDisplay(region: GitHubRegion, mode: GitHubReadingOptions['mode']) {
    return mode === 'smart' ? region === 'prose' ? 'bilingual' : 'single' : mode;
}

const prefix = /^(?:feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert|release)(?:\([^)]+\))?!?:\s*/iu;
const identifiers = /`[^`]+`|https?:\/\/[^\s)]+|(?:\.\.?\/|\/)?[\w.-]+(?:\/[\w.-]+)+|\(\s*#\d+\s*\)|(?:#\d+|GH-\d+|@[\w-]+)|\b(?:v?\d+\.\d+(?:\.\d+)*(?:[-+][\w.-]+)?|[a-fA-F\d]{7,64}|[A-Z][A-Z\d]*_[A-Z\d_]+|[\w-]+(?:\.[\w-]+)+|[a-z]+[A-Z]\w*|\w+\(\))\b|--[\w-]+(?:=\S+)?/gu;
const tech = /(?<![\w])(?:C\+\+|C#|Python|JavaScript|TypeScript|Java|Rust|Go|Swift|Kotlin|Lua|Luau|GDScript|Ruby|PHP|HTML|CSS|SQL|React|Vue|Angular|Node\.js|Next\.js|Vite|Docker|Kubernetes|Redis|PostgreSQL|MySQL|GitHub|GitLab|npm|pnpm|Yarn|Blender|After Effects|API|Markdown)(?![\w])/gu;

/** 不把编号、括号或占位符交给服务。按原槽组装，任何片段缺失时放弃本次结果。 */
export function githubTextPlan(sources: string[], options: GitHubReadingOptions) {
    const texts: string[] = [];
    let protectedText = false;
    const plans = sources.map((source, i) => {
        const chunks: Array<string | number> = [];
        const addProse = (s: string) => {
            const trimmed = s.trim();
            if (!/\p{L}/u.test(trimmed)) {chunks.push(s); return;}
            const start = s.indexOf(trimmed);
            chunks.push(s.slice(0, start), texts.length, s.slice(start + trimmed.length));
            texts.push(trimmed);
        };
        const lead = i === 0 && options.prefixes ? prefix.exec(source)?.[0] : undefined;
        let offset = 0;
        if (lead) {chunks.push(lead); offset = lead.length; protectedText = true;}
        // DOM 常把左括号和右括号放进不同的提交链接。
        const end = source.search(/\s*[(（]\s*$/u);
        const limit = end < 0 ? source.length : end;
        for (const match of source.matchAll(options.terms ? new RegExp(identifiers.source + '|' + tech.source, 'gu') : identifiers)) {
            if (match.index < offset) continue;
            if (match[0] === 'Go' && /^Go\s+(?:to|back|ahead|through|for|into|home)\b/u.test(source)) continue;
            addProse(source.slice(offset, match.index));
            chunks.push(match[0]);
            protectedText = true;
            offset = match.index + match[0].length;
        }
        addProse(source.slice(offset, limit));
        if (end >= 0) {chunks.push(source.slice(end)); protectedText = true;}
        return chunks;
    });
    return {
        texts, protectedText,
        apply(values: readonly string[]): string[] {
            if (values.length !== texts.length || values.some(s => !s.trim())) return [];
            return plans.map(parts => parts.map(p => typeof p === 'number' ? values[p] : p).join(''));
        },
    };
}
