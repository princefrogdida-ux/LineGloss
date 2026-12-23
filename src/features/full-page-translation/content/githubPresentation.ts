/**
 * @file src/features/full-page-translation/content/githubPresentation.ts
 * 文件职责：为 GitHub 已提交的仅译文文本槽附加单行约束和原文预览。
 * 主要内容：每个文档只委托一组指针和键盘监听，按需读取当前原译文，关闭时撤销自有属性。
 * 模块边界：由显示模式重放与原文恢复管理生命周期，不发送请求、不替换链接或接管宿主事件。
 */
import {readVisibleTranslationRoot} from './visibleTranslation';
import type {GitHubReadingOptions} from '@/src/core/translation/githubRegions';

function previewController(doc: Document) {
    const owners = new Set<HTMLElement>();
    let active: HTMLElement | undefined;
    let tip: HTMLElement | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const close = () => {
        clearTimeout(timer);
        tip?.remove();
        active = tip = undefined;
    };
    const ownerFor = (target: EventTarget | null) => target instanceof Element
        ? target.closest<HTMLElement>('[data-fr-gh-preview]') : null;
    function show(owner: HTMLElement) {
        if (!owner.isConnected) return close();
        const copy = owner.cloneNode(true) as HTMLElement;
        for (const slot of copy.querySelectorAll('.fluent-read-single-slot')) slot.textContent = slot.getAttribute('aria-label');
        const clipped = [owner, ...owner.querySelectorAll('a,.fluent-read-single-slot')].some(el => {
            const display = readVisibleTranslationRoot(el)?.firstElementChild ?? el;
            return display.scrollWidth > display.clientWidth + 1;
        });
        tip = doc.createElement('div');
        tip.setAttribute('data-fr-gh-tip', '');
        tip.setAttribute('translate', 'no');
        tip.setAttribute('role', 'tooltip');
        tip.setAttribute('data-fr-translation-owned', 'true');
        const shadow = tip.attachShadow({mode: 'open'});
        const style = doc.createElement('style');
        style.textContent = ':host{position:fixed;pointer-events:none;z-index:2147483646;box-sizing:border-box;max-width:min(32rem,calc(100vw - 20px));max-height:70vh;overflow:auto;overflow-wrap:anywhere;white-space:normal;font:14px/1.5 system-ui;color:var(--fgColor-default,CanvasText);background:var(--bgColor-default,Canvas);border:1px solid var(--borderColor-default,GrayText);border-radius:8px;padding:10px 14px;box-shadow:0 4px 20px rgb(0 0 0 / 15%)}div+div{padding-top:6px;border-top:1px solid var(--borderColor-default,GrayText);margin-top:6px}';
        shadow.append(style);
        for (const text of clipped ? [owner.textContent, copy.textContent] : [owner.textContent]) {
            const line = doc.createElement('div');
            line.textContent = text;
            line.dir = 'auto';
            shadow.append(line);
        }
        doc.body.append(tip);
        const rect = owner.getBoundingClientRect();
        const view = doc.documentElement;
        tip.style.left = Math.max(10, Math.min(rect.left, view.clientWidth - tip.offsetWidth - 10)) + 'px';
        tip.style.top = Math.max(8, rect.bottom + tip.offsetHeight + 18 < view.clientHeight
            ? rect.bottom + 8 : rect.top - tip.offsetHeight - 8) + 'px';
    }
    const enter = (event: Event) => {
        const node = ownerFor(event.target);
        if (!node || !owners.has(node) || active === node) return;
        close();
        active = node;
        timer = setTimeout(() => show(node), 400);
    };
    const exit = (event: Event) => {
        if (active && ownerFor((event as MouseEvent).relatedTarget) !== active) close();
    };
    const escape = (event: Event) => {if ((event as KeyboardEvent).key === 'Escape') close();};
    const listeners: Record<string, (e: Event) => void> = {
        pointerover: enter, pointerout: exit, focusin: enter, focusout: exit, keydown: escape,
        scroll: close, pointerdown: close, 'turbo:before-render': close,
    };
    for (const [name, listener] of Object.entries(listeners)) doc.addEventListener(name, listener, true);
    // Navigation API 包含 pushState 站内跳转，旧浏览器仍走 Turbo 与 popstate。
    const navigation = doc.defaultView?.navigation;
    navigation?.addEventListener('navigate', close);
    doc.defaultView?.addEventListener('pagehide', close);
    doc.defaultView?.addEventListener('popstate', close);
    return {
        add(owner: HTMLElement) {owners.add(owner);},
        remove(owner: HTMLElement) {
            if (owner === active) close();
            owners.delete(owner);
            if (owners.size) return;
            for (const [name, listener] of Object.entries(listeners)) doc.removeEventListener(name, listener, true);
            navigation?.removeEventListener('navigate', close);
            doc.defaultView?.removeEventListener('pagehide', close);
            doc.defaultView?.removeEventListener('popstate', close);
            controllers.delete(doc);
        },
    };
}

const controllers = new WeakMap<Document, ReturnType<typeof previewController>>();

export function mountGitHubPresentation(owner: HTMLElement, options: GitHubReadingOptions, commit: boolean) {
    const cleanups: Array<() => void> = [];
    function mark(name: string, value = '') {
        owner.setAttribute(name, value);
        cleanups.push(() => {if (owner.getAttribute(name) === value) owner.removeAttribute(name);});
    }
    if (commit) mark('data-fr-gh-commit', options.compact ? 'compact' : 'wrap');
    if (options.preview) {
        const doc = owner.ownerDocument;
        const controller = controllers.get(doc) ?? previewController(doc);
        controllers.set(doc, controller);
        controller.add(owner);
        cleanups.push(() => controller.remove(owner));
        mark('data-fr-gh-preview');
        if (!owner.matches('a[href],[tabindex]') && !owner.querySelector('a[href],button,[tabindex]')) mark('tabindex', '0');
    }
    return () => cleanups.forEach(cleanup => cleanup());
}
