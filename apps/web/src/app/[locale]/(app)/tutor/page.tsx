'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button, Card } from '@goprep/ui';
import { apiFetch } from '@/lib/api-client';

interface TutorMsg {
  id: string;
  role: string;
  content: string;
  ttsObjectKey?: string | null;
}

interface TutorConv {
  id: string;
  title: string;
  persona: string;
  messages: TutorMsg[];
}

export default function TutorPage() {
  const { locale } = useParams<{ locale: string }>();
  const t = useTranslations('tutor');
  const tCommon = useTranslations('common');

  const [conversations, setConversations] = useState<TutorConv[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [persona, setPersona] = useState<'friendly' | 'strict_examiner' | 'motivational'>('friendly');
  const [messages, setMessages] = useState<TutorMsg[]>([]);
  const [input, setInput] = useState('');
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadConversations() {
    try {
      const res = await apiFetch<{ conversations: TutorConv[] }>('/tutor/conversations');
      if (res.conversations.length > 0) {
        setConversations(res.conversations);
        const target = res.conversations[0]!;
        setActiveId(target.id);
        setMessages(target.messages);
        setPersona((target.persona as typeof persona) || 'friendly');
      } else {
        await createNewConversation();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : tCommon('signInRequired'));
    }
  }

  async function createNewConversation() {
    const created = await apiFetch<{ conversation: TutorConv }>('/tutor/conversations', {
      method: 'POST',
      body: JSON.stringify({ persona }),
    });
    const conv = { ...created.conversation, messages: [] };
    setConversations((prev) => [conv, ...prev]);
    setActiveId(conv.id);
    setMessages([]);
  }

  async function renameActive() {
    if (!activeId) return;
    const current = conversations.find((c) => c.id === activeId);
    const nextTitle = window.prompt(t('rename'), current?.title ?? '');
    if (!nextTitle?.trim()) return;
    const res = await apiFetch<{ conversation: TutorConv }>(`/tutor/conversations/${activeId}`, {
      method: 'PATCH',
      body: JSON.stringify({ title: nextTitle.trim() }),
    });
    setConversations((prev) =>
      prev.map((c) => (c.id === activeId ? { ...c, title: res.conversation.title } : c)),
    );
  }

  async function deleteActive(id: string) {
    await apiFetch(`/tutor/conversations/${id}`, { method: 'DELETE' });
    const remaining = conversations.filter((c) => c.id !== id);
    setConversations(remaining);
    if (remaining[0]) {
      setActiveId(remaining[0].id);
      setMessages(remaining[0].messages);
    } else {
      await createNewConversation();
    }
  }

  useEffect(() => {
    void loadConversations();
  }, []);

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!activeId || !input.trim()) return;
    const text = input.trim();
    setInput('');
    setMessages((prev) => [...prev, { id: `local_${Date.now()}`, role: 'user', content: text }]);
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ message: TutorMsg }>(
        `/tutor/conversations/${activeId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ message: text, locale, persona }),
        },
      );
      setMessages((prev) => [...prev, res.message]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message failed');
    } finally {
      setLoading(false);
    }
  }

  async function listenMessage(messageId: string) {
    try {
      const res = await apiFetch<{ audioUrl: string }>(`/tutor/messages/${messageId}/tts`, {
        method: 'POST',
      });
      setAudioUrls((prev) => ({ ...prev, [messageId]: res.audioUrl }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'TTS failed');
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('title')}</h1>
          <p className="text-xs text-slate-500">{t('subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Tutor persona"
            value={persona}
            onChange={(e) => setPersona(e.target.value as typeof persona)}
            className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs font-semibold dark:border-slate-700"
          >
            <option value="friendly">{t('personaFriendly')}</option>
            <option value="strict_examiner">{t('personaStrict')}</option>
            <option value="motivational">{t('personaMotivational')}</option>
          </select>
          <Button size="sm" variant="outline" onClick={createNewConversation}>
            + {t('newChat')}
          </Button>
          {activeId && (
            <>
              <Button size="sm" variant="ghost" onClick={renameActive}>
                {t('rename')}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => deleteActive(activeId)}>
                {tCommon('delete')}
              </Button>
            </>
          )}
        </div>
      </div>

      {conversations.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {conversations.map((c) => (
            <Button
              key={c.id}
              size="sm"
              variant={c.id === activeId ? 'primary' : 'outline'}
              onClick={() => {
                setActiveId(c.id);
                setMessages(c.messages);
              }}
            >
              {c.title}
            </Button>
          ))}
        </div>
      )}

      <Card className="space-y-4">
        <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1">
          {messages.length === 0 && <p className="text-sm text-slate-500">{t('emptyHint')}</p>}
          {messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-2xl p-3.5 text-sm ${
                m.role === 'user'
                  ? 'ml-8 bg-brand-600 text-white'
                  : 'mr-8 bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
              }`}
            >
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.role === 'assistant' && !m.id.startsWith('local_') && (
                <div className="mt-2 space-y-2">
                  <button
                    type="button"
                    onClick={() => listenMessage(m.id)}
                    className="text-xs font-semibold text-brand-600 underline dark:text-brand-400 cursor-pointer"
                  >
                    {t('listen')}
                  </button>
                  {audioUrls[m.id] && (
                    <audio controls preload="none" src={audioUrls[m.id]} className="w-full" />
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {error && <p className="text-xs text-rose-600">{error}</p>}

        <form onSubmit={sendMessage} className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t('placeholder')}
            className="flex-1 rounded-xl border border-slate-300 bg-transparent px-3.5 py-2.5 text-sm dark:border-slate-700"
          />
          <Button type="submit" disabled={loading || !activeId}>
            {loading ? '...' : t('send')}
          </Button>
        </form>
      </Card>
    </div>
  );
}
