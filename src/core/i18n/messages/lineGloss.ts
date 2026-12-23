/**
 * @file src/core/i18n/messages/lineGloss.ts
 * 文件职责：提供行间译阅读指南与特色功能中心、GitHub 分区显示的本地化文案。
 * 主要内容：为八种界面语言校验相同的阅读提示、功能入口和开源致谢键。
 * 模块边界：静态界面资源，不查询词典、不加载脚本、不读取用户配置。
 */
import type {UiLanguage} from '../types';
import chinese from './line-gloss/zh-CN.json';
import traditionalChinese from './line-gloss/zh-TW.json';
import english from './line-gloss/en-US.json';
import japanese from './line-gloss/ja-JP.json';
import korean from './line-gloss/ko-KR.json';
import french from './line-gloss/fr-FR.json';
import russian from './line-gloss/ru-RU.json';
import spanish from './line-gloss/es-ES.json';
export const lineGlossChineseMessages = chinese;
export const lineGlossMessages: Readonly<Record<UiLanguage, Readonly<typeof chinese>>> = {'zh-CN': chinese, 'zh-TW': traditionalChinese, 'en-US': english, 'ja-JP': japanese, 'ko-KR': korean, 'fr-FR': french, 'ru-RU': russian, 'es-ES': spanish};
