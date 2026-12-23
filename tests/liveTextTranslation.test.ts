import {githubOptions} from '@/src/core/translation/githubRegions';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {asFreeRichText} from '@/src/core/translation/freeRichText';

const runtime = vi.hoisted(() => ({
    slots: [] as Array<{node: Text; prefix: string; source: string; suffix: string}>,
    translations: [] as string[],
    translateTextSlots: vi.fn(),
    tryTranslateInlineCodeSentence: vi.fn(),
    shouldSkipTranslationWithEvidence: vi.fn(),
    getCurrentTranslationCore: vi.fn(() => ({shouldStayOriginal: () => false, textOptions: (options?: import('@/src/core/translation/public').TranslationTextProtectionOptions) => options})),
}));

vi.mock('@/src/core/translation/public', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/src/core/translation/public')>();
    return {
        collectLiveTranslationTextSlots: () => runtime.slots,
        getCurrentTranslationCore: runtime.getCurrentTranslationCore,
        // 属性型按钮标签的安全边界由 core 唯一定义，测试不复制其判定规则。
        getTranslatableControlValueAttribute: actual.getTranslatableControlValueAttribute,
        normalizeTranslationText: actual.normalizeTranslationText,
        // 整块请求的骨架判定只由 core 定义，这里直接复用真实实现。
        createTranslationSourceSnapshot: actual.createTranslationSourceSnapshot,
        buildWholeBlockTranslationSource: actual.buildWholeBlockTranslationSource,
        createInlineCodePacket: actual.createInlineCodePacket,
        normalizeParagraphTranslationSource: actual.normalizeParagraphTranslationSource,
    };
});

// 请求单元测试不启动浏览器配置存储；个人校订另有真实请求套件。
vi.mock('@/src/services/config/store', () => ({config: {personalCorrectionsEnabled: false}}));

vi.mock('@/src/features/full-page-translation/content/translationRequest', () => ({
    translateTextSlots: runtime.translateTextSlots,
    tryTranslateInlineCodeSentence: runtime.tryTranslateInlineCodeSentence,
    shouldSkipTranslationWithEvidence: runtime.shouldSkipTranslationWithEvidence,
}));

import {parseHTML} from 'linkedom';
import {createTranslationRequest, translateControlValue, translateLiveText} from '@/src/features/full-page-translation/content/liveTextTranslation';
// 真实槽位收集器绕过上方对 public 的替身，让请求槽与 DOM 骨架保持一致。
import {collectLiveTranslationTextSlots as collectRealSlots} from '@/src/core/translation/serialization';

const snapshot = {service: 'microsoft', model: 'default', thinking: false, sourceLanguage: 'en', targetLanguage: 'zh',
    useCache: true, enableAIContext: false, enableAIMultiSegment: false, enableNativeBatch: true, displayMode: 'single' as const, style: 0};
// 旧调用方可省略 AI 预算；请求入口必须补齐默认值后再将完整快照交给翻译层。
const requestSnapshot = {...snapshot, aiMultiSegmentMaxSegments: 8, aiMultiSegmentMaxCharacters: 2_000};

describe('实时文本翻译快照', () => {
    beforeEach(() => {
        runtime.slots = [];
        runtime.translations = [];
        runtime.translateTextSlots.mockReset();
        runtime.translateTextSlots.mockImplementation(async () => runtime.translations);
        runtime.tryTranslateInlineCodeSentence.mockReset().mockResolvedValue(null);
        runtime.shouldSkipTranslationWithEvidence.mockReset().mockResolvedValue(false);
    });

    it('GitHub 的提交前缀与技术标识不发送，双语与单语请求均保留原槽', async () => {
        const {document} = parseHTML('<html><body><p>docs: update Vue</p></body></html>');
        const node = document.querySelector('p')!;
        runtime.slots = [{node: node.firstChild as Text, prefix:'',source:node.textContent,suffix:''}];
        runtime.translations = ['更新'];
        for (const mode of ['single','bilingual'] as const) {
            const result = await createTranslationRequest(node,'content',mode,snapshot,undefined,undefined,undefined,undefined,false,'content',undefined,githubOptions());
            expect(result.translations).toEqual(['docs: 更新 Vue']);
            expect(runtime.translateTextSlots.mock.calls.at(-1)![0]).toEqual(['update']);
        }
        runtime.slots[0]!.source = 'ordinary prose';
        await createTranslationRequest(node,'content','bilingual',snapshot,undefined,undefined,undefined,undefined,false,'content',undefined,githubOptions());
        expect(runtime.translateTextSlots.mock.calls.at(-1)![0]).toEqual(['ordinary prose']);
    });

    it('正文双语请求只提交可译文本槽，空内容不调用服务', async () => {
        const {document} = parseHTML('<html><body><p>Source text</p></body></html>');
        const owner = document.querySelector('p')!;
        expect(await createTranslationRequest(owner, 'content', 'bilingual', snapshot)).toEqual({kind: 'snapshot', sources: [], translations: []});
        expect(runtime.translateTextSlots).not.toHaveBeenCalled();
        runtime.slots = [{node: owner.firstChild as Text, prefix: '', source: 'Source text', suffix: ''}];
        runtime.translations = ['来源文字'];
        const result = await createTranslationRequest(owner, 'content', 'bilingual', snapshot, undefined, undefined, undefined, undefined, true, 'all');
        expect(result).toEqual({kind: 'snapshot', sources: ['Source text'], translations: ['来源文字']});
        expect(runtime.getCurrentTranslationCore).toHaveBeenLastCalledWith('all');
        expect(runtime.translateTextSlots).toHaveBeenLastCalledWith(['Source text'], requestSnapshot, undefined, undefined, undefined, true);
        expect(owner.textContent).toBe('Source text');
    });

    it.each([{kind: 'content', mode: 'single'}, {kind: 'control', mode: 'bilingual'}] as const)(
        '$kind / $mode 请求返回原位 Text 槽并保留 all 范围', async ({kind, mode}) => {
            const {document} = parseHTML('<html><body><button>Execute</button></body></html>');
            const owner = document.querySelector('button')!;
            runtime.slots = [{node: owner.firstChild as Text, prefix: '', source: 'Execute', suffix: ''}];
            runtime.translations = ['执行'];
            const result = await createTranslationRequest(owner, kind, mode, snapshot, undefined, undefined, undefined, undefined, false, 'all');
            expect(result).toMatchObject({kind: 'live-text', changed: true, sources: ['Execute'], translations: ['执行']});
            expect(runtime.getCurrentTranslationCore).toHaveBeenLastCalledWith('all');
            expect(owner.textContent).toBe('Execute');
        },
    );

    it('按钮型 input 走属性替换请求，不再尝试寻找不存在的文本槽', async () => {
        const {document} = parseHTML('<html><body><input type="button" value="Preview changes"></body></html>');
        const owner = document.querySelector<HTMLElement>('input')!;
        runtime.translations = ['预览更改'];

        const result = await createTranslationRequest(owner, 'control', 'bilingual', snapshot);
        expect(result).toEqual({
            kind: 'control-value', attribute: 'value', complete: true, changed: true,
            sources: ['Preview changes'], translations: ['预览更改'], text: '预览更改',
        });
        expect(runtime.translateTextSlots).toHaveBeenLastCalledWith(
            ['Preview changes'], requestSnapshot, undefined, undefined, undefined, false);
        // 请求阶段绝不改写宿主属性，写入由渲染层在提交时完成。
        expect(owner.getAttribute('value')).toBe('Preview changes');
    });

    it('按钮标签缺失或译文与原文相同时结果标记为未完成或无变化', async () => {
        const {document} = parseHTML('<html><body><input id="a" type="button" value="Preview changes">' +
            '<input id="b" type="button"></body></html>');
        const labelled = document.querySelector<HTMLElement>('#a')!;
        const missing = document.querySelector<HTMLElement>('#b')!;

        runtime.translations = ['Preview changes'];
        expect(await translateControlValue(labelled, 'value', snapshot))
            .toMatchObject({complete: true, changed: false, text: 'Preview changes'});

        runtime.translations = [];
        expect(await translateControlValue(missing, 'value', snapshot))
            .toMatchObject({complete: false, changed: false, sources: [''], text: ''});
    });

    it('空槽位返回未完成的空结果', async () => {
        const {document} = parseHTML('<html><body></body></html>');
        const result = await translateLiveText(document.body, snapshot);
        expect(result).toMatchObject({kind: 'live-text', complete: false, changed: false, sources: [], translations: []});
        expect(result.nodes).toEqual([]);
        expect(result.slots).toEqual([]);
        expect(runtime.translateTextSlots).not.toHaveBeenCalled();
    });

    it('保留槽位前后缀，并区分 unchanged、changed 与不完整响应', async () => {
        const {document} = parseHTML('<html><body></body></html>');
        const node = document.createTextNode('source');
        runtime.slots = [{node, prefix: '[', source: 'source', suffix: ']'}];

        runtime.translations = ['source'];
        const unchanged = await translateLiveText(document.body, snapshot);
        expect(unchanged).toMatchObject({complete: true, changed: false, sources: ['source'], translations: ['source']});
        expect(unchanged.slots[0]?.text).toBe('[source]');

        runtime.translations = ['译文'];
        const changed = await translateLiveText(document.body, snapshot);
        expect(changed).toMatchObject({complete: true, changed: true, sources: ['source'], translations: ['译文']});
        expect(changed.slots[0]?.text).toBe('[译文]');

        runtime.translations = [];
        const incomplete = await translateLiveText(document.body, snapshot);
        expect(incomplete.complete).toBe(false);
        expect(incomplete.slots[0]?.text).toBe('[source]');

        runtime.slots = [{node, prefix: '', source: '', suffix: ''}];
        runtime.translations = ['译文'];
        expect((await translateLiveText(document.body, snapshot)).changed).toBe(true);
    });
});

describe('双语正文整块翻译', () => {
    const bilingual = {...snapshot, displayMode: 'bilingual' as const};
    const bilingualRequestSnapshot = {...requestSnapshot, displayMode: 'bilingual' as const};
    beforeEach(() => {
        runtime.slots = [];
        runtime.translations = [];
        runtime.translateTextSlots.mockReset();
        runtime.translateTextSlots.mockImplementation(async () => runtime.translations);
        runtime.tryTranslateInlineCodeSentence.mockReset().mockResolvedValue(null);
        runtime.shouldSkipTranslationWithEvidence.mockReset().mockResolvedValue(false);
    });
    const owner = (html: string) => {
        const {document} = parseHTML(`<html><body>${html}</body></html>`);
        const element = document.body.firstElementChild as HTMLElement;
        runtime.slots = collectRealSlots(element);
        return element;
    };
    const paragraph = () => owner('<p id="t">Read <span>the guide</span>.</p>');

    it('只有标点的整块译文不覆盖原句', async () => {
        const target = owner('<p>Read the guide<strong>.</strong></p>');
        runtime.translations = ['。'];
        expect((await createTranslationRequest(target,'content','bilingual',bilingual)).translations).toEqual(['Read the guide','.']);
    });

    it('整段补译含损坏标记时只展示安全槽位，移位链接不复用错误提示', async () => {
        const target = owner('<p><a href="/start">Getting started</a> is easy - choose a project.</p>');
        runtime.translateTextSlots.mockResolvedValueOnce([]).mockResolvedValueOnce(['⟪1⟫异常', '开始使用','很容易。']);
        const result = await createTranslationRequest(target,'content','bilingual',bilingual);
        expect(result.translations).toEqual(['开始使用','很容易。']);
        expect(result).not.toHaveProperty('richText');
        runtime.translateTextSlots.mockResolvedValueOnce(['开始使用很容易——⟪1⟫选择⟪/1⟫一个项目。'])
            .mockResolvedValueOnce(['从头学起', '很容易。']);
        const recovered = await createTranslationRequest(target,'content','bilingual',{...bilingual, service:'freeTranslation'});
        expect(recovered).toMatchObject({richText:{text:'开始使用很容易——选择一个项目。'}});
    });

    it('保留强调数量和两个链接的上下文，只翻译一次整段，不放开独立数字或禁译元素', async () => {
        const target = owner('<p>The <a href="/l">library</a> opens at 9:00 on Friday. It has <strong>24</strong> computers, but only <a href="/r">six can be reserved</a>.</p>');
        expect(runtime.slots.map(slot => slot.source)).toContain('24');
        runtime.translations = ['⟪1⟫图书馆⟪/1⟫周五九点开门。有⟪2⟫24⟪/2⟫台电脑，但⟪3⟫只能预约六台⟪/3⟫。'];
        const result = await createTranslationRequest(target, 'content', 'bilingual', {...bilingual, service:'freeTranslation'});
        expect(runtime.translateTextSlots).toHaveBeenCalledOnce();
        expect(runtime.translateTextSlots.mock.calls[0]![0][0]).toContain('⟪fr2⟫24⟪/fr2⟫ computers');
        expect(result).toMatchObject({richText:{text:'图书馆周五九点开门。有24台电脑，但只能预约六台。'}});
        for(const html of ['<p>Count: <strong>24</strong></p>', '<p><b>24</b>.</p>', '<p><i>24</i><a>books</a></p>',
            '<p><strong translate="no">24</strong> books</p>', '<p><b>24</b> seconds</p>']) {
            owner(html);
            expect(runtime.slots.map(slot=>slot.source), html).not.toContain('24');
        }
    });

    it('仅对中文链接残留的英文短语合批修补，保留专名和正文', async () => {
        const target = owner('<p>Read <a href="/doc">Extending and Embedding the Python Interpreter</a> and <a href="/python">Python</a> or <a href="/r">six can be reserved</a>.</p>');
        runtime.translateTextSlots.mockResolvedValueOnce(['阅读⟪1⟫Extending and Embedding the Python 解释器⟪/1⟫和⟪2⟫Python⟪/2⟫或⟪3⟫可预约six⟪/3⟫。'])
            .mockResolvedValueOnce(['扩展与嵌入 Python 解释器']);
        const result = await createTranslationRequest(target, 'content', 'bilingual', {...bilingual, service:'freeTranslation'});
        expect(runtime.translateTextSlots.mock.calls[1]![0]).toEqual(['Extending and Embedding the Python Interpreter']);
        expect(result).toMatchObject({richText:{text:'阅读扩展与嵌入 Python 解释器和Python或可预约6。'}});
    });

    it('修补失败或返回标记时保留整句，取消仍然终止', async () => {
        const target = owner('<p>Use <a href="/use">books and notes</a> now.</p>');
        const response = ['使用⟪1⟫books and notes⟪/1⟫吧。'];
        const start = (signal?: AbortSignal) => createTranslationRequest(target, 'content','bilingual', {...bilingual,service:'freeTranslation'},signal);
        for (const replacement of [[],['six'],['⟪1⟫六台'],null]) {
            runtime.translateTextSlots.mockResolvedValueOnce(response);
            if (replacement) runtime.translateTextSlots.mockResolvedValueOnce(replacement);
            else runtime.translateTextSlots.mockRejectedValueOnce(new Error('down'));
            expect(await start()).toMatchObject({richText:{text:'使用books and notes吧。'}});
        }
        const abort = new DOMException('cancelled','AbortError');
        runtime.translateTextSlots.mockResolvedValueOnce(response).mockRejectedValueOnce(abort);
        await expect(start()).rejects.toBe(abort);
        const controller = new AbortController();
        runtime.translateTextSlots.mockResolvedValueOnce(response).mockImplementationOnce(async () => {
            controller.abort(); throw abort;
        });
        await expect(start(controller.signal)).rejects.toBe(abort);
    });

    it('保留换行而不能建立模板时，拒绝错位结果并回填空译文', async () => {
        const target = owner('<p>See <a href="/g">guide</a><br>today.</p>');
        runtime.translateTextSlots.mockResolvedValueOnce(['错位']).mockResolvedValueOnce(['查看','', '今天。']);
        expect((await createTranslationRequest(target,'content','bilingual',bilingual)).translations).toEqual([]);
        expect((await createTranslationRequest(target,'content','bilingual',bilingual)).translations).toEqual(['查看','guide','今天。']);
    });

    it.each([['请阅读指南。', '。'], ['请阅读指南', '.']])('句末标点与正文合并请求，按译文还原末尾强调格式 %s', async (translated, suffix) => {
        const target = owner('<p>Read the guide<strong>.</strong></p>');
        runtime.translations = [translated];
        const result = await createTranslationRequest(target, 'content', 'bilingual', bilingual);
        expect(runtime.translateTextSlots).toHaveBeenCalledOnce();
        expect(runtime.translateTextSlots.mock.calls[0]![0]).toEqual(['Read the guide.']);
        expect(result.translations).toEqual(['请阅读指南', suffix]);
    });

    it('免费服务错把首链接放到破折号后面时不能把链接挂到下一分句的动词', async () => {
        const target = owner('<p><a href="/start">Getting started</a> is easy - choose a project.</p>');
        runtime.translateTextSlots.mockResolvedValueOnce(['开始使用很容易——⟪1⟫选择⟪/1⟫一个项目。'])
            .mockResolvedValueOnce(['开始使用', '很容易——选择一个项目。']);
        const result = await createTranslationRequest(target, 'content', 'bilingual', {...bilingual, service: 'freeTranslation'});
        expect(result).toMatchObject({richText: {parts: [1, '开始使用', -1, '很容易——选择一个项目。']}});
        expect(runtime.translateTextSlots.mock.calls[1]![0]).toEqual(['Getting started', 'is easy - choose a project.']);
    });

    it('免费服务完全移除标记且译词不唯一时保留可读标签，不为链接再次请求整段', async () => {
        const target = owner('<p>Read <a href="/manual">this guide</a> now.</p>');
        runtime.translateTextSlots.mockResolvedValueOnce(['请阅读指南和指南。']).mockResolvedValueOnce(['阅读', '指南', '现在。']);
        const result = await createTranslationRequest(target, 'content', 'bilingual', {...bilingual, service: 'freeTranslation'});
        expect(result).toMatchObject({richText: {references: [1], showLinkLabels: true}});
        expect(runtime.translateTextSlots).toHaveBeenCalledTimes(2);
    });

    it('默认免费服务发送一个完整段落，原链接与页面属性留在本地', async () => {
        const target = owner('<p>Read <a href="/private"><strong>the guide</strong></a> for <em>details</em>.</p>');
        runtime.translations = ['阅读⟪1⟫指南⟪/1⟫了解⟪3⟫详情⟪/3⟫。'];
        const result = await createTranslationRequest(target, 'content', 'bilingual', {...bilingual, service: 'freeTranslation'});
        expect(runtime.translateTextSlots).toHaveBeenCalledOnce();
        expect(runtime.translateTextSlots.mock.calls[0]![0]).toEqual([asFreeRichText('Read ⟪1⟫the guide⟪/1⟫ for ⟪3⟫details⟪/3⟫.', [{tag: 'a'}, {tag: 'strong'}, {tag: 'em'}])]);
        expect(result).toMatchObject({richText: {parts: ['阅读', 1, 2, '指南', -2, -1, '了解', 3, '详情', -3, '。']}});
    });

    it('链接和嵌套强调共用同一对边界，只请求一次整段，不发送 URL 或 HTML', async () => {
        const target = owner('<p>Read <a href="/g"><strong>the guide</strong></a> and <em>learn more</em>.</p>');
        runtime.translations = ['阅读⟪1⟫指南⟪/1⟫，⟪3⟫了解更多⟪/3⟫。'];
        const result = await createTranslationRequest(target, 'content', 'bilingual', bilingual);
        expect(runtime.translateTextSlots).toHaveBeenCalledOnce();
        expect(runtime.translateTextSlots.mock.calls[0]![0]).toEqual(['Read ⟪1⟫the guide⟪/1⟫ and ⟪3⟫learn more⟪/3⟫.']);
        expect(result.translations).toEqual(['阅读', '指南', '，', '了解更多', '。']);
        expect(result).toMatchObject({richText: {text: '阅读指南，了解更多。',
            parts: ['阅读', 1, 2, '指南', -2, -1, '，', 3, '了解更多', -3, '。']}});
    });

    it('免费服务交换链接时直接重放整段，首槽在链接内则仍补齐不能重排的片段', async () => {
        const target = owner('<p>Review <a href="/one">the bill</a> before <a href="/two">voting</a>.</p>');
        runtime.translations = ['⟪2⟫表决⟪/2⟫前请审查⟪1⟫法案⟪/1⟫。'];
        const config = {...bilingual, service:'freeTranslation'};
        expect(await createTranslationRequest(target,'content','bilingual',config))
            .toMatchObject({richText:{replayAsBlock:true,text:'表决前请审查法案。'}});
        expect(runtime.translateTextSlots).toHaveBeenCalledOnce();
        const firstLink = owner('<p><a href="/one">Review the bill</a> before <a href="/two">voting</a>.</p>');
        runtime.translateTextSlots.mockResolvedValueOnce(['⟪2⟫表决⟪/2⟫前⟪1⟫审查法案⟪/1⟫。']).mockResolvedValueOnce(['前']);
        expect((await createTranslationRequest(firstLink,'content','bilingual',config)).translations).toEqual(['审查法案','前','表决','.']);
    });

    it('译文交换两个链接时只补单语槽位，不重复请求整段', async () => {
        const target = owner('<p>Review <a href="/one">the bill</a> before <a href="/two">voting</a>.</p>');
        runtime.translateTextSlots.mockResolvedValueOnce(['⟪2⟫表决⟪/2⟫前请审查⟪1⟫法案⟪/1⟫。'])
            .mockResolvedValueOnce(['审查', '前']);
        const result = await createTranslationRequest(target, 'content', 'bilingual', bilingual);
        expect(runtime.translateTextSlots.mock.calls.map(c => c[0])).toEqual([
            ['Review ⟪1⟫the bill⟪/1⟫ before ⟪2⟫voting⟪/2⟫.'], ['Review', 'before']]);
        expect(result.translations).toEqual(['审查', '法案', '前', '表决', '.']);
        expect(result).toMatchObject({richText: {text: '表决前请审查法案。', parts: [2, '表决', -2, '前请审查', 1, '法案', -1, '。']}});
    });

    it('相邻同名链接换序且译法不同，按各自地址复用标签，不发空请求', async () => {
        const target = owner('<p><a href="/river">bank</a>、<a href="/money">bank</a></p>');
        runtime.translations = ['⟪2⟫银行⟪/2⟫和⟪1⟫河岸⟪/1⟫'];
        const result = await createTranslationRequest(target, 'content', 'bilingual', bilingual);
        expect(runtime.translateTextSlots).toHaveBeenCalledOnce();
        expect(result.translations).toEqual(['河岸', '、', '银行']);
        expect(result).toMatchObject({richText: {parts: [2, '银行', -2, '和', 1, '河岸', -1]}});
    });

    it('同名锚点仍按各自的编号还原，边界丢失时合并重复请求并省略标点', async () => {
        const target = owner('<p>Read <a href="/one">here</a> and <a href="/two">here</a>.</p>');
        runtime.translateTextSlots.mockResolvedValueOnce(['请看⟪1⟫这里⟪/1⟫和⟪2⟫这里⟪/2⟫。']);
        expect(await createTranslationRequest(target, 'content', 'bilingual', bilingual)).toMatchObject({
            richText: {parts: ['请看', 1, '这里', -1, '和', 2, '这里', -2, '。']}});
        runtime.translateTextSlots.mockResolvedValueOnce(['请看⟪1⟫这里⟪/1⟫和这里。'])
            .mockResolvedValueOnce(['请看这里和这里。', '请看', '这里', '和']);
        const result = await createTranslationRequest(target, 'content', 'bilingual', bilingual);
        expect(runtime.translateTextSlots.mock.calls[2]![0]).toEqual(['Read here and here.', 'Read', 'here', 'and']);
        expect(result.translations).toEqual(['请看', '这里', '和', '这里', '.']);
    });

    it('服务完全去除标记后复用干净的整段译文，残留编号不能作为译文显示', async () => {
        const target = owner('<p>Read <a href="/g">the guide</a> now.</p>');
        const slots = ['阅读', '指南', '现在。'];
        runtime.translateTextSlots.mockResolvedValueOnce(['现在阅读指南。']).mockResolvedValueOnce(slots);
        const result = await createTranslationRequest(target, 'content', 'bilingual', bilingual);
        expect(runtime.translateTextSlots.mock.calls[1]![0]).toEqual(['Read', 'the guide', 'now.']);
        expect(result).toMatchObject({richText: {parts: ['现在阅读', 1, '指南', -1, '。']}});
        runtime.translateTextSlots.mockResolvedValueOnce(['现在阅读1指南/1。']).mockResolvedValueOnce(['现在阅读指南。', ...slots]);
        const alt = await createTranslationRequest(target, 'content', 'bilingual', bilingual);
        expect(runtime.translateTextSlots.mock.calls[3]![0]).toEqual(['Read the guide now.', 'Read', 'the guide', 'now.']);
        expect(alt).toMatchObject({richText: {text: '现在阅读指南。'}});
    });

    it('失败或取消不追加请求，标记损坏时最多合批回退一次', async () => {
        const target = owner('<p>Read <a href="/guide">the guide</a> now.</p>');
        const slots = ['阅读', '指引', '现在。'];
        for (const response of [['阅读⟪1⟫指南。'], ['⟪1⟫ ⟪/1⟫'], ['Read ⟪1⟫the guide⟪/1⟫ now.'], []]) {
            runtime.translateTextSlots.mockClear().mockResolvedValueOnce(response).mockResolvedValueOnce(['现在阅读指南。', ...slots]);
            const result = await createTranslationRequest(target, 'content', 'bilingual', bilingual);
            expect(result).toMatchObject({richText: {text: '现在阅读指南。', references: [1]}});
            expect(result.translations).toEqual(slots);
            expect(runtime.translateTextSlots).toHaveBeenCalledTimes(2);
        }
        for (const failure of [new DOMException('aborted', 'AbortError'), new Error('offline')]) {
            runtime.translateTextSlots.mockClear().mockRejectedValueOnce(failure);
            await expect(createTranslationRequest(target, 'content', 'bilingual', bilingual)).rejects.toBe(failure);
            expect(runtime.translateTextSlots).toHaveBeenCalledOnce();
        }
    });

    it('富文本译文槽位缺失时不把后续文字错挂到链接', async () => {
        const target = owner('<p>Read <a href="/guide">the guide</a> now.</p>');
        runtime.translations = ['阅读', '现在。'];
        const result = await createTranslationRequest(target, 'content', 'bilingual', bilingual);
        expect(result.translations).toEqual([]);
    });

    it('空白槽在本地回填，不产生空链接', async () => {
        const target = owner('<p>Read <a href="/guide">the guide</a>.</p>');
        runtime.translations = ['阅读指南。', '阅读', ' '];
        const result = await createTranslationRequest(target, 'content', 'bilingual', bilingual);
        expect(result.translations).toEqual(['阅读', 'the guide', '.']);
    });

    it('AI 上下文或已启用的多段会话向四种请求形态传递当前单元', async () => {
        const session = {} as import('@/src/features/full-page-translation/content/translationRequest').FullPageTranslationSessionCache;
        const settings = [
            {enableAIContext: false, enableAIMultiSegment: false, requestSession: session, carriesNode: false},
            {enableAIContext: false, enableAIMultiSegment: true, requestSession: session, carriesNode: true},
            {enableAIContext: true, enableAIMultiSegment: false, requestSession: undefined, carriesNode: true},
            {enableAIContext: false, enableAIMultiSegment: true, requestSession: undefined, carriesNode: false},
            {enableAIContext: true, enableAIMultiSegment: true, requestSession: session, carriesNode: true},
        ];
        for (const {enableAIContext, enableAIMultiSegment, requestSession, carriesNode} of settings) {
            const active = {...bilingual, enableAIContext, enableAIMultiSegment};
            const targets = [paragraph(), owner('<p>Read the guide.</p>'), owner('<input type="button" value="Read the guide.">'), owner('<button>Read the guide.</button>')];
            for (let index = 0; index < targets.length; index++) {
                const target = targets[index]!; runtime.slots = collectRealSlots(target); runtime.translations = ['读完这份指南。'];
                runtime.translateTextSlots.mockClear();
                await createTranslationRequest(target, index === 3 ? 'control' : 'content', 'bilingual', active, undefined, undefined, requestSession);
                expect(runtime.translateTextSlots).toHaveBeenCalledOnce();
                expect(runtime.translateTextSlots.mock.calls[0]).toHaveLength(carriesNode ? 7 : 6);
                if (carriesNode) expect(runtime.translateTextSlots.mock.calls[0]![6]).toBe(target);
            }
        }
    });

    it('多槽候选整块请求，整段译文只回填首个槽位', async () => {
        const target = paragraph();
        runtime.translateTextSlots.mockImplementation(async () => ['读完这份指南。']);

        const result = await createTranslationRequest(target, 'content', 'bilingual', bilingual);
        expect(runtime.translateTextSlots).toHaveBeenCalledTimes(1);
        expect(runtime.translateTextSlots).toHaveBeenCalledWith(
            ['Read the guide.'], bilingualRequestSnapshot, undefined, undefined, undefined, false);
        expect(result).toEqual({
            kind: 'snapshot',
            sources: ['Read', 'the guide', '.'],
            translations: ['读完这份指南。', '', ''],
        });
    });

    it('整块请求没有有效译文时回退逐槽请求', async () => {
        for (const empty of [[], [''], [' \u00a0']]) {
            const target = paragraph();
            runtime.translateTextSlots.mockReset();
            runtime.translateTextSlots
                .mockImplementationOnce(async () => empty)
                .mockImplementation(async () => runtime.translations);
            runtime.translations = ['译:Read', '译:the guide', '译:.'];

            const result = await createTranslationRequest(target, 'content', 'bilingual', bilingual);
            expect(runtime.translateTextSlots).toHaveBeenNthCalledWith(2,
                ['Read', 'the guide', '.'], bilingualRequestSnapshot, undefined, undefined, undefined, false);
            expect(result).toEqual({
                kind: 'snapshot',
                sources: ['Read', 'the guide', '.'],
                translations: ['译:Read', '译:the guide', '译:.'],
            });
        }
    });

    it('整块请求等待后回退逐槽仍沿用入口配置，外部修改不切换语言、模型或术语', async () => {
        const target = paragraph();
        const ids = ['library-a'];
        const excluded = ['de'];
        const mutable = {...bilingual, model: 'original-model', glossaryIds: ids, excludedLanguages: excluded};
        const options: unknown[] = [];
        runtime.translateTextSlots
            .mockImplementationOnce(async (_origins, requestSnapshot) => {
                options.push({...requestSnapshot, glossaryIds: [...requestSnapshot.glossaryIds], excludedLanguages: [...requestSnapshot.excludedLanguages]});
                mutable.targetLanguage = 'ja';
                mutable.model = 'edited-model';
                ids.push('library-b');
                excluded.push('fr');
                await Promise.resolve();
                return [];
            })
            .mockImplementationOnce(async (_origins, requestSnapshot) => {
                options.push(requestSnapshot);
                return ['译:Read', '译:the guide', '译:.'];
            });
        const result = await createTranslationRequest(target, 'content', 'bilingual', mutable);
        expect(result).toMatchObject({translations: ['译:Read', '译:the guide', '译:.']});
        expect(options).toHaveLength(2);
        for (const option of options) expect(option).toMatchObject({targetLanguage: 'zh', model: 'original-model',
            glossaryIds: ['library-a'], excludedLanguages: ['de']});
    });

    it('整块译文与原文一致时按未变化上报，不再逐槽请求', async () => {
        const target = paragraph();
        runtime.translateTextSlots.mockImplementation(async () => ['Read the guide.']);

        const result = await createTranslationRequest(target, 'content', 'bilingual', bilingual);
        expect(runtime.translateTextSlots).toHaveBeenCalledTimes(1);
        expect(result).toEqual({
            kind: 'snapshot',
            sources: ['Read', 'the guide', '.'],
            translations: ['Read', 'the guide', '.'],
        });
    });

    it('含行内代码等无法拍平内容的段落直接逐槽请求，不发整块请求', async () => {
        const target = owner('<p>Use <code>fetch</code> to <b>load</b> data</p>');
        runtime.translations = ['译:Use', '译:to', '译:load', '译:data'];

        const result = await createTranslationRequest(target, 'content', 'bilingual', bilingual);
        expect(runtime.translateTextSlots).toHaveBeenCalledTimes(1);
        expect(runtime.translateTextSlots).toHaveBeenCalledWith(
            ['Use', 'to', 'load', 'data'], bilingualRequestSnapshot, undefined, undefined, undefined, false);
        expect(result).toMatchObject({translations: ['译:Use', '译:to', '译:load', '译:data']});
    });

    it('简单行内代码可整句试探、原代码不发送，失败仍回退逐槽', async () => {
        const target = owner('<p>But, the variable <code>früh</code> is not the same as <code>Früh</code> because JavaScript is case sensitive.</p>');
        const style = {display: 'inline', visibility: 'visible', contentVisibility: 'visible', opacity: '1', whiteSpace: 'normal',
            fontFamily: 'Arial', position: 'static', overflow: 'visible', width: '20px', height: '20px', clip: 'auto', clipPath: 'none'};
        Object.defineProperty(target.ownerDocument.defaultView, 'getComputedStyle', {configurable: true, value: () => style});
        const zh = {...bilingual, targetLanguage: 'zh-Hans'};
        runtime.tryTranslateInlineCodeSentence.mockImplementationOnce(async (source, decode) => {
            expect(source).not.toContain('früh');
            expect(source).not.toContain('Früh');
            const [a, b] = source.match(/__FRCODE_[a-f0-9]+_\d+__/gu);
            return decode(`但是变量${a}与${b}不同，因为 JavaScript 区分大小写。`);
        });
        const result = await createTranslationRequest(target, 'content', 'bilingual', zh);
        expect(result).toMatchObject({kind: 'snapshot', translations: ['但是变量', '与', '不同，因为 JavaScript 区分大小写。']});
        expect(runtime.translateTextSlots).not.toHaveBeenCalled();
        expect(target.querySelectorAll('code')).toHaveLength(2);

        runtime.translations = ['逐槽一', '逐槽二', '逐槽三'];
        const fallback = await createTranslationRequest(target, 'content', 'bilingual', zh);
        expect(fallback).toMatchObject({kind: 'snapshot', translations: runtime.translations});
        expect(runtime.translateTextSlots).toHaveBeenCalledOnce();
    });

    it('行内代码请求等待期间插入受控 spinner 后仍可提交，取消时不发逐槽回退', async () => {
        const target = owner('<p>Use <code>fetch</code> before <code>parse</code> now.</p>');
        const style = {display: 'inline', visibility: 'visible', contentVisibility: 'visible', opacity: '1', whiteSpace: 'normal',
            fontFamily: 'Arial', position: 'static', overflow: 'visible', width: '20px', height: '20px', clip: 'auto', clipPath: 'none'};
        Object.defineProperty(target.ownerDocument.defaultView, 'getComputedStyle', {configurable: true, value: () => style});
        let release!: () => void;
        const pending = new Promise<void>(resolve => { release = resolve; });
        let spinner: HTMLElement | undefined;
        runtime.tryTranslateInlineCodeSentence.mockImplementationOnce(async (source, decode, _snapshot, _signal, _queue, isCurrent) => {
            await pending;
            expect(isCurrent()).toBe(true);
            const [a, b] = source.match(/__FRCODE_[a-f0-9]+_\d+__/gu);
            return decode(`使用${a}之前先${b}，现在。`);
        });
        const request = createTranslationRequest(target, 'content', 'bilingual', {...bilingual, targetLanguage: 'zh-Hans'},
            undefined, undefined, undefined, undefined, false, undefined, () => spinner);
        await vi.waitFor(() => expect(runtime.tryTranslateInlineCodeSentence).toHaveBeenCalledOnce());
        spinner = target.ownerDocument.createElement('span');
        spinner.textContent = 'Loading';
        target.appendChild(spinner);
        release();
        expect(await request).toMatchObject({kind: 'snapshot', translations: ['使用', '之前先', '，现在。']});
        expect(runtime.translateTextSlots).not.toHaveBeenCalled();

        target.removeChild(spinner);
        const controller = new AbortController();
        runtime.tryTranslateInlineCodeSentence.mockClear();
        runtime.tryTranslateInlineCodeSentence.mockImplementationOnce((_source, _decode, _snapshot, signal) => new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), {once: true});
        }));
        const cancelled = createTranslationRequest(target, 'content', 'bilingual', {...bilingual, targetLanguage: 'zh-Hans'},
            controller.signal, undefined, undefined, undefined, false, undefined, () => spinner);
        await vi.waitFor(() => expect(runtime.tryTranslateInlineCodeSentence).toHaveBeenCalledOnce());
        target.appendChild(spinner);
        controller.abort();
        await expect(cancelled).rejects.toMatchObject({name: 'AbortError'});
        expect(runtime.translateTextSlots).not.toHaveBeenCalled();
    });

    it('整句响应期间代码变化时不显示旧译文，也不发逐槽回退', async () => {
        const target = owner('<p>Use <code>fetch</code> before <code>parse</code> now.</p>');
        const style = {display: 'inline', visibility: 'visible', contentVisibility: 'visible', opacity: '1', whiteSpace: 'normal',
            fontFamily: 'Arial', position: 'static', overflow: 'visible', width: '20px', height: '20px', clip: 'auto', clipPath: 'none'};
        Object.defineProperty(target.ownerDocument.defaultView, 'getComputedStyle', {configurable: true, value: () => style});
        runtime.tryTranslateInlineCodeSentence.mockImplementationOnce(async () => {
            target.querySelector('code')!.textContent = 'changed';
            return null;
        });
        expect(await createTranslationRequest(target, 'content', 'bilingual', {...bilingual, targetLanguage: 'zh-Hans'}))
            .toMatchObject({kind: 'snapshot', staleInlineCode: true});
        expect(runtime.translateTextSlots).not.toHaveBeenCalled();
    });

    it('整句原样回显时继续尝试原有逐槽翻译', async () => {
        const target = owner('<p>Use <code>fetch</code> before <code>parse</code> now.</p>');
        const style = {display: 'inline', visibility: 'visible', contentVisibility: 'visible', opacity: '1', whiteSpace: 'normal',
            fontFamily: 'Arial', position: 'static', overflow: 'visible', width: '20px', height: '20px', clip: 'auto', clipPath: 'none'};
        Object.defineProperty(target.ownerDocument.defaultView, 'getComputedStyle', {configurable: true, value: () => style});
        runtime.tryTranslateInlineCodeSentence.mockImplementationOnce(async (source, decode) => decode(source));
        runtime.translations = ['使用', '之前', '现在。'];
        const result = await createTranslationRequest(target, 'content', 'bilingual', {...bilingual, targetLanguage: 'zh-Hans'});
        expect(result).toMatchObject({kind: 'snapshot', translations: runtime.translations});
        expect(runtime.translateTextSlots).toHaveBeenCalledOnce();
        runtime.translateTextSlots.mockClear();
        runtime.tryTranslateInlineCodeSentence.mockImplementationOnce(async (source, decode) => decode(source.replace('now.', 'now。')));
        const punctuationOnly = await createTranslationRequest(target, 'content', 'bilingual', {...bilingual, targetLanguage: 'zh-Hans'});
        expect(punctuationOnly).toMatchObject({kind: 'snapshot', translations: runtime.translations});
        expect(runtime.translateTextSlots).toHaveBeenCalledOnce();
    });

    it('请求槽与渲染骨架不一致时放弃整块请求', async () => {
        const target = paragraph();
        runtime.slots = runtime.slots.slice(0, 2);
        runtime.translations = ['译:Read', '译:the guide'];

        await createTranslationRequest(target, 'content', 'bilingual', bilingual);
        expect(runtime.translateTextSlots).toHaveBeenCalledTimes(1);
        expect(runtime.translateTextSlots).toHaveBeenCalledWith(
            ['Read', 'the guide'], bilingualRequestSnapshot, undefined, undefined, undefined, false);
    });

    it('宿主保留换行时整段原文保留文本换行，样式读取失败时按普通空白处理', async () => {
        const html = '<p>one\n<span>two</span></p>';
        const request = async (getComputedStyle: (() => {whiteSpace: string}) | null) => {
            const target = owner(html);
            Object.defineProperty(target.ownerDocument, 'defaultView', {configurable: true,
                value: getComputedStyle ? {getComputedStyle} : null});
            runtime.translateTextSlots.mockReset();
            runtime.translateTextSlots.mockImplementation(async () => ['一二']);
            await createTranslationRequest(target, 'content', 'bilingual', bilingual);
            return runtime.translateTextSlots.mock.calls[0]?.[0];
        };

        expect(await request(() => ({whiteSpace: 'pre-wrap'}))).toEqual(['one\ntwo']);
        expect(await request(() => ({whiteSpace: 'normal'}))).toEqual(['one two']);
        expect(await request(null)).toEqual(['one two']);
        expect(await request(() => {
            throw new Error('detached');
        })).toEqual(['one two']);
    });

    it('单槽普通段落展开源码软换行，预格式折行段落自动合并并保留原始 DOM 槽来源', async () => {
        const wrapped = [
            'The opaque rect that we report to the compositor is derived from the',
            'opaque rectangle of the render node, shrunk to whole surface pixels.',
        ].join('\n');
        const unwrapped = 'The opaque rect that we report to the compositor is derived from the opaque rectangle of the render node, shrunk to whole surface pixels.';

        const normalParagraph = owner(`<p>${wrapped}</p>`);
        runtime.translations = ['译文'];
        const normalResult = await createTranslationRequest(normalParagraph, 'content', 'bilingual', bilingual);
        expect(runtime.translateTextSlots).toHaveBeenLastCalledWith(
            [unwrapped], bilingualRequestSnapshot, undefined, undefined, undefined, false);
        expect(normalResult).toEqual({kind: 'snapshot', sources: [wrapped], translations: ['译文']});

        const preParagraph = owner(`<div style="white-space: pre-wrap">${wrapped}\n\nKeep the edges that cannot be proven opaque out of the region in\n\`gdk_surface_set_opaque_rect()\`, using the exact buffer ratio.</div>`);
        Object.defineProperty(preParagraph.ownerDocument, 'defaultView', {configurable: true,
            value: {getComputedStyle: () => ({whiteSpace: 'pre-wrap'})}});
        runtime.translateTextSlots.mockClear();
        const preResult = await createTranslationRequest(preParagraph, 'content', 'single', snapshot);
        expect(runtime.translateTextSlots).toHaveBeenLastCalledWith(
            [`${unwrapped}\n\nKeep the edges that cannot be proven opaque out of the region in \`gdk_surface_set_opaque_rect()\`, using the exact buffer ratio.`],
            requestSnapshot, undefined, undefined, undefined, false);
        expect(preResult.sources).toEqual([preParagraph.textContent!]);
    });
});


describe('目标语言排版回显保持网页原文', () => {
    beforeEach(() => {
        runtime.slots = [];
        runtime.translations = [];
        runtime.translateTextSlots.mockReset();
        runtime.translateTextSlots.mockImplementation(async () => runtime.translations);
        runtime.tryTranslateInlineCodeSentence.mockReset().mockResolvedValue(null);
        runtime.shouldSkipTranslationWithEvidence.mockReset().mockResolvedValue(false);
    });

    it.each(['single', 'bilingual'] as const)('%s 模式不把仅改变句尾标点的同语言结果显示为翻译', async mode => {
        const {document} = parseHTML('<html><body><p>我们已经完成文档翻译。</p></body></html>');
        const owner = document.querySelector('p')!;
        const source = owner.textContent!;
        runtime.slots = [{node: owner.firstChild as Text, prefix: '', source, suffix: ''}];
        runtime.translations = ['我们已经完成文档翻译'];
        runtime.translateTextSlots.mockImplementation(async () => runtime.translations);
        const active = {...snapshot, sourceLanguage: 'auto', targetLanguage: 'zh-Hans', displayMode: mode};
        const result = await createTranslationRequest(owner, 'content', mode, active);
        if (result.kind === 'live-text') expect(result.changed).toBe(false);
        expect(owner.textContent).toBe(source);
    });

    it('行内代码试探触发语言跳过回调时直接返回原文槽，不再回退逐槽翻译', async () => {
        const {document} = parseHTML('<html><body><p>请检查 <code>cache</code> 并在本地启用 <code>proxy</code> 配置。</p></body></html>');
        const target = document.querySelector('p')!;
        const style = {display: 'inline', visibility: 'visible', contentVisibility: 'visible', opacity: '1', whiteSpace: 'normal',
            fontFamily: 'Arial', position: 'static', overflow: 'visible', width: '20px', height: '20px', clip: 'auto', clipPath: 'none'};
        Object.defineProperty(target.ownerDocument.defaultView, 'getComputedStyle', {configurable: true, value: () => style});
        runtime.slots = collectRealSlots(target, () => false);
        runtime.tryTranslateInlineCodeSentence.mockImplementationOnce(async (_source, _decode, _snap, _signal, _onReady, _onRetry, onLanguageSkipped) => {
            onLanguageSkipped?.();
            return null;
        });
        const result = await createTranslationRequest(target, 'content', 'bilingual', {
            ...snapshot, displayMode: 'bilingual', sourceLanguage: 'auto', targetLanguage: 'zh-Hans',
        });
        expect(result).toMatchObject({kind: 'snapshot', translations: runtime.slots.map(slot => slot.source)});
        expect(runtime.translateTextSlots).not.toHaveBeenCalled();
    });

    it('含图片且无法拍平的多槽同目标候选在本地与补充证据命中时均跳过逐槽提交', async () => {
        const {document} = parseHTML('<html><body><p>Gemini 黑五活动 <img alt="🤡"> 建议直接申请吉尼斯，史上让最多用户当小丑的营销。</p></body></html>');
        const target = document.querySelector('p')!;
        runtime.slots = collectRealSlots(target, () => false);
        expect(runtime.slots.length).toBeGreaterThan(1);
        const localSkipped = await createTranslationRequest(target, 'content', 'bilingual', {
            ...snapshot, displayMode: 'bilingual', sourceLanguage: 'auto', targetLanguage: 'zh-Hans',
        });
        expect(localSkipped).toMatchObject({kind: 'snapshot', translations: runtime.slots.map(slot => slot.source)});
        expect(runtime.translateTextSlots).not.toHaveBeenCalled();

        const {document: enDoc} = parseHTML('<html><body><p>Astronomical instruments capture electromagnetic radiation <img alt="🔭"> alongside computational simulations.</p></body></html>');
        const enTarget = enDoc.querySelector('p')!;
        runtime.slots = collectRealSlots(enTarget, () => false);
        runtime.shouldSkipTranslationWithEvidence.mockResolvedValueOnce(true);
        const supplementalSkipped = await createTranslationRequest(enTarget, 'content', 'bilingual', {
            ...snapshot, displayMode: 'bilingual', sourceLanguage: 'auto', targetLanguage: 'en',
        });
        expect(supplementalSkipped).toMatchObject({kind: 'snapshot', translations: runtime.slots.map(slot => slot.source)});
        expect(runtime.shouldSkipTranslationWithEvidence).toHaveBeenCalledOnce();
        expect(runtime.translateTextSlots).not.toHaveBeenCalled();
    });
});
