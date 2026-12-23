/**
 * @file src/features/full-page-translation/content/liveTextTranslation.ts
 * 文件职责：按候选类型、展示模式和识别范围选择文本槽请求，保留异步提交所需的来源与译文快照。
 * 主要内容：合并当前范围的网站禁译覆盖，精确相同译文和有同目标或排除语言证据的排版回显保留原文且不重复展示；冻结整个请求与回退链路的配置，为正文双语构造文本快照，对富文本优先单段请求并复用完整响应，仅在无法安全重放时合批补充片段，对可无损拍平的多槽候选重建整段原文并整块请求、整段译文回填首个槽位，对含行内代码或其他无法拍平的多槽候选在逐槽回退前完成整段语言预检跳过，为交互控件和仅译文模式构造带前后缀的实时 Text 槽结果，为按钮型 input 构造属性替换结果，统一传递取消、重试、范围与会话参数。
 * 模块边界：本文件不管理 DOM 状态、不决定候选、不监听 mutation；runtime 负责 generation 校验和最终渲染。
 */
import {
    alignRichText, compactRichText, createRichTextTemplate, extractRichTextLabels, projectRichTextSlots, readRichTextResponse,
    recoverRichText, type RichTextTranslation,
} from '@/src/core/translation/richText';
import {githubTextPlan, type GitHubReadingOptions} from '@/src/core/translation/githubRegions';
import {asFreeRichText} from '@/src/core/translation/freeRichText';
import {
    buildWholeBlockTranslationSource,
    collectLiveTranslationTextSlots,
    createInlineCodePacket,
    createTranslationSourceSnapshot,
    getCurrentTranslationCore,
    getTranslatableControlValueAttribute,
    normalizeParagraphTranslationSource,
    normalizeTranslationText,
} from '@/src/core/translation/public';
import type {InlineCodePacket, TranslationScope, TranslationTextProtectionOptions} from '@/src/core/translation/public';
import {shouldSkipTranslationForTarget} from '@/src/core/language/detect';
import {extractTranslationText} from '@/src/core/translation/text';
import {hasDistinctTargetTranslation as hasDistinctTranslation} from '@/src/core/translation/targetResult';
import {isClearlyWrongLanguageResponse, isUnchangedTranslationResponse} from '@/src/core/translation/resultValidation';
import type {TranslationQueueSession} from '@/src/services/translation/queue';
import {copyFullPageTranslationConfigSnapshot} from './translationConfigSnapshot';
import {isPersonalCorrectionEnabled, lookupPersonalCorrection, type PersonalCorrectionSnapshot} from './personalCorrections';
import * as translationRequest from './translationRequest';
import type {
    FullPageTranslationConfigSnapshot,
    FullPageTranslationSessionCache,
} from './translationRequest';

export interface LiveTextTranslationResult {
    kind: 'live-text';
    complete: boolean;
    changed: boolean;
    sources: readonly string[];
    translations: readonly string[];
    nodes: readonly Text[];
    slots: readonly {node: Text; text: string}[];
}

export interface ControlValueTranslationResult {
    kind: 'control-value';
    /** 承载按钮标签的属性名；恢复原文与复验都以同一属性为准。 */
    attribute: string;
    complete: boolean;
    changed: boolean;
    sources: readonly string[];
    translations: readonly string[];
    /** 写回宿主属性的最终文本。 */
    text: string;
}

/** 宿主以 pre 系列保留源码换行时，文本里的换行也是可见断行，整段原文需要原样保留。 */
function preservesSourceNewlines(node: HTMLElement): boolean {
    try {
        const whiteSpace = node.ownerDocument.defaultView?.getComputedStyle(node).whiteSpace ?? '';
        return /^(?:pre|pre-wrap|pre-line|break-spaces)$/u.test(whiteSpace);
    } catch {
        return false;
    }
}

/**
 * 把多槽候选改成一次整块请求：整段原文作为单个 origin 送出，整段译文落到首个槽位、
 * 其余槽位留空，由 applyTranslationsToSnapshot 按纯文本渲染。仅对没有独立语义的
 * 包装执行这个优化。富文本继续走原有的多槽批量请求，链接地址和标签留在本地。
 * 返回 null 表示整块请求不可用，调用方仍按槽位请求；译文与原段相同时返回原文数组，
 * 让上层直接判定为未变化，不再重复请求。
 */
async function translateSnapshotAsWholeBlock(
    node: HTMLElement,
    origins: readonly string[],
    source: string | null,
    snapshot: FullPageTranslationConfigSnapshot,
    signal?: AbortSignal,
    queueSession?: TranslationQueueSession,
    fullPageSession?: FullPageTranslationSessionCache,
    forceFailedRequest = false,
): Promise<string[] | null> {
    if (!source) return null;
    const [translation = ''] = await translationRequest.translateTextSlots(
        [source], snapshot, signal, queueSession, fullPageSession, forceFailedRequest,
        ...(snapshot.enableAIContext || (fullPageSession && snapshot.enableAIMultiSegment) ? [node] : []),
    );
    if (!normalizeTranslationText(translation)) return null;
    if (!hasDistinctTranslation(source, translation, snapshot.targetLanguage, snapshot.excludedLanguages)) return [...origins];
    return origins.map((_, index) => index === 0 ? translation : '');
}

/**
 * 按钮型 input 没有可写入的 Text 节点，只能整体替换属性文本。
 * 这与其他控件的产品语义一致：按钮尺寸由宿主样式钉死，只呈现译文，不做双语对照。
 */
export async function translateControlValue(
    node: HTMLElement,
    attribute: string,
    snapshot: FullPageTranslationConfigSnapshot,
    signal?: AbortSignal,
    queueSession?: TranslationQueueSession,
    fullPageSession?: FullPageTranslationSessionCache,
    forceFailedRequest = false,
): Promise<ControlValueTranslationResult> {
    const source = node.getAttribute(attribute) ?? '';
    const translations = await translationRequest.translateTextSlots(
        [source], snapshot, signal, queueSession, fullPageSession, forceFailedRequest,
        ...(snapshot.enableAIContext || (fullPageSession && snapshot.enableAIMultiSegment) ? [node] : []),
    );
    const text = translations[0] ?? source;
    return {
        kind: 'control-value',
        attribute,
        complete: translations.length === 1,
        changed: hasDistinctTranslation(source, text, snapshot.targetLanguage, snapshot.excludedLanguages),
        sources: [source],
        translations,
        text,
    };
}

export async function translateLiveText(
    node: HTMLElement,
    snapshot: FullPageTranslationConfigSnapshot,
    signal?: AbortSignal,
    queueSession?: TranslationQueueSession,
    fullPageSession?: FullPageTranslationSessionCache,
    protectionOptions?: TranslationTextProtectionOptions,
    forceFailedRequest = false,
    scope?: TranslationScope,
    github?: GitHubReadingOptions,
): Promise<LiveTextTranslationResult> {
    protectionOptions = getCurrentTranslationCore(scope).textOptions(protectionOptions);
    const parts = collectLiveTranslationTextSlots(
        node,
        getCurrentTranslationCore(scope).shouldStayOriginal,
        undefined,
        protectionOptions,
    );
    if (parts.length === 0) return {
        kind: 'live-text',
        complete: false,
        changed: false,
        sources: [],
        translations: [],
        nodes: [],
        slots: [],
    };

    const origins = parts.map((part) => part.source);
    const preserveNewlines = preservesSourceNewlines(node);
    const requestOrigins = origins.map((origin) => normalizeParagraphTranslationSource(origin, preserveNewlines));
    const plan = github && githubTextPlan(requestOrigins, github);
    const response = await translationRequest.translateTextSlots(
        plan ? plan.texts : requestOrigins,
        snapshot,
        signal,
        queueSession,
        fullPageSession,
        forceFailedRequest,
        ...(snapshot.enableAIContext || (fullPageSession && snapshot.enableAIMultiSegment) ? [node] : []),
    );
    const translations = plan ? plan.apply(response) : response;
    const changed = translations.some((translation, index) =>
        hasDistinctTranslation(requestOrigins[index]!, translation, snapshot.targetLanguage, snapshot.excludedLanguages),
    );

    return {
        kind: 'live-text',
        complete: translations.length === origins.length,
        changed,
        sources: origins,
        translations,
        nodes: parts.map((part) => part.node),
        slots: parts.map((part, index) => ({
            node: part.node,
            text: `${part.prefix}${translations[index] ?? part.source}${part.suffix}`,
        })),
    };
}

export type TranslationResult = (LiveTextTranslationResult | ControlValueTranslationResult | {
    kind: 'snapshot';
    sources: readonly string[];
    translations: readonly string[];
    inlineCodePacket?: InlineCodePacket;
    richText?: RichTextTranslation;
    staleInlineCode?: true;
}) & {personalCorrection?: PersonalCorrectionSnapshot};

function shiftedOpeningLink(source: string, rich: RichTextTranslation): boolean {
    if (!source.startsWith('【1】') || source.search(/ - |—/u) <= source.indexOf('【/1】')) return false;
    return rich.parts.slice(0, rich.parts.indexOf(1)).some(part => typeof part === 'string' && / - |—/u.test(part));
}

/** 统一冻结候选范围；异步期间其他会话的范围变化不能改变本次请求的文本槽。 */
export async function createTranslationRequest(
    node: HTMLElement,
    kind: 'content' | 'control',
    mode: 'bilingual' | 'single',
    snapshot: FullPageTranslationConfigSnapshot,
    signal?: AbortSignal,
    queueSession?: TranslationQueueSession,
    fullPageSession?: FullPageTranslationSessionCache,
    protectionOptions?: TranslationTextProtectionOptions,
    forceFailedRequest = false,
    scope?: TranslationScope,
    getIgnoredArtifact?: () => Element | undefined,
    github?: GitHubReadingOptions,
): Promise<TranslationResult> {
    const core = getCurrentTranslationCore(scope);
    protectionOptions = core.textOptions(protectionOptions);
    snapshot = copyFullPageTranslationConfigSnapshot(snapshot);
    const controlValueAttribute = getTranslatableControlValueAttribute(node);
    if (controlValueAttribute) {
        return translateControlValue(node, controlValueAttribute, snapshot, signal,
            queueSession, fullPageSession, forceFailedRequest);
    }
    if (kind === 'control' || mode === 'single') {
        return translateLiveText(node, snapshot, signal, queueSession, fullPageSession,
            protectionOptions, forceFailedRequest, scope, github);
    }
    const parts = collectLiveTranslationTextSlots(node, core.shouldStayOriginal,
        undefined, protectionOptions);
    const origins = parts.map((part) => part.source);
    if (origins.length === 0) return {kind: 'snapshot', sources: [], translations: []};
    const preserveNewlines = preservesSourceNewlines(node);
    const requestOrigins = origins.map((origin) => normalizeParagraphTranslationSource(origin, preserveNewlines));
    let source: string | null = null;
    let inlineCodePacket: InlineCodePacket | null = null;
    let preserveInline = false;
    let template: ReturnType<typeof createRichTextTemplate>;
    if (origins.length > 1 || (import.meta.env.BROWSER !== 'userscript' && isPersonalCorrectionEnabled())) {
        const skeleton = createTranslationSourceSnapshot(node, core.shouldStayOriginal, undefined,
            protectionOptions, core.shouldOmitFromTranslation);
        const sameSlots = skeleton.slots.length === origins.length && skeleton.slots.every((slot, index) => slot.source === origins[index]);
        if (sameSlots) {
            source = origins.length === 1 && !skeleton.clone.firstElementChild
                ? requestOrigins[0]! : buildWholeBlockTranslationSource(skeleton, {preserveNewlines});
            // 保留校订的整段匹配键，绝不把 href、标签或网页属性放入请求。
            preserveInline = Boolean(source && origins.length > 1 && skeleton.clone?.querySelector(
                'a[href],abbr,b,bdi,bdo,br,cite,data,del,dfn,em,font,i,ins,kbd,mark,q,ruby,s,samp,small,strong,sub,sup,time,u,var,span[style],span[dir]',
            ));
            if (preserveInline && source) template = createRichTextTemplate(skeleton, source);
        }
        if (!source && sameSlots) {
            inlineCodePacket = createInlineCodePacket(node, skeleton, core.shouldStayOriginal, {
                targetLanguage: snapshot.targetLanguage, protectionOptions, getIgnoredArtifact,
            });
        }
    }
    const personalCorrection = import.meta.env.BROWSER !== 'userscript' && source
        ? await lookupPersonalCorrection(node, source, snapshot.sourceLanguage, snapshot.targetLanguage, signal) : undefined;
    if (personalCorrection?.translation) return {kind: 'snapshot', sources: origins,
        translations: origins.map((_, index) => index === 0 ? personalCorrection.translation! : ''), personalCorrection};
    const finish = (translations: readonly string[]): Extract<TranslationResult, {kind: 'snapshot'}> => ({kind: 'snapshot', sources: origins, translations,
        ...(import.meta.env.BROWSER !== 'userscript' && personalCorrection ? {personalCorrection: {...personalCorrection, baseline: [...translations]}} : {})});
    if (github) {
        const plan = githubTextPlan(requestOrigins, github);
        if (plan.protectedText) {
            const values = await translationRequest.translateTextSlots(plan.texts, snapshot, signal, queueSession,
                fullPageSession, forceFailedRequest, node);
            return finish(plan.apply(values));
        }
    }
    // 单独带格式的句末标点不作为翻译单元。按目标语句尾还原两个槽位，保留相邻整句的合批能力。
    const punctuationOnly = preserveInline && origins.length === 2 && /^[.!?。！？…]+$/u.test(origins[1]!);
    if (parts.length > 1 && (!preserveInline || punctuationOnly)) {
        const wholeBlock = await translateSnapshotAsWholeBlock(node, origins, source, snapshot, signal, queueSession,
            fullPageSession, forceFailedRequest);
        if (wholeBlock && punctuationOnly && wholeBlock[1] === '') {
            const text = wholeBlock[0]!.trimEnd();
            const suffix = /[.!?。！？…]+$/u.exec(text);
            const body = suffix ? text.slice(0, suffix.index) : text;
            return finish(body ? [body, suffix?.[0] ?? origins[1]!] : origins);
        }
        if (wholeBlock) return finish(wholeBlock);
    }
    if (inlineCodePacket) {
        let languageSkipped = false;
        const translated = await translationRequest.tryTranslateInlineCodeSentence(inlineCodePacket.source,
            inlineCodePacket.decode, snapshot, signal, queueSession, inlineCodePacket.isCurrent,
            () => { languageSkipped = true; });
        if (!inlineCodePacket.isCurrent()) return {kind: 'snapshot', sources: origins, translations: [], staleInlineCode: true};
        if (languageSkipped) return finish(origins);
        if (translated?.length === origins.length &&
            !isUnchangedTranslationResponse(origins.join(' '), translated.join(' ')) &&
            !isClearlyWrongLanguageResponse(origins.join(' '), translated.join(' '), snapshot.targetLanguage) &&
            translated.some((text, index) => hasDistinctTranslation(origins[index]!, text, snapshot.targetLanguage, snapshot.excludedLanguages))) {
            return {kind: 'snapshot', sources: origins, translations: translated, inlineCodePacket};
        }
    } else if (parts.length > 1 && (!source || preserveInline)) {
        const detectionText = extractTranslationText(node, core.shouldStayOriginal, undefined,
            {...protectionOptions, includeInlineCodeForLanguage: true});
        if (shouldSkipTranslationForTarget(detectionText, snapshot.targetLanguage, snapshot.excludedLanguages)
            || ('shouldSkipTranslationWithEvidence' in translationRequest
                && await translationRequest.shouldSkipTranslationWithEvidence(detectionText, snapshot.targetLanguage, snapshot.excludedLanguages, signal))) {
            return finish(origins);
        }
    }
    const request = (texts: string[]) => translationRequest.translateTextSlots(texts, snapshot, signal, queueSession,
        fullPageSession, forceFailedRequest,
        ...(snapshot.enableAIContext || (fullPageSession && snapshot.enableAIMultiSegment) ? [node] : []));
    if (!template || !source || punctuationOnly) {
        const translations = await request(requestOrigins);
        if (!preserveInline) return finish(translations);
        if (translations.length !== origins.length) return finish([]);
        return finish(translations.map((text, index) => normalizeTranslationText(text) ? text : origins[index]!));
    }

    // 优先只请求一个带边界的完整段落。网络失败与取消沿用原请求策略，不因失败额外重试。
    const contextual = source;
    const usable = (text: string) => normalizeTranslationText(text) &&
        !isUnchangedTranslationResponse(contextual, text) &&
        !isClearlyWrongLanguageResponse(contextual, text, snapshot.targetLanguage);
    const free = snapshot.service === 'freeTranslation';
    const marked = compactRichText(template);
    const tagged = await request([free ? asFreeRichText(marked, template.ranges) : marked]);
    const response = tagged.length === 1 ? tagged[0]?.trim() : undefined;
    const decoded = response ? readRichTextResponse(template, response) : undefined;
    // 服务偶尔把破折号前的首个链接移到后一分句。保留整句但不采用该错误链接的定位提示。
    const crossedClause = free && decoded && shiftedOpeningLink(template.marked, decoded);
    let rich = decoded && !crossedClause && usable(decoded.text) ? decoded : undefined;
    // 只修补能够对应到单个原链接、且明显残留英文短语或数量词的中文译文。
    // 专名、缩写、非链接正文不动，一批补译失败仍保留原来的整段结果。
    if (free && rich && /^zh\b/iu.test(snapshot.targetLanguage)) {
        const parts = [...rich.parts];
        const repairs = new Map<number, string>();
        for (const [i, text] of parts.entries()) {
            const id = parts[i - 1];
            if (typeof text !== 'string' || typeof id !== 'number' || parts[i + 1] !== -id) continue;
            const range = template.ranges[id - 1]!;
            if (range.tag !== 'a' || range.first !== range.last) continue;
            const label = requestOrigins[range.first]!;
            // 谓语可能已移到链接外，只剩英文数量。保留语序，不再重复插入完整谓语。
            const quantity = /^(one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:can|could|are|were|have|of|will)\b/u.exec(label);
            if (quantity) {
                const number = 'one two three four five six seven eight nine ten'.split(' ').indexOf(quantity[1]!) + 1;
                parts[i] = text.replace(new RegExp('\\b' + quantity[1] + '\\b', 'gu'), String(number));
            } else {
                const copy = /\b[a-z]+ (?:and|or|the|of|to|for|with) [a-z]+\b/iu.exec(text);
                if (copy && label.includes(copy[0])) repairs.set(i, label);
            }
        }
        if (repairs.size) {
            const labels = [...new Set(repairs.values())];
            const replacements = await request(labels).catch(error => {
                if (signal?.aborted || error?.name === 'AbortError') throw error;
                return [];
            });
            for (const [i, label] of repairs) {
                const replacement = replacements[labels.indexOf(label)];
                if (replacement && /\p{Script=Han}/u.test(replacement) && !/[⟪⟫【】<>]/u.test(replacement)) parts[i] = replacement;
            }
        }
        rich = {...rich, parts, text: parts.filter(part => typeof part === 'string').join('')};
    }
    const projected = rich && projectRichTextSlots(template, rich, origins.length);
    if (projected) return {...finish(projected), richText: rich};
    // 已拿到完整译文且可在段落直属文本槽内重放时，切换仅译文也无需逐词补译。
    // 不能把整段挂到原链接或强调元素下，否则会改变链接范围。
    if (free && rich && parts[0]!.node.parentElement === node) {
        return {...finish(origins), richText: {...rich, replayAsBlock: true}};
    }

    // 格式被完全移除，但没有残留编号或括号时，直接保留整句，省去一次整段补译。
    // 可靠但换序的译文只补单语重放缺少的片段。去重并合批，标点留在本地。
    const plain = crossedClause && usable(decoded.text) ? decoded.text
        : !decoded && response && !/[\p{N}⟪⟫【】《》<>\[\]/／]/u.test(response) && usable(response)
            ? response : undefined;
    const labels = rich ? extractRichTextLabels(template, rich) : new Map<number, string>();
    const unique = [...new Set(requestOrigins.filter((text, i) => !labels.has(i) && !/^\p{P}+$/u.test(text)))];
    const offset = rich || plain ? 0 : 1;
    const pending = offset ? [contextual, ...unique] : unique;
    const fallback = pending.length ? await request(pending) : [];
    if (fallback.length !== unique.length + offset) return finish([]);
    const bySource = new Map(unique.map((text, i) => [text, fallback[i + offset]!]));
    const slots = requestOrigins.map((text, i) => {
        const value = labels.get(i) ?? bySource.get(text);
        return value && normalizeTranslationText(value) ? value : origins[i]!;
    });
    if (rich) return {...finish(slots), richText: rich};
    const whole = plain ?? fallback[0]!.trim();
    if (!usable(whole) || /[⟪⟫]|【\s*\/?\d+\s*】/u.test(whole)) return finish(slots);
    const recovered = alignRichText(template, whole, slots)
        ?? recoverRichText(template, whole, slots, requestOrigins, crossedClause ? undefined : response);
    const richText = free && recovered.references?.length ? {...recovered, showLinkLabels: true} : recovered;
    return {...finish(slots), richText};
}
