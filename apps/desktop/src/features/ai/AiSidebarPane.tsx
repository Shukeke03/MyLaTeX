import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileCode2,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Replace,
  Settings2,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
  Zap,
} from 'lucide-react';

import { ipc } from '../../lib/ipc';
import { formatComboDisplay } from '../../lib/keybindings';
import { useIdeStore } from '../../store/useIdeStore';
import type {
  AiChatThreadItem,
  AiConfig,
  AiConnectionTestResult,
  AiModelOption,
  AiProvider,
  GeminiThinkingLevel,
  OpenAiReasoningEffort,
} from '../../types/ide';

interface ParsedSegment {
  type: 'text' | 'code';
  lang?: string;
  content: string;
}

/**
 * Splits assistant Markdown reply into prose segments and fenced code blocks
 * so every LaTeX block gets crisp 1-click Copy / Insert / Replace actions (Codex style).
 */
function parseMarkdownSegments(text: string): ParsedSegment[] {
  const segments: ParsedSegment[] = [];
  const regex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    if (m.index > lastIndex) {
      const before = text.slice(lastIndex, m.index).trim();
      if (before) segments.push({ type: 'text', content: before });
    }
    segments.push({
      type: 'code',
      lang: m[1] || 'latex',
      content: m[2].trim(),
    });
    lastIndex = m.index + m[0].length;
  }
  if (lastIndex < text.length) {
    const tail = text.slice(lastIndex).trim();
    if (tail) segments.push({ type: 'text', content: tail });
  }
  return segments;
}

const DEFAULT_CFG: AiConfig = {
  activeProvider: 'gemini',
  openaiApiKey: '',
  openaiBaseUrl: 'https://api.openai.com/v1',
  openaiModel: '',
  openaiFastMode: false,
  openaiReasoningEffort: 'auto',
  geminiApiKey: '',
  geminiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  geminiModel: '',
  geminiThinkingLevel: 'auto',
  temperature: 0.3,
};

const OPENAI_EFFORT_OPTIONS: { value: OpenAiReasoningEffort; label: string }[] = [
  { value: 'auto', label: '自动' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'xhigh', label: 'Extra High' },
];

const GEMINI_THINKING_OPTIONS: { value: GeminiThinkingLevel; label: string }[] = [
  { value: 'auto', label: '自动' },
  { value: 'minimal', label: 'Minimal' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

export function AiSidebarPane({ width }: { width: number }) {
  const launch = useIdeStore((s) => s.aiAssistantLaunch);
  const closeAiAssistant = useIdeStore((s) => s.closeAiAssistant);
  const savedConfig = useIdeStore((s) => s.aiConfig);
  const saveAiConfigState = useIdeStore((s) => s.saveAiConfigState);
  const activeTabPath = useIdeStore((s) => s.activeTabPath);
  const tabs = useIdeStore((s) => s.tabs);
  const editorSelection = useIdeStore((s) => s.editorSelection);
  const insertTextInEditor = useIdeStore((s) => s.insertTextInEditor);
  const replaceRangeInEditor = useIdeStore((s) => s.replaceRangeInEditor);
  const showToast = useIdeStore((s) => s.showToast);

  const [showConfig, setShowConfig] = useState(false);
  const [cfg, setCfg] = useState<AiConfig>(DEFAULT_CFG);
  const messages = useIdeStore((s) => s.aiChatMessages);
  const setMessages = useIdeStore((s) => s.setAiChatMessages);
  const clearMessages = useIdeStore((s) => s.clearAiChatMessages);
  const [prompt, setPrompt] = useState('');
  const [includeContext, setIncludeContext] = useState(true);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [showOpenaiKey, setShowOpenaiKey] = useState(false);
  const [testingProvider, setTestingProvider] = useState<AiProvider | null>(null);
  const [testResults, setTestResults] = useState<Partial<Record<AiProvider, AiConnectionTestResult>>>({});

  // Live API-fetched models per provider (never hardcoded!)
  const [modelsByProvider, setModelsByProvider] = useState<Record<AiProvider, AiModelOption[]>>({
    openai: [],
    gemini: [],
  });
  const [loadingModels, setLoadingModels] = useState<Partial<Record<AiProvider, boolean>>>({});
  const [modelErrors, setModelErrors] = useState<Partial<Record<AiProvider, string | null>>>({});
  const [customModelMode, setCustomModelMode] = useState<Partial<Record<AiProvider, boolean>>>({});
  const fetchedKeySigRef = useRef<Partial<Record<AiProvider, string>>>({});

  const endRef = useRef<HTMLDivElement | null>(null);
  const messagesRef = useRef<AiChatThreadItem[]>(messages);
  messagesRef.current = messages;

  useEffect(() => {
    if (savedConfig) {
      setCfg({
        ...DEFAULT_CFG,
        ...savedConfig,
      });
    }
  }, [savedConfig]);

  const activeTab = useMemo(
    () => tabs.find((t) => t.path === activeTabPath) ?? null,
    [tabs, activeTabPath]
  );

  const openaiKeyConfigured = cfg.openaiApiKey.trim().length > 0;
  const geminiKeyConfigured = cfg.geminiApiKey.trim().length > 0;
  const activeKeyConfigured =
    cfg.activeProvider === 'openai' ? openaiKeyConfigured : geminiKeyConfigured;

  const persistPatch = useCallback(
    async (patch: Partial<AiConfig>) => {
      const next: AiConfig = { ...cfg, ...patch };
      setCfg(next);
      try {
        await saveAiConfigState(next);
      } catch {
        // ignore transient save error
      }
    },
    [cfg, saveAiConfigState]
  );

  const loadModelsForProvider = useCallback(
    async (targetCfg: AiConfig, provider: AiProvider, silent = false) => {
      const key =
        provider === 'openai' ? targetCfg.openaiApiKey.trim() : targetCfg.geminiApiKey.trim();
      if (!key) return;
      const base =
        provider === 'openai' ? targetCfg.openaiBaseUrl.trim() : targetCfg.geminiBaseUrl.trim();
      const sig = `${key.slice(0, 8)}:${key.length}:${base}`;

      setLoadingModels((p) => ({ ...p, [provider]: true }));
      setModelErrors((p) => ({ ...p, [provider]: null }));
      try {
        const list = await ipc.fetchAiModels(targetCfg, provider);
        fetchedKeySigRef.current[provider] = sig;
        setModelsByProvider((p) => ({ ...p, [provider]: list }));
        if (!silent && list.length > 0) {
          showToast(`已从 API 拉取 ${list.length} 个可用模型`, 'success');
        }
      } catch (err) {
        if (!silent) {
          setModelErrors((p) => ({ ...p, [provider]: String(err) }));
        }
      } finally {
        setLoadingModels((p) => ({ ...p, [provider]: false }));
      }
    },
    [showToast]
  );

  // Auto-discover available models from the connected API once a key is present
  useEffect(() => {
    const provider = cfg.activeProvider;
    const key = provider === 'openai' ? cfg.openaiApiKey.trim() : cfg.geminiApiKey.trim();
    if (!key) return;
    const base = provider === 'openai' ? cfg.openaiBaseUrl.trim() : cfg.geminiBaseUrl.trim();
    const sig = `${key.slice(0, 8)}:${key.length}:${base}`;
    if (fetchedKeySigRef.current[provider] === sig && modelsByProvider[provider].length > 0) {
      return;
    }
    if (loadingModels[provider]) return;
    void loadModelsForProvider(cfg, provider, true);
  }, [
    cfg.activeProvider,
    cfg.openaiApiKey,
    cfg.openaiBaseUrl,
    cfg.geminiApiKey,
    cfg.geminiBaseUrl,
    modelsByProvider,
    loadingModels,
    loadModelsForProvider,
    cfg,
  ]);

  const sendPrompt = useCallback(
    async (textOverride?: string) => {
      const content = (textOverride ?? prompt).trim();
      if (!content || sending) return;

      const sel = useIdeStore.getState().editorSelection;
      const curTab = useIdeStore
        .getState()
        .tabs.find((t) => t.path === useIdeStore.getState().activeTabPath);
      const selRange = sel && sel.text.trim() ? { from: sel.from, to: sel.to } : undefined;

      const userItem: AiChatThreadItem = {
        id: `u-${Date.now()}`,
        role: 'user',
        content,
        selectionRange: selRange,
      };
      const nextHistory = [...messagesRef.current, userItem];
      setMessages(nextHistory);
      if (!textOverride) setPrompt('');
      setSending(true);
      setErrorMsg(null);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);

      try {
        const activeModel =
          cfg.activeProvider === 'openai' ? cfg.openaiModel.trim() : cfg.geminiModel.trim();
        const res = await ipc.runAiChat({
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
          contextFile: includeContext ? curTab?.path ?? null : null,
          contextSelection:
            includeContext && sel && sel.text.trim() ? sel.text : null,
          contextDocument:
            includeContext && (!sel || !sel.text.trim()) && curTab && !curTab.isBinary
              ? curTab.content
              : null,
          providerOverride: cfg.activeProvider,
          modelOverride: activeModel || null,
          openaiFastModeOverride:
            cfg.activeProvider === 'openai' ? cfg.openaiFastMode : null,
          openaiReasoningEffortOverride:
            cfg.activeProvider === 'openai' ? cfg.openaiReasoningEffort : null,
          geminiThinkingLevelOverride:
            cfg.activeProvider === 'gemini' ? cfg.geminiThinkingLevel : null,
        });

        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            content: res.content,
            selectionRange: selRange,
            model: res.model,
            fastMode: res.fastMode,
          },
        ]);
        setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
      } catch (err) {
        setErrorMsg(String(err));
      } finally {
        setSending(false);
      }
    },
    [
      prompt,
      sending,
      includeContext,
      cfg.activeProvider,
      cfg.openaiModel,
      cfg.geminiModel,
      cfg.openaiFastMode,
      cfg.openaiReasoningEffort,
      cfg.geminiThinkingLevel,
      setMessages,
    ]
  );

  useEffect(() => {
    if (!launch) return;
    if (launch.openSettingsTab) {
      setShowConfig(true);
      return;
    }
    setShowConfig(false);
    if (launch.prompt) {
      if (launch.autoSend) {
        void sendPrompt(launch.prompt);
      } else {
        setPrompt(launch.prompt);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launch?.nonce]);

  const handleSaveConfig = async () => {
    try {
      await saveAiConfigState(cfg);
      const latest = useIdeStore.getState().aiConfig ?? cfg;
      setCfg({ ...DEFAULT_CFG, ...latest });
      setShowConfig(false);
      if (latest.activeProvider === 'openai' && latest.openaiApiKey.trim()) {
        void loadModelsForProvider(latest, 'openai', true);
      } else if (latest.activeProvider === 'gemini' && latest.geminiApiKey.trim()) {
        void loadModelsForProvider(latest, 'gemini', true);
      }
    } catch (err) {
      showToast(`保存配置失败: ${String(err)}`, 'error');
    }
  };

  const handleTest = async (provider: AiProvider) => {
    setTestingProvider(provider);
    try {
      const res = await ipc.testAiConnection(cfg, provider);
      setTestResults((prev) => ({ ...prev, [provider]: res }));
      if (res.ok) {
        void loadModelsForProvider(cfg, provider, true);
      }
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [provider]: { ok: false, provider, latencyMs: 0, message: String(err) },
      }));
    } finally {
      setTestingProvider(null);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1400);
  };

  const activeProviderModels = modelsByProvider[cfg.activeProvider];
  const activeSelectedModel =
    cfg.activeProvider === 'openai' ? cfg.openaiModel : cfg.geminiModel;

  const renderConfigModelSelector = (provider: AiProvider) => {
    const isConfigured = provider === 'openai' ? openaiKeyConfigured : geminiKeyConfigured;
    if (!isConfigured) return null;

    const list = modelsByProvider[provider];
    const selected = provider === 'openai' ? cfg.openaiModel : cfg.geminiModel;
    const isLoading = Boolean(loadingModels[provider]);
    const isCustom = Boolean(customModelMode[provider]);
    const err = modelErrors[provider];

    const setModelValue = (val: string) => {
      if (provider === 'openai') {
        setCfg((p) => ({ ...p, openaiModel: val }));
      } else {
        setCfg((p) => ({ ...p, geminiModel: val }));
      }
    };

    return (
      <div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 3 }}>
          <label className="orca-ai-label" style={{ marginBottom: 0 }}>
            模型
          </label>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="orca-mini-pill"
              style={{ height: 19, fontSize: 10.5, padding: '0 5px' }}
              disabled={isLoading}
              onClick={() => void loadModelsForProvider(cfg, provider, false)}
              title="从当前 API 实时拉取可用模型列表"
            >
              <RefreshCw size={10} className={isLoading ? 'spin' : ''} />
              <span>{isLoading ? '拉取中' : '拉取模型'}</span>
            </button>
            <button
              type="button"
              className="orca-mini-pill"
              style={{ height: 19, fontSize: 10.5, padding: '0 5px' }}
              onClick={() => setCustomModelMode((p) => ({ ...p, [provider]: !p[provider] }))}
            >
              {isCustom ? '列表选择' : '手动填写'}
            </button>
          </div>
        </div>

        {isCustom || list.length === 0 ? (
          <input
            className="orca-input"
            value={selected}
            onChange={(e) => setModelValue(e.target.value)}
            placeholder={isLoading ? '正在从 API 获取可用模型...' : '留空走默认，或输入模型 ID'}
          />
        ) : (
          <select
            className="orca-input"
            value={selected}
            onChange={(e) => setModelValue(e.target.value)}
          >
            <option value="">自动选择默认模型</option>
            {selected && !list.some((m) => m.id === selected) && (
              <option value={selected}>{selected}</option>
            )}
            {list.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label !== m.id ? `${m.label} (${m.id})` : m.id}
              </option>
            ))}
          </select>
        )}

        {err && (
          <div style={{ fontSize: 11, color: 'var(--orca-danger)', marginTop: 3 }}>
            {err}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className="orca-ai-sidebar" style={{ width }}>
      {/* Clean 40px Codex-style Header */}
      <div className="orca-pane-header" style={{ paddingLeft: 12, paddingRight: 8 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Sparkles size={14} color="var(--orca-accent)" />
          <span style={{ fontSize: 13, fontWeight: 600 }}>AI 助手</span>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
          <button
            className="orca-icon-btn"
            style={{ width: 26, height: 26 }}
            onClick={() => {
              clearMessages();
              setErrorMsg(null);
              setShowConfig(false);
            }}
            title="新建对话"
          >
            <Plus size={15} />
          </button>
          <button
            className={`orca-icon-btn ${showConfig ? 'active' : ''}`}
            style={{ width: 26, height: 26 }}
            onClick={() => setShowConfig((v) => !v)}
            title="配置 OpenAI / Google AI Studio API"
          >
            <Settings2 size={14} />
          </button>
          <button
            className="orca-icon-btn"
            style={{ width: 26, height: 26 }}
            onClick={closeAiAssistant}
            title={`收起右侧 AI 侧栏 (${formatComboDisplay('Mod+Shift+a')})`}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {showConfig ? (
        <div className="orca-ai-scroll" style={{ padding: 12, gap: 10 }}>
          <div
            style={{
              padding: '8px 10px',
              borderRadius: 8,
              border: '1px solid var(--orca-border)',
              background: 'var(--orca-surface)',
              display: 'flex',
              alignItems: 'flex-start',
              gap: 7,
              fontSize: 12,
              lineHeight: 1.5,
              color: 'var(--orca-fg-secondary)',
            }}
          >
            <ShieldCheck size={14} color="var(--orca-success)" style={{ flexShrink: 0, marginTop: 2 }} />
            <span>API Key 仅以本机 0600 权限保存，不进入项目文件夹。接入 Key 后自动拉取可用模型。</span>
          </div>

          {/* Google AI Studio */}
          <div
            className="orca-ai-card"
            style={{
              borderColor:
                cfg.activeProvider === 'gemini' ? 'var(--orca-accent)' : 'var(--orca-border)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13 }}>
                <KeyRound size={13} color="var(--orca-accent)" />
                <span>Google AI Studio</span>
              </span>
              {cfg.activeProvider === 'gemini' ? (
                <span className="orca-pill-tag">使用中</span>
              ) : (
                <button
                  className="orca-mini-pill accent"
                  style={{ height: 22, fontSize: 11 }}
                  onClick={() => setCfg((p) => ({ ...p, activeProvider: 'gemini' }))}
                >
                  切换使用
                </button>
              )}
            </div>

            <div>
              <label className="orca-ai-label">API Key</label>
              <div style={{ display: 'flex', gap: 4 }}>
                <input
                  className="orca-input"
                  type={showGeminiKey ? 'text' : 'password'}
                  value={cfg.geminiApiKey}
                  onChange={(e) => setCfg((p) => ({ ...p, geminiApiKey: e.target.value }))}
                  placeholder="AIzaSy..."
                />
                <button
                  className="orca-icon-btn"
                  style={{ width: 30, height: 30, border: '1px solid var(--orca-border)', flexShrink: 0 }}
                  onClick={() => setShowGeminiKey((v) => !v)}
                >
                  {showGeminiKey ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
              </div>
            </div>

            {renderConfigModelSelector('gemini')}

            <details className="orca-ai-advanced">
              <summary>高级接口设置（Base URL）</summary>
              <div style={{ marginTop: 6 }}>
                <label className="orca-ai-label">Base URL</label>
                <input
                  className="orca-input"
                  value={cfg.geminiBaseUrl}
                  onChange={(e) => setCfg((p) => ({ ...p, geminiBaseUrl: e.target.value }))}
                />
              </div>
            </details>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <button
                className="orca-mini-pill"
                disabled={testingProvider === 'gemini'}
                onClick={() => void handleTest('gemini')}
              >
                {testingProvider === 'gemini' ? <Loader2 size={11} className="spin" /> : null}
                测试连接
              </button>
              {testResults.gemini && (
                <span
                  style={{
                    fontSize: 11.5,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    color: testResults.gemini.ok ? 'var(--orca-success)' : 'var(--orca-danger)',
                  }}
                >
                  {testResults.gemini.ok ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                  {testResults.gemini.message}
                </span>
              )}
            </div>
          </div>

          {/* OpenAI */}
          <div
            className="orca-ai-card"
            style={{
              borderColor:
                cfg.activeProvider === 'openai' ? 'var(--orca-accent)' : 'var(--orca-border)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13 }}>
                <KeyRound size={13} color="var(--orca-success)" />
                <span>OpenAI</span>
              </span>
              {cfg.activeProvider === 'openai' ? (
                <span className="orca-pill-tag">使用中</span>
              ) : (
                <button
                  className="orca-mini-pill accent"
                  style={{ height: 22, fontSize: 11 }}
                  onClick={() => setCfg((p) => ({ ...p, activeProvider: 'openai' }))}
                >
                  切换使用
                </button>
              )}
            </div>

            <div>
              <label className="orca-ai-label">API Key</label>
              <div style={{ display: 'flex', gap: 4 }}>
                <input
                  className="orca-input"
                  type={showOpenaiKey ? 'text' : 'password'}
                  value={cfg.openaiApiKey}
                  onChange={(e) => setCfg((p) => ({ ...p, openaiApiKey: e.target.value }))}
                  placeholder="sk-..."
                />
                <button
                  className="orca-icon-btn"
                  style={{ width: 30, height: 30, border: '1px solid var(--orca-border)', flexShrink: 0 }}
                  onClick={() => setShowOpenaiKey((v) => !v)}
                >
                  {showOpenaiKey ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
              </div>
            </div>

            {renderConfigModelSelector('openai')}

            <details className="orca-ai-advanced">
              <summary>高级接口设置（Base URL）</summary>
              <div style={{ marginTop: 6 }}>
                <label className="orca-ai-label">Base URL</label>
                <input
                  className="orca-input"
                  value={cfg.openaiBaseUrl}
                  onChange={(e) => setCfg((p) => ({ ...p, openaiBaseUrl: e.target.value }))}
                />
              </div>
            </details>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <button
                className="orca-mini-pill"
                disabled={testingProvider === 'openai'}
                onClick={() => void handleTest('openai')}
              >
                {testingProvider === 'openai' ? <Loader2 size={11} className="spin" /> : null}
                测试连接
              </button>
              {testResults.openai && (
                <span
                  style={{
                    fontSize: 11.5,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    color: testResults.openai.ok ? 'var(--orca-success)' : 'var(--orca-danger)',
                  }}
                >
                  {testResults.openai.ok ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                  {testResults.openai.message}
                </span>
              )}
            </div>
          </div>

          <button
            className="orca-primary-btn"
            style={{ height: 32, justifyContent: 'center', marginTop: 2 }}
            onClick={() => void handleSaveConfig()}
          >
            <Check size={14} />
            <span>保存配置</span>
          </button>
        </div>
      ) : (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          {/* Pure Conversational Feed (VS Code Codex Style) */}
          <div className="orca-ai-scroll" style={{ padding: '12px 10px', gap: 10 }}>
            {!activeKeyConfigured && (
              <button
                className="orca-ai-card"
                style={{
                  textAlign: 'left',
                  borderColor: 'var(--orca-warning)',
                  cursor: 'pointer',
                }}
                onClick={() => setShowConfig(true)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: 'var(--orca-warning)' }}>
                  <KeyRound size={13} />
                  <span>点击配置 OpenAI / Google AI Studio API Key</span>
                </div>
              </button>
            )}

            {messages.length === 0 && !sending && (
              <div style={{ margin: 'auto 6px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ textAlign: 'center', color: 'var(--orca-fg-muted)', fontSize: 12.5, lineHeight: 1.65 }}>
                  <Sparkles size={20} color="var(--orca-accent)" style={{ marginBottom: 6, opacity: 0.85 }} />
                  <div style={{ fontWeight: 600, color: 'var(--orca-fg)', fontSize: 13.5, marginBottom: 3 }}>
                    LaTeX 写作助手
                  </div>
                  直接输入指令，或选中左侧源码后提问，自动关联当前文档上下文。
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {[
                    '学术润色我当前选中的段落，保持 LaTeX 命令与公式不变',
                    '将选中内容改写为更精炼的顶会英文表达',
                    '帮我把当前段落中的公式或表述优化得更严谨',
                  ].map((example) => (
                    <button
                      key={example}
                      className="orca-ai-prompt-chip"
                      onClick={() => void sendPrompt(example)}
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div key={msg.id} className={`orca-chat-msg ${msg.role}`}>
                {msg.role === 'user' ? (
                  <div className="orca-chat-user-bubble">{msg.content}</div>
                ) : (
                  <div className="orca-chat-assistant-body">
                    {parseMarkdownSegments(msg.content).map((seg, idx) => {
                      if (seg.type === 'text') {
                        return (
                          <div key={idx} style={{ whiteSpace: 'pre-wrap', lineHeight: 1.65 }}>
                            {seg.content}
                          </div>
                        );
                      }
                      const key = `${msg.id}-${idx}`;
                      return (
                        <div key={key} className="orca-chat-code-block">
                          <div className="orca-chat-code-bar">
                            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--orca-fg-muted)' }}>
                              {seg.lang || 'latex'}
                            </span>
                            <div style={{ display: 'inline-flex', gap: 4 }}>
                              <button
                                className="orca-mini-pill"
                                style={{ height: 20, fontSize: 11, padding: '0 6px' }}
                                onClick={() => void handleCopy(key, seg.content)}
                              >
                                {copiedKey === key ? <Check size={10} /> : <Copy size={10} />}
                                <span>{copiedKey === key ? '已复制' : '复制'}</span>
                              </button>
                              <button
                                className="orca-mini-pill"
                                style={{ height: 20, fontSize: 11, padding: '0 6px' }}
                                onClick={() => {
                                  insertTextInEditor(seg.content);
                                  showToast('已插入到光标处', 'success');
                                }}
                              >
                                插入
                              </button>
                              {msg.selectionRange && (
                                <button
                                  className="orca-mini-pill accent"
                                  style={{ height: 20, fontSize: 11, padding: '0 6px' }}
                                  onClick={() => {
                                    replaceRangeInEditor(
                                      msg.selectionRange!.from,
                                      msg.selectionRange!.to,
                                      seg.content
                                    );
                                    showToast('已替换选中源码', 'success');
                                  }}
                                >
                                  <Replace size={10} /> 替换选区
                                </button>
                              )}
                            </div>
                          </div>
                          <pre className="orca-chat-code-pre">{seg.content}</pre>
                        </div>
                      );
                    })}
                    {(msg.model || msg.fastMode) && (
                      <div className="orca-chat-meta">
                        {msg.model && <span>{msg.model}</span>}
                        {msg.fastMode && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: '#d97706' }}>
                            <Zap size={10} /> Fast
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}

            {sending && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, color: 'var(--orca-fg-muted)', padding: '4px 6px' }}>
                <Loader2 size={13} className="spin" color="var(--orca-accent)" />
                <span>思考中...</span>
              </div>
            )}

            {errorMsg && (
              <div
                className="orca-ai-card"
                style={{ borderColor: 'var(--orca-danger)', color: 'var(--orca-danger)', fontSize: 12 }}
              >
                {errorMsg}
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Native VS Code Codex Bottom Composer: Live Model + Reasoning Effort + ⚡ Fast Toggle */}
          <div className="orca-ai-composer">
            <div className="orca-codex-input-box">
              {/* Row 1: Context Chip + Provider Toggle */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 6 }}>
                <button
                  className={`orca-mini-pill ${includeContext ? 'accent' : ''}`}
                  style={{ height: 21, padding: '0 7px', fontSize: 11 }}
                  onClick={() => setIncludeContext((v) => !v)}
                  title="点击切换是否自动附带当前文件/选区上下文"
                >
                  <FileCode2 size={11} />
                  <span>
                    {!includeContext
                      ? '不附带上下文'
                      : editorSelection && editorSelection.text.trim()
                        ? `已选 ${editorSelection.text.length} 字`
                        : activeTab?.name || '当前文档'}
                  </span>
                </button>

                <div className="orca-mode-switch" style={{ padding: 1 }}>
                  <button
                    className={`orca-mode-btn ${cfg.activeProvider === 'gemini' ? 'active' : ''}`}
                    style={{ height: 19, padding: '0 7px', fontSize: 11 }}
                    onClick={() => void persistPatch({ activeProvider: 'gemini' })}
                  >
                    Gemini
                  </button>
                  <button
                    className={`orca-mode-btn ${cfg.activeProvider === 'openai' ? 'active' : ''}`}
                    style={{ height: 19, padding: '0 7px', fontSize: 11 }}
                    onClick={() => void persistPatch({ activeProvider: 'openai' })}
                  >
                    OpenAI
                  </button>
                </div>
              </div>

              {/* Row 2: Prompt Input */}
              <textarea
                className="orca-codex-textarea"
                rows={3}
                style={{ width: '100%' }}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={`输入任何润色、翻译、改写或排错指令... (${formatComboDisplay('Mod+Enter')} 发送)`}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void sendPrompt();
                  }
                }}
              />

              {/* Row 3: Native Codex Inline Model + Reasoning Effort + ⚡ Fast Toggle + Send */}
              <div className="orca-codex-toolbar">
                <div className="orca-codex-controls">
                  {activeKeyConfigured ? (
                    <>
                      {/* Live Model Picker */}
                      <select
                        className="orca-codex-select"
                        aria-label="选择模型"
                        title="切换当前 API 账号下的可用模型"
                        value={activeSelectedModel}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (cfg.activeProvider === 'openai') {
                            void persistPatch({ openaiModel: val });
                          } else {
                            void persistPatch({ geminiModel: val });
                          }
                        }}
                      >
                        <option value="">
                          {loadingModels[cfg.activeProvider] ? '拉取模型中...' : '默认模型'}
                        </option>
                        {activeSelectedModel &&
                          !activeProviderModels.some((m) => m.id === activeSelectedModel) && (
                            <option value={activeSelectedModel}>{activeSelectedModel}</option>
                          )}
                        {activeProviderModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.id}
                          </option>
                        ))}
                      </select>

                      <button
                        className="orca-icon-btn"
                        style={{ width: 22, height: 22 }}
                        disabled={Boolean(loadingModels[cfg.activeProvider])}
                        onClick={() => void loadModelsForProvider(cfg, cfg.activeProvider, false)}
                        title="刷新可用模型列表"
                      >
                        <RefreshCw
                          size={11}
                          className={loadingModels[cfg.activeProvider] ? 'spin' : ''}
                        />
                      </button>

                      {/* Reasoning Effort (Native Codex style) */}
                      {cfg.activeProvider === 'openai' ? (
                        <select
                          className="orca-codex-select"
                          style={{ maxWidth: 82 }}
                          aria-label="OpenAI 推理强度"
                          title="Reasoning Effort"
                          value={cfg.openaiReasoningEffort}
                          onChange={(e) =>
                            void persistPatch({
                              openaiReasoningEffort: e.target.value as OpenAiReasoningEffort,
                            })
                          }
                        >
                          {OPENAI_EFFORT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <select
                          className="orca-codex-select"
                          style={{ maxWidth: 78 }}
                          aria-label="Gemini 思考深度"
                          title="Thinking Level"
                          value={cfg.geminiThinkingLevel}
                          onChange={(e) =>
                            void persistPatch({
                              geminiThinkingLevel: e.target.value as GeminiThinkingLevel,
                            })
                          }
                        >
                          {GEMINI_THINKING_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      )}

                      {/* Native Codex binary ⚡ Fast toggle (OpenAI only) */}
                      {cfg.activeProvider === 'openai' && (
                        <button
                          className={`orca-codex-fast-btn ${cfg.openaiFastMode ? 'fast-on' : ''}`}
                          onClick={() => void persistPatch({ openaiFastMode: !cfg.openaiFastMode })}
                          title="开关 Fast 加速模式"
                        >
                          <Zap size={11} />
                          <span>Fast</span>
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      className="orca-mini-pill"
                      style={{ height: 22, fontSize: 11, padding: '0 6px' }}
                      onClick={() => setShowConfig(true)}
                    >
                      <KeyRound size={11} />
                      <span>配置 API 后选择模型</span>
                    </button>
                  )}
                </div>

                <button
                  className="orca-primary-btn"
                  style={{
                    width: 28,
                    height: 28,
                    padding: 0,
                    borderRadius: 999,
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                  disabled={sending || !prompt.trim()}
                  onClick={() => void sendPrompt()}
                  title={`发送 (${formatComboDisplay('Mod+Enter')})`}
                >
                  {sending ? <Loader2 size={13} className="spin" /> : <ArrowUp size={14} />}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
