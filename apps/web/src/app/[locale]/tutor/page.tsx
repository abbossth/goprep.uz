'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Button, Card } from '@goprep/ui';
import { apiFetch } from '@/lib/api-client';

interface TutorMsg {
  id: string;
  role: string;
  content: string;
  ttsObjectKey?: string | null;
}

export default function TutorPage() {
  const { locale } = useParams<{ locale: string }>();
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [persona, setPersona] = useState<'friendly' | 'strict_examiner' | 'motivational'>('friendly');
  const [messages, setMessages] = useState<TutorMsg[]>([]);
  const [input, setInput] = useState('');
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ conversations: Array<{ id: string; persona: string; messages: TutorMsg[] }> }>(
      '/tutor/conversations',
    )
      .then(async (res) => {
        if (res.conversations.length > 0) {
          const first = res.conversations[0]!;
          setConversationId(first.id);
          setMessages(first.messages);
        } else {
          const created = await apiFetch<{ conversation: { id: string } }>('/tutor/conversations', {
            method: 'POST',
            body: JSON.stringify({ persona }),
          });
          setConversationId(created.conversation.id);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Avval tizimga kiring'));
  }, []);

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!conversationId || !input.trim()) return;
    const text = input.trim();
    setInput('');
    setMessages((prev) => [...prev, { id: `local_${Date.now()}`, role: 'user', content: text }]);
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ message: TutorMsg }>(
        `/tutor/conversations/${conversationId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ message: text, locale, persona }),
        },
      );
      setMessages((prev) => [...prev, res.message]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xabar yuborishda xatolik');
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
      setError(err instanceof Error ? err.message : 'TTS xatosi');
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Ustoz AI — Shaxsiy IELTS Tutor</h1>
          <p className="text-xs text-slate-500">
            Grammatika, lug‘at va oxirgi xatolaringizni o‘zbek/rus/ingliz tilida tushuntiradi.
          </p>
        </div>

        <select
          aria-label="Tutor persona"
          value={persona}
          onChange={(e) => setPersona(e.target.value as typeof persona)}
          className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs font-semibold dark:border-slate-700"
        >
          <option value="friendly">Do‘stona Ustoz</option>
          <option value="strict_examiner">Qattiqqo‘l Eksaminer</option>
          <option value="motivational">Motivatsion Murabbiy</option>
        </select>
      </div>

      <Card className="space-y-4">
        <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1">
          {messages.length === 0 && (
            <p className="text-sm text-slate-500">
              Savol bering: masalan, &ldquo;Task 2 da Coherence &amp; Cohesion ni qanday 7.5 ga ko‘taraman?&rdquo;
            </p>
          )}
          {messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-2xl p-3.5 text-sm ${
                m.role === 'user'
                  ? 'ml-8 bg-teal-600 text-white'
                  : 'mr-8 bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
              }`}
            >
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.role === 'assistant' && !m.id.startsWith('local_') && (
                <div className="mt-2 space-y-2">
                  <button
                    type="button"
                    onClick={() => listenMessage(m.id)}
                    className="text-xs font-semibold text-teal-600 underline dark:text-teal-400 cursor-pointer"
                  >
                    Tinglash (Uzbek TTS)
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
            placeholder="Ustozga savolingizni yozing..."
            className="flex-1 rounded-xl border border-slate-300 bg-transparent px-3.5 py-2.5 text-sm dark:border-slate-700"
          />
          <Button type="submit" disabled={loading || !conversationId}>
            {loading ? '...' : 'Yuborish'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
