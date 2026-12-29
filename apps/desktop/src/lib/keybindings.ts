export type KeybindingActionId =
  | 'quickOpen'
  | 'toggleSidebar'
  | 'toggleBottomPanel'
  | 'globalSearch'
  | 'toggleVisualMode'
  | 'openAiAssistant'
  | 'openMathPanel'
  | 'openTableEditor'
  | 'openHistory'
  | 'openArxivExport'
  | 'openKeybindings'
  | 'zoomInFont'
  | 'zoomOutFont'
  | 'resetFont';

export interface KeybindingDef {
  id: KeybindingActionId;
  label: string;
  category: '编辑与预览' | 'AI 与学术工具' | '导航与窗口';
  defaultCombo: string;
}

export const KEYBINDING_DEFS: KeybindingDef[] = [
  { id: 'quickOpen', label: '快速打开项目文件', category: '导航与窗口', defaultCombo: 'Mod+p' },
  { id: 'toggleSidebar', label: '显示/隐藏左侧边栏', category: '导航与窗口', defaultCombo: 'Mod+b' },
  { id: 'toggleBottomPanel', label: '显示/隐藏底部问题抽屉', category: '导航与窗口', defaultCombo: 'Mod+j' },
  { id: 'globalSearch', label: '项目跨文件全局搜索', category: '导航与窗口', defaultCombo: 'Mod+Shift+f' },
  { id: 'toggleVisualMode', label: '无损切换源码 / 可视化模式', category: '编辑与预览', defaultCombo: 'Mod+Shift+v' },
  { id: 'openAiAssistant', label: '打开 AI 润色与报错诊断助手', category: 'AI 与学术工具', defaultCombo: 'Mod+Shift+a' },
  { id: 'openMathPanel', label: '打开数学公式与符号面板', category: 'AI 与学术工具', defaultCombo: 'Mod+Shift+m' },
  { id: 'openTableEditor', label: '打开可视化 LaTeX 表格编辑器', category: 'AI 与学术工具', defaultCombo: 'Mod+Shift+t' },
  { id: 'openHistory', label: '打开本地版本历史与 Diff', category: 'AI 与学术工具', defaultCombo: 'Mod+Shift+h' },
  { id: 'openArxivExport', label: '打开 arXiv 源码清理打包器', category: 'AI 与学术工具', defaultCombo: 'Mod+Shift+e' },
  { id: 'openKeybindings', label: '快捷键与扩展插件中心', category: '导航与窗口', defaultCombo: 'Mod+,' },
  { id: 'zoomInFont', label: '增大编辑器字号', category: '编辑与预览', defaultCombo: 'Mod+=' },
  { id: 'zoomOutFont', label: '减小编辑器字号', category: '编辑与预览', defaultCombo: 'Mod+-' },
  { id: 'resetFont', label: '重置编辑器字号 (13.5px)', category: '编辑与预览', defaultCombo: 'Mod+0' },
];

const STORAGE_KEY = 'mylatex_keybindings_v1';

export type KeybindingMap = Record<KeybindingActionId, string>;

export function getDefaultKeybindings(): KeybindingMap {
  const map = {} as KeybindingMap;
  for (const def of KEYBINDING_DEFS) {
    map[def.id] = def.defaultCombo;
  }
  return map;
}

export function loadKeybindings(): KeybindingMap {
  const defaults = getDefaultKeybindings();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<KeybindingMap>;
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

export function saveKeybindings(map: KeybindingMap) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

/**
 * Converts a KeyboardEvent into a canonical combo string like `Mod+Shift+a` or `Mod+,`.
 */
export function eventToCombo(e: KeyboardEvent): string | null {
  const k = e.key;
  if (['Meta', 'Control', 'Shift', 'Alt'].includes(k)) return null;
  const parts: string[] = [];
  if (e.metaKey || e.ctrlKey) parts.push('Mod');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');

  let normalized = k;
  if (k === '+') normalized = '=';
  else if (k.length === 1) normalized = k.toLowerCase();
  parts.push(normalized);
  return parts.join('+');
}

export function matchesCombo(e: KeyboardEvent, combo: string): boolean {
  if (!combo) return false;
  const ev = eventToCombo(e);
  if (!ev) return false;
  if (ev.toLowerCase() === combo.toLowerCase()) return true;
  // Also allow `Mod+Shift+=` when user presses `Cmd++`
  if (combo === 'Mod+=' && (e.metaKey || e.ctrlKey) && !e.altKey && (e.key === '=' || e.key === '+')) {
    return true;
  }
  return false;
}

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return true;
  const plat = (navigator.platform || navigator.userAgent || '').toLowerCase();
  return plat.includes('mac') || plat.includes('iphone') || plat.includes('ipad');
}

export function formatComboDisplay(combo: string): string {
  const mac = isMacPlatform();
  const parts = combo.split('+').map((part) => {
    if (part === 'Mod') return mac ? '⌘' : 'Ctrl';
    if (part === 'Shift') return mac ? '⇧' : 'Shift';
    if (part === 'Alt') return mac ? '⌥' : 'Alt';
    if (part === 'Enter') return mac ? '↵' : 'Enter';
    if (part.length === 1) return part.toUpperCase();
    return part;
  });
  return mac ? parts.join('') : parts.join('+');
}

export function modClickLabel(): string {
  return isMacPlatform() ? '⌘点击' : 'Ctrl+点击';
}

export function modKeyLabel(): string {
  return isMacPlatform() ? '⌘' : 'Ctrl+';
}
