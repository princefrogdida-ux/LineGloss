/**
 * @file src/core/translation/freeRichText.ts
 * 文件职责：为免费服务的富文本整段翻译提供可识别的内部边界，区分普通网页文字和需要格式对齐的请求。
 * 主要内容：将编号边界映射到不含网址或原文属性的固定 a 或 span，按引擎返回的顺序还原配对编号；纯文本线路沿用原有编号。
 * 模块边界：不读取页面或配置，不复制网页属性。传输层先转义原始文字，解码前先剥离传输标签，最终结构由 richText 严格校验。
 */
const boundary = /⟪(\/?)f([ar])([1-9]\d?)⟫/gu;

// 仅模板生成器包装整段。普通页面即使在讲解 ⟪fa1⟫ 的用法，也不应切换翻译线路。
const prefix = '\uE000FR1\uE001';
const suffix = '\uE000/FR1\uE001';

export function isFreeRichText(text: string): boolean {
    if (!text.startsWith(prefix) || !text.endsWith(suffix)) return false;
    const stack: string[] = [];
    const seen = new Set<string>();
    // 同一范围可能折叠多个嵌套样式，编号允许跳号，但不允许重用、交叉或残缺。
    for (const match of text.matchAll(/⟪(\/?)f([ar])([1-9]\d?)⟫|[⟪⟫]/gu)) {
        const [, close, kind, id] = match;
        if (!id || Number(id) > 32) return false;
        const key = kind + id;
        if (close) {
            if (stack.pop() !== key) return false;
        } else {
            if (seen.has(id)) return false;
            seen.add(id);
            stack.push(key);
        }
    }
    return seen.size > 0 && stack.length === 0;
}

function unwrap(text: string): string {
    return text.slice(prefix.length, -suffix.length);
}

export function asFreeRichText(text: string, ranges: readonly {tag: string}[]): string {
    return prefix + text.replace(/⟪(\/?)([1-9]\d?)⟫/gu, (_, slash: string, id: string) =>
        '⟪' + slash + (ranges[Number(id) - 1]!.tag === 'a' ? 'fa' : 'fr') + id + '⟫') + suffix;
}

export function asPlainMarkers(text: string): string {
    return isFreeRichText(text) ? unwrap(text).replace(boundary, '⟪$1$3⟫') : text;
}

/** 仅对已经转义的输入展开固定标记；数字是唯一允许进入属性的动态内容。 */
export function encodeFreeRichHtml(escaped: string): string {
    if (!isFreeRichText(escaped)) return escaped;
    return unwrap(escaped).replace(boundary, (_, slash: string, kind: string, id: string) => {
        const tag = kind === 'a' ? 'a' : 'span';
        return slash ? '</' + tag + '>' : '<' + tag + ' id="fr' + id + '">';
    });
}

/** 在 HTML 实体解码之前处理引擎的包装，不能将正文中的 &lt;span&gt; 当成协议。 */
export function decodeFreeRichHtml(source: string, html: string): string {
    if (!isFreeRichText(source)) return html;
    const stack: {tag: string; id: string}[] = [];
    // 部分网页翻译入口替换引号，或只返回 <id=“fr1”>。只从本地编号找回预期类型。
    const result = html.replace(/<[^<>]*>/gu, tag => {
        const open = /^<\s*(?:(a|span)\s+)?id\s*=\s*["'“‘]fr([1-9]\d?)["'”’]\s*>$/iu.exec(tag);
        if (open) {
            const id = open[2]!;
            const expected = source.includes('⟪fa' + id + '⟫') ? 'a' : 'span';
            if (!source.includes('⟪fr' + id + '⟫') && expected === 'span' ||
                open[1] && open[1].toLowerCase() !== expected) return '⟪?⟫';
            stack.push({tag: expected, id});
            return '⟪' + id + '⟫';
        }
        const close = /^<\/(a|span)\s*>$/iu.exec(tag);
        if (close) {
            const last = stack.pop();
            return last?.tag === close[1]!.toLowerCase() ? '⟪/' + last.id + '⟫' : '⟪?⟫';
        }
        return '';
    });
    // 部分引擎会把句末标点、并列连词或专名后的说明一并塞进链接。只调整边界，保持整句文字不变。
    const links = new Map<string, string>();
    for (const link of source.matchAll(/⟪fa([1-9]\d?)⟫([^⟪⟫]+)⟪\/fa\1⟫/gu)) links.set(link[1]!, link[2]!);
    return result.replace(/⟪([1-9]\d?)⟫([^⟪⟫]+)⟪\/\1⟫/gu, (token, id: string, text: string, at: number) => {
        const original = links.get(id);
        if (!original || !text.trim()) return token;
        let label = text.trim();
        if (!/\p{P}$/u.test(original)) label = label.replace(/[。！？、，；：,;:!?]+$/u, '');
        if (/^\s*⟪\d+⟫/u.test(result.slice(at + token.length)) && source.includes('⟪/fa' + id + '⟫ and ')) {
            label = label.replace(/[和及]$/u, '');
        }
        if (/^[A-Z]{2,}[A-Z0-9]*$/u.test(original) && label.startsWith(original) &&
            !/^[a-z0-9]/iu.test(label.slice(original.length))) label = original;
        if (!label) return token;
        const start = text.indexOf(label);
        return text.slice(0, start) + '⟪' + id + '⟫' + label + '⟪/' + id + '⟫' + text.slice(start + label.length);
    });
}
