'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  Plus,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  XCircle,
  Zap,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { useSession } from '@/lib/auth-client';

interface SafeByokKey {
  id: string;
  label: string;
  provider: 'openai' | 'gemini' | 'anthropic' | 'openrouter' | 'custom';
  baseUrl: string | null;
  defaultModel: string;
  keyLast4: string;
  isDefault: boolean;
  status: 'untested' | 'active' | 'invalid';
  lastTestedAt: string | null;
  createdAt: string;
}

const PROVIDER_DEFAULTS: Record<
  SafeByokKey['provider'],
  { label: string; model: string; baseUrl: string; placeholder: string }
> = {
  gemini: {
    label: 'Google Gemini (Free Tier Available)',
    model: 'gemini-2.5-flash',
    baseUrl: '',
    placeholder: 'AIza...',
  },
  openai: {
    label: 'OpenAI',
    model: 'gpt-4o-mini',
    baseUrl: 'https://api.openai.com/v1',
    placeholder: 'sk-...',
  },
  anthropic: {
    label: 'Anthropic Claude',
    model: 'claude-3-5-sonnet-latest',
    baseUrl: '',
    placeholder: 'sk-ant-...',
  },
  openrouter: {
    label: 'OpenRouter (Free & Paid Models)',
    model: 'openai/gpt-4o-mini',
    baseUrl: 'https://openrouter.ai/api/v1',
    placeholder: 'sk-or-...',
  },
  custom: {
    label: 'Custom OpenAI-Compatible (Ollama / Groq / vLLM)',
    model: 'llama-3.3-70b-versatile',
    baseUrl: 'https://api.groq.com/openai/v1',
    placeholder: 'gsk_... or custom key',
  },
};

export default function ByokKeysPage() {
  const { data: session, isPending } = useSession();
  const [keys, setKeys] = useState<SafeByokKey[]>([]);
  const [loadingKeys, setLoadingKeys] = useState(true);

  const [provider, setProvider] = useState<SafeByokKey['provider']>('gemini');
  const [label, setLabel] = useState('My Gemini Key');
  const [defaultModel, setDefaultModel] = useState(PROVIDER_DEFAULTS.gemini.model);
  const [baseUrl, setBaseUrl] = useState(PROVIDER_DEFAULTS.gemini.baseUrl);
  const [apiKey, setApiKey] = useState('');
  const [isDefault, setIsDefault] = useState(true);

  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const fetchKeys = useCallback(async () => {
    setLoadingKeys(true);
    try {
      const resp = await fetch('/api/keys');
      if (resp.ok) {
        const data = await resp.json();
        setKeys(data.keys || []);
      }
    } finally {
      setLoadingKeys(false);
    }
  }, []);

  useEffect(() => {
    if (session?.user) {
      fetchKeys();
    } else if (!isPending) {
      setLoadingKeys(false);
    }
  }, [session, isPending, fetchKeys]);

  const handleProviderChange = (next: SafeByokKey['provider']) => {
    setProvider(next);
    setDefaultModel(PROVIDER_DEFAULTS[next].model);
    setBaseUrl(PROVIDER_DEFAULTS[next].baseUrl);
    setLabel(`My ${next.charAt(0).toUpperCase() + next.slice(1)} Key`);
  };

  const handleAddKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      const resp = await fetch('/api/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label,
          provider,
          apiKey,
          defaultModel,
          baseUrl: baseUrl.trim() || undefined,
          isDefault,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setFeedback({ type: 'err', text: data.error || 'Could not save key.' });
      } else {
        setApiKey('');
        setFeedback({
          type: 'ok',
          text: `Saved "${data.key.label}" (••••${data.key.keyLast4}) encrypted in Neon Postgres.`,
        });
        await fetchKeys();
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Request failed.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestKey = async (id: string) => {
    setTestingId(id);
    setFeedback(null);
    try {
      const resp = await fetch(`/api/keys/${id}/test`, { method: 'POST' });
      const data = await resp.json();
      if (resp.ok && data.ok) {
        setFeedback({ type: 'ok', text: `Connection verified! Model "${data.model}" responded.` });
      } else {
        setFeedback({ type: 'err', text: data.error || 'Key verification failed.' });
      }
      await fetchKeys();
    } finally {
      setTestingId(null);
    }
  };

  const handleSetDefault = async (id: string) => {
    await fetch('/api/keys', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, isDefault: true }),
    });
    await fetchKeys();
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/keys?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    await fetchKeys();
  };

  if (!isPending && !session?.user) {
    return (
      <div className="min-h-screen bg-[#09090b] text-zinc-100">
        <Navbar />
        <main className="mx-auto max-w-xl px-4 py-20 text-center">
          <KeyRound className="mx-auto h-10 w-10 text-emerald-400" />
          <h1 className="mt-4 text-2xl font-bold text-white">Sign in to manage BYOK Keys</h1>
          <p className="mt-2 text-sm text-zinc-400">
            Your LLM API keys are encrypted server-side per account and never exposed to the browser.
          </p>
          <Link
            href="/login"
            className="mt-6 inline-flex rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-emerald-400"
          >
            Sign In / Create Account
          </Link>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      <Navbar />

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">BYOK AI Key Vault</h1>
            <p className="mt-1 text-sm text-zinc-400">
              Connect your own OpenAI, Gemini, Anthropic, OpenRouter, or custom OpenAI-compatible
              endpoint.
            </p>
          </div>
          <Link
            href="/studio"
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400"
          >
            <Sparkles className="h-4 w-4" />
            Launch 3D Studio
          </Link>
        </div>

        <div className="mt-6 flex items-start gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 text-xs text-emerald-200">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <p>
            <strong>Zero Browser Exposure:</strong> Keys are encrypted immediately on the server
            using <code>AES-256-GCM</code> before writing to Neon Postgres. Only the last 4
            characters are ever returned to your browser.
          </p>
        </div>

        {feedback && (
          <div
            className={`mt-5 rounded-lg border px-4 py-3 text-xs ${
              feedback.type === 'ok'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-red-500/30 bg-red-500/10 text-red-300'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="mt-8 grid gap-8 lg:grid-cols-12">
          {/* Add New Key Form */}
          <form
            onSubmit={handleAddKey}
            className="space-y-4 rounded-2xl border border-zinc-800 bg-[#111114] p-6 lg:col-span-5"
          >
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Plus className="h-4 w-4 text-emerald-400" />
              Add New Provider Key
            </h2>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">Provider</label>
              <select
                value={provider}
                onChange={(e) => handleProviderChange(e.target.value as SafeByokKey['provider'])}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
              >
                {Object.entries(PROVIDER_DEFAULTS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">Label</label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                required
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">API Key</label>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={PROVIDER_DEFAULTS[provider].placeholder}
                required
                autoComplete="off"
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">Model</label>
              <input
                type="text"
                value={defaultModel}
                onChange={(e) => setDefaultModel(e.target.value)}
                required
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-white outline-none focus:border-emerald-500"
              />
            </div>

            {(provider === 'openai' || provider === 'openrouter' || provider === 'custom') && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Base URL (Optional for OpenAI)
                </label>
                <input
                  type="url"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="https://api.openai.com/v1"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-white placeholder-zinc-500 outline-none focus:border-emerald-500"
                />
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-900 accent-emerald-500"
              />
              Set as default AI key for 3D Studio
            </label>

            <button
              type="submit"
              disabled={saving}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Encrypt &amp; Save Key
            </button>
          </form>

          {/* Saved Keys List */}
          <div className="rounded-2xl border border-zinc-800 bg-[#111114] p-6 lg:col-span-7">
            <h2 className="text-sm font-semibold text-white">Your Stored Keys ({keys.length})</h2>

            {loadingKeys ? (
              <div className="mt-6 flex items-center gap-2 text-xs text-zinc-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading vault...
              </div>
            ) : keys.length === 0 ? (
              <div className="mt-6 rounded-xl border border-dashed border-zinc-800 p-8 text-center">
                <KeyRound className="mx-auto h-8 w-8 text-zinc-600" />
                <p className="mt-3 text-sm font-medium text-zinc-300">No BYOK keys configured</p>
                <p className="mt-1 text-xs text-zinc-500">
                  Without a key, 3D Studio uses the built-in local deterministic planner. Add a free
                  Google Gemini or OpenRouter key to unlock full Art-Director &amp; Vision AI.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {keys.map((k) => (
                  <div
                    key={k.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-4 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-white">{k.label}</span>
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] uppercase text-zinc-300">
                          {k.provider}
                        </span>
                        {k.isDefault && (
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                            <Star className="h-2.5 w-2.5 fill-current" />
                            DEFAULT
                          </span>
                        )}
                        {k.status === 'active' && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Active
                          </span>
                        )}
                        {k.status === 'invalid' && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-red-400">
                            <XCircle className="h-3.5 w-3.5" /> Invalid
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-xs text-zinc-400">
                        <span>••••{k.keyLast4}</span>
                        <span>{k.defaultModel}</span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleTestKey(k.id)}
                        disabled={testingId === k.id}
                        className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800"
                      >
                        {testingId === k.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Zap className="h-3.5 w-3.5 text-amber-400" />
                        )}
                        Test
                      </button>

                      {!k.isDefault && (
                        <button
                          type="button"
                          onClick={() => handleSetDefault(k.id)}
                          className="rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
                        >
                          Set Default
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDelete(k.id)}
                        title="Delete key"
                        className="rounded-md border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-400 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
