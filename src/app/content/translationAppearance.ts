/**
 * @file src/app/content/translationAppearance.ts
 * 文件职责：在同一次视口补偿中同步主文档的唯一外观样式节点和开放根的译文样式，避免微调行距时阅读位置漂移。
 * 主要内容：按 Document 幂等创建、更新或移除固定标识的 style 节点；规则实际变化前撤下本页译文的旧尺寸隔离，默认外观、页面功能停用或卸载时移除节点，不留下空规则。
 * 模块边界：只负责页面级样式接线；外观归一化与 CSS 文本来自 core/config/translationAppearance，调用时机由 content composition root 决定，
 * 译文渲染属性和可信快照交由全文翻译受控端口同步，不改写文字、类名或请求代次。
 */
import {buildTranslationAppearanceCss} from '@/src/core/config/translationAppearance';
import {releaseDocumentBilingualRenderingContainment} from '@/src/features/full-page-translation/content/public';

export const TRANSLATION_APPEARANCE_STYLE_ID = 'fluent-read-translation-appearance';

/** appearance 传 null 表示页面功能停用；默认外观同样移除节点，让预设保持原样。 */
export function syncTranslationAppearanceStyles(document: Document, appearance: unknown): void {
    syncTranslationAppearanceCss(document, appearance === null ? '' : buildTranslationAppearanceCss(appearance));
}

export function syncTranslationAppearanceCss(document: Document, css: string, updateRoots?: () => void): void {
    const existing = document.getElementById(TRANSLATION_APPEARANCE_STYLE_ID);
    if ((existing?.textContent ?? '') === css && !updateRoots) return;
    releaseDocumentBilingualRenderingContainment(document, () => {
        if (css) {
            const style = existing ?? document.createElement('style');
            style.id = TRANSLATION_APPEARANCE_STYLE_ID;
            if (style.textContent !== css) style.textContent = css;
            if (!style.isConnected) (document.head ?? document.documentElement).appendChild(style);
        } else existing?.remove();
        updateRoots?.();
    });
}
