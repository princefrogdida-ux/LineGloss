/**
 * @file src/core/translation/githubReading.ts
 * 文件职责：判断 GitHub 技术文档中应保持原文的短标识与中文说明。
 * 主要内容：识别常见平台名、版本、命令及混排中文，保留真正的英文句子和其他语种。
 * 模块边界：只接收候选纯文本与目标语言，由翻译调度按生效的内置规则调用，不读取网页或配置。
 */
const platform = /\b(?:macOS|windows|linux|android|iOS|iPadOS|x86_64|aarch64|arm64|amd64|ubuntu|debian|fedora|GitHub(?: Releases)?|AppImage|APK|Fcitx5?|ibus|deb|rpm)\b/giu;
const command = /^(?:[$>]\s+)?(?:npm|pnpm|yarn|bun|npx|pip3?|cargo|git|go|docker)\s+(?:install|run|build|test|add|clone|checkout|switch|commit|push|pull|fetch|get|exec|start|init|update|dev|ci|i)(?:\s+[\w@./:=~-]+)*$/u;

/** 排除模式只作用于独立标识，包含说明性文字的命令示例仍可翻译。 */
export function keepGitHubSource(source: string, target: string): boolean {
    const text = source.trim();
    if (command.test(text) || /^(?:v?\d+(?:\.\d+){1,3}(?:[-+][\w.-]+)?|[a-f\d]{7,64}|[\w.-]+\.(?:zip|tar\.gz|tgz|dmg|exe|apk|deb|rpm|msi|AppImage))$/iu.test(text)) return true;
    const prose = text.replace(/\b[\w.-]+\/[\w./-]+\b/gu, ' ').replace(platform, ' ');
    if (!/\p{L}/u.test(prose)) return true;
    // 允许术语穿插在中文说明中，但保留混排英文句、日文及简繁转换的机会。
    return target === 'zh-Hans' && /\p{Script=Han}/u.test(prose)
        && !/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}]/u.test(prose)
        && !/[a-z]{2,}\s+[a-z]{2,}/iu.test(prose)
        && !/[a-z]{3,}/u.test(prose.replace(/\b(?:[A-Z][A-Za-z0-9]*|[a-z]+\/[\w.-]+)\b/gu, ''));
}
