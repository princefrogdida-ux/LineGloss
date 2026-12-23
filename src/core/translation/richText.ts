/**
 * @file src/core/translation/richText.ts
 * 文件职责：让整段译文按目标语言的语序携带原网页的链接与强调，不把网页标签和属性发送给翻译服务。
 * 主要内容：合并相同的行内边界，用整段响应还原嵌套和顺序，复用可映射的重放槽，并在标记损坏时按唯一词组恢复。
 * 模块边界：只处理脱离页面的本地骨架。译文一律创建文本节点，元素和属性只从提交时的原文快照取得，仍需经过渲染器的白名单。
 */
/** 仅依赖富文本需要的节点和原文；序列化器负责维护完整槽位及首尾空白。 */
interface RichTextSnapshot {
    readonly clone: HTMLElement;
    readonly slots: readonly {readonly node: Text; readonly source: string}[];
}

interface RangeInfo {first: number; last: number; parent: number; tag: string}
interface Boundary {start: number; end: number}
/** 正数打开原文元素，负数关闭。字符串始终是普通文字，禁止解析为 HTML。 */
export interface RichTextTranslation {
    readonly shape: string;
    readonly parts: readonly (number | string)[];
    readonly text: string;
    readonly references?: readonly number[];
    /** 免费服务的未定位链接保留可读的原始标题，不能把未知链接猜到其他译词上。 */
    readonly showLinkLabels?: boolean;
    /** 链接换序时，在原段的普通文本槽内重放整段安全骨架。 */
    readonly replayAsBlock?: boolean;
}

function collectRanges(snapshot: RichTextSnapshot) {
    const elements: Element[] = [];
    const ranges: RangeInfo[] = [];
    const indices = new Map<Element, number>();
    for (const [index, slot] of snapshot.slots.entries()) {
        const chain: Element[] = [];
        for (let el = slot.node.parentElement; el && el !== snapshot.clone; el = el.parentElement) {
            if (chain.length >= 24) return;
            chain.push(el);
        }
        let parent = 0;
        for (const el of chain.reverse()) {
            if (el.localName === 'span' && !el.hasAttribute('style') && !el.hasAttribute('dir')) continue;
            let id = indices.get(el);
            if (!id) {
                if (ranges.length >= 32) return;
                id = elements.push(el);
                indices.set(el, id);
                ranges.push({first: index, last: index, parent, tag: el.localName});
            }
            ranges[id - 1]!.last = index;
            parent = id;
        }
    }
    if (!ranges.length) return;
    return {ranges, elements, shape: JSON.stringify(ranges)};
}

interface TextTemplate {
    ranges: RangeInfo[];
    shape: string;
    marked: string;
}

// 只接受已由 buildWholeBlockTranslationSource 确认可合并的段落。保留换行、公式等特殊骨架原有的处理路径。
export function createRichTextTemplate(snapshot: RichTextSnapshot, source: string): TextTemplate | undefined {
    if (source.length > 4000 || snapshot.slots.length > 80 || /[\r\n【】⟪⟫]|(?:\[|《|<<)\s*[/／]?\s*[0-9０-９]+/u.test(source) ||
        snapshot.clone.querySelector('br,wbr,sub,sup')) return;
    const structure = collectRanges(snapshot);
    if (!structure) return;
    const {ranges, shape} = structure;
    let cursor = 0;
    let marked = '';
    for (const [i, slot] of snapshot.slots.entries()) {
        const text = slot.source.replace(/\s+/gu, ' ');
        const start = source.indexOf(text, cursor);
        if (start < 0 || source.slice(cursor, start).trim()) return;
        marked += source.slice(cursor, start);
        ranges.forEach((range, j) => {if (range.first === i) marked += '【' + (j + 1) + '】';});
        marked += text;
        for (let j = ranges.length - 1; j >= 0; j--) {
            if (ranges[j]!.last === i) marked += '【/' + (j + 1) + '】';
        }
        cursor = start + text.length;
    }
    if (source.slice(cursor).trim()) return;
    return {ranges, shape, marked};
}

/** 相同文字同时带链接和强调时只传一对边界，标签、嵌套关系和 href 均留在本地。 */
export function compactRichText(template: TextTemplate): string {
    return template.marked.replace(/【(\/?)(\d+)】/gu, (_, slash: string, raw: string) => {
        const id = Number(raw);
        const range = template.ranges[id - 1]!;
        const parent = template.ranges[range.parent - 1];
        return parent && range.first === parent.first && range.last === parent.last ? '' : '⟪' + slash + id + '⟫';
    });
}

/** 仅规范化边界本身，不对服务返回的正文做全局字符替换；结构检查统一交给 decodeRichText。 */
export function readRichTextResponse(template: TextTemplate, response: string): RichTextTranslation | undefined {
    const groups = new Map<number, number[]>();
    template.ranges.forEach((range, index) => {
        const parent = template.ranges[range.parent - 1];
        const ids = parent && range.first === parent.first && range.last === parent.last
            ? groups.get(range.parent)! : [];
        ids.push(index + 1);
        groups.set(index + 1, ids);
    });
    // 少数服务仅保留开头编号和末尾的右括号。只补齐中间没有其他边界的一对。
    let marked = response.trim().replace(/⟪([1-9]\d?)⟫([^⟪⟫]+)⟫/gu, '⟪$1⟫$2⟪/$1⟫');
    // 个别服务连括号一起剥掉。仅当原文无数字、分数或路径，且至少两对编号可交叉核验时尝试。
    // 所有数字都要参加下面的完整结构校验，年份、版本号、孤立数字会使整次尝试失效。
    if (!/[⟪⟫【】《》<>\[\]]/u.test(marked) && /\/[1-9]\d?.*\/[1-9]/u.test(marked) &&
        !/[\p{N}/／]/u.test(template.marked.replace(/【\/?\d+】/gu, ''))) {
        marked = marked.replace(/\/?\d+/gu, token => '⟪' + token + '⟫');
    }
    const canonical = marked.replace(
        /(?:⟪|《|<<|【|\[)\s*([/／]?)\s*([0-9０-９]{1,2})\s*(?:⟫|》|>>|】|\])/gu,
        (_, slash: string, raw: string) => {
            const id = Number(raw.normalize('NFKC'));
            const ids = groups.get(id);
            if (!ids || ids[0] !== id) return '【?】';
            return slash ? [...ids].reverse().map(n => '【/' + n + '】').join('') : ids.map(n => '【' + n + '】').join('');
        });
    if (/[⟪⟫]|(?:<<|《)\s*[/／]?\s*[0-9０-９]/u.test(canonical)) return;
    // 只清理边界两侧汉字或中文标点之间的空白，保留英文单词间隔和正文内部空白。
    const joined = canonical.replace(
        /([\p{Script=Han}，。！？、：；])([ \t\u00a0]*(?:【\/?\d+】[ \t\u00a0]*)+)(?=[\p{Script=Han}，。！？、：；])/gu,
        (_, before: string, boundary: string) => before + boundary.replace(/\s/gu, ''));
    return decodeRichText(template, joined);
}

/**
 * 格式顺序与原文相同时直接生成仅译文模式的重放槽，不再请求每个片段。
 * 译文移动了元素或多出文字时不把它硬塞到原链接上，交给独立槽位备份。
 */
export function projectRichTextSlots(template: TextTemplate, rich: RichTextTranslation, count: number): string[] | undefined {
    const slots = new Array<string>(count).fill('');
    let cursor = 0;
    for (const part of rich.parts) {
        if (typeof part === 'string') {
            if (!part.trim()) continue;
            if (cursor >= count) return;
            slots[cursor++] = part.trim();
        } else {
            const range = template.ranges[Math.abs(part) - 1]!;
            const next = part > 0 ? range.first : range.last + 1;
            if (next < cursor) return;
            cursor = next;
        }
    }
    // 后续槽位全空是已有的纯文本整段校订约定，不能与富文本混用。
    return slots.slice(1).some(Boolean) ? slots : undefined;
}

/** 兄弟节点换序后仍能复用完整落在单个槽里的标签，不能按标签文字去重，同名链接可能有不同译法。 */
export function extractRichTextLabels(template: TextTemplate, rich: RichTextTranslation) {
    const labels = new Map<number, string>();
    for (const [i, part] of rich.parts.entries()) {
        const id = rich.parts[i - 1];
        if (typeof part !== 'string' || typeof id !== 'number' || id <= 0 || rich.parts[i + 1] !== -id) continue;
        const range = template.ranges[id - 1]!;
        if (range.first === range.last) labels.set(range.first, part.trim());
    }
    return labels;
}

/** 严格校验每一对标记，允许兄弟元素换序，不允许跨父级、丢失、重复、空标签或未识别的标记。 */
export function decodeRichText(template: TextTemplate, marked: string): RichTextTranslation | undefined {
    const parts: (number | string)[] = [];
    const seen = new Set<number>();
    const stack: number[] = [];
    const starts: number[] = [];
    let text = '';
    let cursor = 0;
    const plain = (value: string) => {
        if (value) parts.push(value);
        text += value;
    };
    for (const match of marked.matchAll(/【\s*(\/?)\s*([1-9]\d?)\s*】/gu)) {
        plain(marked.slice(cursor, match.index));
        const id = Number(match[2]);
        if (match[1]) {
            if (stack.pop() !== id || !text.slice(starts.pop()).trim()) return;
            parts.push(-id);
        } else {
            if (seen.has(id) || template.ranges[id - 1]?.parent !== (stack.at(-1) ?? 0)) return;
            seen.add(id);
            stack.push(id);
            starts.push(text.length);
            parts.push(id);
        }
        cursor = match.index + match[0].length;
    }
    plain(marked.slice(cursor));
    if (stack.length || seen.size !== template.ranges.length || /[【】]/u.test(text)) return;
    return {shape: template.shape, parts, text};
}

/** 仅匹配时折叠大小写、全角字母数字和中日韩文字周围的空格，保留原文的 UTF-16 切片偏移。 */
function lookupKey(value: string) {
    const input = value.replace(/[A-ZＡ-Ｚａ-ｚ０-９]/gu, c => c.normalize('NFKC').toLowerCase());
    const offsets: number[] = [];
    const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
    let key = '';
    for (let i = 0; i < input.length; i++) {
        const char = input[i]!;
        if (/\s/u.test(char)) continue;
        if (key && offsets.at(-1)! < i - 1 && !cjk.test(key.at(-1)!) && !cjk.test(char)) {
            key += ' ';
            offsets.push(i - 1);
        }
        key += char;
        offsets.push(i);
    }
    return {key, offsets};
}

/** 只用唯一的完整词组定位，不截取英文单词的一部分，也不把多个同名位置猜成链接。 */
function locate({key, offsets}: ReturnType<typeof lookupKey>, phrase: string): Boundary | undefined {
    const {key: label} = lookupKey(phrase);
    if (!label) return;
    let found: Boundary | undefined;
    for (let start = key.indexOf(label); start >= 0; start = key.indexOf(label, start + 1)) {
        const end = start + label.length;
        // POSTGRES 也是 PostgreSQL 的前缀。应先排除单词内部的命中，再统计完整词组的出现次数。
        if (/^[a-z0-9]/u.test(label) && /[a-z0-9]/u.test(key[start - 1] ?? '') ||
            /[a-z0-9]$/u.test(label) && /[a-z0-9]/u.test(key[end] ?? '')) continue;
        if (found) return;
        found = {start: offsets[start]!, end: offsets[end - 1]! + 1};
    }
    return found;
}

export function alignRichText(template: TextTemplate, text: string, slots: readonly string[]): RichTextTranslation | undefined {
    if (!text || /[【】]/u.test(text)) return;
    const events: {at: number; id: number}[] = [];
    const lookup = lookupKey(text);
    for (const [index, range] of template.ranges.entries()) {
        const point = locate(lookup, slots.slice(range.first, range.last + 1).join(' '));
        if (!point) return;
        events.push({at: point.start, id: index + 1}, {at: point.end, id: -(index + 1)});
    }
    let marked = '';
    let cursor = 0;
    // 同位置先闭合内层，再打开新元素；交叉和重叠由统一解码器拒绝。
    for (const {at, id} of events.sort((a, b) => a.at - b.at || a.id - b.id)) {
        marked += text.slice(cursor, at) + '【' + (id < 0 ? '/' : '') + Math.abs(id) + '】';
        cursor = at;
    }
    return decodeRichText(template, marked + text.slice(cursor));
}

/**
 * 整体标记损坏时，同级链接可能仍有完整标记。仅用出现一次的完整标记对提供候选词，
 * 不把损坏的响应渲染到页面。最终位置仍须从干净的整句中唯一匹配，并排除重叠。
 */
function survivingLabels(response: string) {
    const labels = new Map<number, string>();
    const counts = new Map<number, number>();
    for (const tag of response.matchAll(/⟪\/?([1-9]\d?)⟫/gu)) {
        const id = Number(tag[1]);
        counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    for (const pair of response.matchAll(/⟪([1-9]\d?)⟫([^⟪⟫]+)⟪\/\1⟫/gu)) {
        const id = Number(pair[1]);
        if (counts.get(id) === 2) labels.set(id, pair[2]!);
    }
    return labels;
}

/** 保留可确定的非重叠格式。所有候选都无法确定时才把链接转成段末引用。 */
export function recoverRichText(template: TextTemplate, text: string, slots: readonly string[],
    originals: readonly string[] = [], response = ''): RichTextTranslation {
    const lookup = lookupKey(text);
    const hints = survivingLabels(response);
    const candidates = template.ranges.map((range, i) => {
        const point = locate(lookup, slots.slice(range.first, range.last + 1).join(' '));
        if (point) return point;
        const hint = hints.get(i + 1);
        if (hint && !range.parent) {
            const paired = locate(lookup, hint);
            if (paired) return paired;
        }
        // ACID、PostGIS、路径等在整段中常保留原拼写，单独翻译却可能变成另一个词。
        const original = originals.slice(range.first, range.last + 1).join(' ');
        if (/[a-z0-9]{2}/iu.test(original)) return locate(lookup, original);
    });
    const references: number[] = [];
    const spans: (Boundary & {ids: number[]})[] = [];
    template.ranges.forEach((range, i) => {
        const point = candidates[i];
        // 同一文字上的外链和强调属于同一组。其他词组缺失时也要一起恢复。
        const overlaps = candidates.some((other, j) => point && i !== j && other &&
            point.start < other.end && point.end > other.start &&
            (template.ranges[j]!.first !== range.first || template.ranges[j]!.last !== range.last) &&
            (template.ranges[j]!.tag === 'a' || range.tag !== 'a'));
        if (point && !overlaps) {
            const shared = spans.find(span => span.start === point.start && span.end === point.end);
            if (shared) shared.ids.push(i + 1);
            else spans.push({...point, ids: [i + 1]});
        } else if (range.tag === 'a') references.push(i + 1);
    });
    let cursor = 0;
    const parts: (string | number)[] = [];
    for (const {start, end, ids} of spans.sort((a, b) => a.start - b.start)) {
        if (start > cursor) parts.push(text.slice(cursor, start));
        parts.push(...ids, text.slice(start, end), ...ids.reverse().map(id => -id));
        cursor = end;
    }
    if (cursor < text.length) parts.push(text.slice(cursor));
    return {text, shape: template.shape, parts, references};
}

/** 宿主重挂或切换上下顺序时重建，链接地址取最新值。骨架改变则交还原有的槽位渲染。 */
export function applyRichText(snapshot: RichTextSnapshot, rich: RichTextTranslation): boolean {
    const structure = collectRanges(snapshot);
    if (!structure || structure.shape !== rich.shape) return false;
    const doc = snapshot.clone.ownerDocument;
    const fragment = doc.createDocumentFragment();
    let parent: Node = fragment;
    for (const part of rich.parts) {
        if (typeof part === 'string') parent.appendChild(doc.createTextNode(part));
        else if (part > 0) parent = parent.appendChild(structure.elements[part - 1]!.cloneNode(false));
        else parent = parent.parentNode!;
    }
    rich.references?.forEach((id, index) => {
        const original = structure.elements[id - 1]!;
        if (!original.hasAttribute('href')) return;
        const link = original.cloneNode(false) as HTMLAnchorElement;
        link.title = original.textContent?.trim() || link.title;
        if (rich.showLinkLabels) {
            link.textContent = link.title;
            fragment.appendChild(doc.createTextNode(' · '));
            fragment.appendChild(link);
            return;
        }
        link.textContent = '[' + (index + 1) + ']';
        const note = doc.createElement('sup');
        note.appendChild(link);
        fragment.appendChild(note);
    });
    snapshot.clone.replaceChildren(fragment);
    return true;
}
