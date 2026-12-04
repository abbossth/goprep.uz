'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  AudioLines,
  Hand,
  Headphones,
  Mic,
  NotebookPen,
  Plus,
  SendHorizontal,
  Trash2,
  Volume2,
} from 'lucide-react';
import { TUTOR_PERSONAS, type TutorPersona } from '@goprep/shared';
import { Badge, buttonClass, cn } from '@goprep/ui';
import { UstozFace, type FaceMood } from '@/components/brand/UstozFace';
import { useFaceQuirks } from '@/components/ustoz/useFaceQuirks';
import { TutorLimitsCard, useTutorLimits } from '@/components/ustoz/TutorLimits';
import { apiFetch } from '@/lib/api-client';
import {
  isVoiceSupported,
  primeVoiceAudio,
  type PrimedVoiceAudio,
} from '@/components/ustoz/live-audio';

const VoiceRoom = dynamic(() => import('@/components/ustoz/VoiceRoom').then((m) => m.VoiceRoom), {
  ssr: false,
});

interface TutorMsg {
  id: string;
  role: string;
  content: string;
  createdAt?: string;
}

interface TutorConv {
  id: string;
  title: string;
  persona: string;
  updatedAt?: string;
  messages: TutorMsg[];
}

const PERSONAS: Array<{ id: TutorPersona; mood: FaceMood; label: string; desc: string }> = [
  { id: 'auto', mood: 'surprised', label: 'personaAuto', desc: 'personaAutoDesc' },
  { id: 'friendly', mood: 'happy', label: 'personaFriendly', desc: 'personaFriendlyDesc' },
  { id: 'strict_examiner', mood: 'annoyed', label: 'personaStrict', desc: 'personaStrictDesc' },
  { id: 'hot_tempered', mood: 'furious', label: 'personaHot', desc: 'personaHotDesc' },
  {
    id: 'motivational',
    mood: 'proud',
    label: 'personaMotivational',
    desc: 'personaMotivationalDesc',
  },
];

/** 18+ persona: shown to admins only (the API refuses it for everyone else). */
const ADMIN_PERSONAS: typeof PERSONAS = [
  { id: 'uncensored', mood: 'furious', label: 'personaUncensored', desc: 'personaUncensoredDesc' },
];

const DEFAULT_TITLES = new Set(['Ustoz bilan suhbat', 'New chat']);

export default function TutorPage() {
  const { locale } = useParams<{ locale: string }>();
  const t = useTranslations('tutor');
  const tCommon = useTranslations('common');

  const [conversations, setConversations] = useState<TutorConv[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [persona, setPersona] = useState<TutorPersona>('auto');
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    apiFetch<{ user: { role: string } }>('/auth/me')
      .then(({ user }) => setIsAdmin(user.role === 'ADMIN'))
      .catch(() => undefined);
  }, []);
  const heroQuirk = useFaceQuirks(true, undefined, { firstMs: [4000, 7000] });
  const { limits, refresh: refreshLimits } = useTutorLimits();
  const voiceLeft = limits && !limits.unlimited ? limits.voice.remaining : null;
  const messagesLeft =
    limits && !limits.unlimited && limits.messages.limit >= 0 ? limits.messages.remaining : null;
  const personaOptions = isAdmin ? [...PERSONAS, ...ADMIN_PERSONAS] : PERSONAS;
  const [messages, setMessages] = useState<TutorMsg[]>([]);
  const [input, setInput] = useState('');
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});
  const [ttsLoading, setTtsLoading] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const primedRef = useRef<PrimedVoiceAudio | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const voiceRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    // The room opens where the hero was; scroll only if its top is out of view.
    const top = voiceOpen ? voiceRef.current?.getBoundingClientRect().top : undefined;
    if (top !== undefined && (top < 0 || top > window.innerHeight * 0.4)) {
      window.scrollBy({ top: top - 16, behavior: 'smooth' });
    }
  }, [voiceOpen]);

  const selectConversation = useCallback((conv: TutorConv) => {
    setActiveId(conv.id);
    setMessages(conv.messages);
    if ((TUTOR_PERSONAS as readonly string[]).includes(conv.persona)) {
      setPersona(conv.persona as TutorPersona);
    }
  }, []);

  const loadConversations = useCallback(
    async (selectId?: string) => {
      try {
        const res = await apiFetch<{ conversations: TutorConv[] }>('/tutor/conversations');
        setConversations(res.conversations);
        const target =
          res.conversations.find((c) => c.id === selectId) ?? res.conversations[0] ?? null;
        if (target) selectConversation(target);
      } catch (err) {
        setError(err instanceof Error ? err.message : tCommon('signInRequired'));
      }
    },
    [selectConversation, tCommon],
  );

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  /** Must run synchronously in the tap: iOS only allows audio and the mic to start there. */
  function openVoiceRoom() {
    primedRef.current?.dispose();
    try {
      primedRef.current = isVoiceSupported() ? primeVoiceAudio() : null;
    } catch {
      primedRef.current = null;
    }
    setVoiceOpen(true);
  }

  function closeVoiceRoom() {
    primedRef.current?.dispose();
    primedRef.current = null;
    setVoiceOpen(false);
  }

  async function createConversation(): Promise<string> {
    const created = await apiFetch<{ conversation: TutorConv }>('/tutor/conversations', {
      method: 'POST',
      body: JSON.stringify({ persona, title: t('newChatTitle') }),
    });
    const conv = { ...created.conversation, messages: [] };
    setConversations((prev) => [conv, ...prev]);
    setActiveId(conv.id);
    setMessages([]);
    return conv.id;
  }

  async function deleteConversation(id: string) {
    if (confirmDelete !== id) {
      setConfirmDelete(id);
      return;
    }
    setConfirmDelete(null);
    await apiFetch(`/tutor/conversations/${id}`, { method: 'DELETE' });
    const remaining = conversations.filter((c) => c.id !== id);
    setConversations(remaining);
    if (activeId === id) {
      if (remaining[0]) selectConversation(remaining[0]);
      else {
        setActiveId(null);
        setMessages([]);
      }
    }
  }

  async function send(text: string) {
    const message = text.trim();
    if (!message || loading) return;
    setInput('');
    setError(null);
    setLoading(true);
    setMessages((prev) => [...prev, { id: `local_${Date.now()}`, role: 'user', content: message }]);
    try {
      const conversationId = activeId ?? (await createConversation());
      const res = await apiFetch<{ message: TutorMsg }>(
        `/tutor/conversations/${conversationId}/messages`,
        { method: 'POST', body: JSON.stringify({ message, locale, persona }) },
      );
      setMessages((prev) => [...prev, res.message]);
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                messages: [
                  ...c.messages,
                  { id: `u_${res.message.id}`, role: 'user', content: message },
                  res.message,
                ],
              }
            : c,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t('sendFailed'));
    } finally {
      setLoading(false);
      refreshLimits();
    }
  }

  async function listen(messageId: string) {
    setTtsLoading(messageId);
    try {
      const res = await apiFetch<{ audioUrl: string }>(`/tutor/messages/${messageId}/tts`, {
        method: 'POST',
      });
      setAudioUrls((prev) => ({ ...prev, [messageId]: res.audioUrl }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('sendFailed'));
    } finally {
      setTtsLoading(null);
    }
  }

  function conversationLabel(conv: TutorConv): string {
    if (!DEFAULT_TITLES.has(conv.title) && conv.title !== t('newChatTitle')) return conv.title;
    const firstUser = conv.messages.find((m) => m.role === 'user')?.content;
    return firstUser ? firstUser.slice(0, 48) : t('newChatTitle');
  }

  const isVoiceConversation = (conv: TutorConv) => conv.title === t('voice.conversationTitle');
  const activePersona = personaOptions.find((p) => p.id === persona) ?? PERSONAS[0]!;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{t('title')}</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('subtitle')}</p>
      </header>

      {/* Voice room: opens in place of the hero, inside the page */}
      {voiceOpen ? (
        <div ref={voiceRef} className="scroll-mt-6">
          <VoiceRoom
            persona={persona}
            locale={locale}
            primed={primedRef.current}
            onClose={() => {
              closeVoiceRoom();
              refreshLimits();
              void loadConversations(activeId ?? undefined);
            }}
            onOpenTranscript={(conversationId) => {
              closeVoiceRoom();
              refreshLimits();
              void loadConversations(conversationId);
            }}
          />
        </div>
      ) : (
        <section className="relative overflow-hidden rounded-4xl bg-gradient-to-br from-brand-600 via-brand-700 to-ink-900 p-6 text-white shadow-xl shadow-brand-900/20 sm:p-8">
          <div aria-hidden className="bg-girih pointer-events-none absolute inset-0 opacity-10" />
          <div className="relative grid grid-cols-1 items-center gap-8 lg:grid-cols-[15rem_1fr]">
            <div className="flex flex-col items-center">
              <div className="relative">
                <div aria-hidden className="absolute inset-6 rounded-full bg-white/20 blur-3xl" />
                <UstozFace
                  mood={activePersona.mood}
                  quirk={heroQuirk}
                  size={200}
                  className="animate-float relative h-40 w-40 sm:h-48 sm:w-48"
                />
              </div>
              <p className="mt-3 text-sm font-bold">{t(activePersona.label)}</p>
              <p className="mt-0.5 max-w-[15rem] text-center text-xs text-brand-100">
                {t(activePersona.desc)}
              </p>
            </div>

            <div className="min-w-0">
              <Badge tone="accent" className="mb-3">
                <AudioLines className="mr-1 h-3.5 w-3.5" />
                {t('voiceBadge')}
              </Badge>
              <h2 className="font-display text-2xl font-extrabold leading-tight sm:text-3xl">
                {t('voiceHeroTitle')}
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-brand-100 sm:text-base">
                {t('voiceHeroDesc')}
              </p>

              <p className="mt-6 text-xs font-bold uppercase tracking-wider text-brand-200">
                {t('personaLabel')}
              </p>
              <div
                role="radiogroup"
                aria-label={t('personaLabel')}
                className="mt-2 flex flex-wrap gap-2"
              >
                {personaOptions.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={persona === p.id}
                    title={t(p.desc)}
                    onClick={() => setPersona(p.id)}
                    className={cn(
                      'flex cursor-pointer items-center gap-2 rounded-full py-1 pl-1 pr-3.5 text-sm font-bold ring-1 transition-colors',
                      persona === p.id
                        ? 'bg-white text-ink-900 ring-white'
                        : 'bg-white/10 ring-white/15 hover:bg-white/20',
                    )}
                  >
                    <UstozFace mood={p.mood} size={30} className="h-[30px] w-[30px] shrink-0" />
                    {t(p.label)}
                  </button>
                ))}
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={openVoiceRoom}
                  disabled={voiceLeft === 0}
                  className={buttonClass(
                    'accent',
                    'lg',
                    'disabled:cursor-not-allowed disabled:opacity-60',
                  )}
                >
                  <Mic className="h-5 w-5" />
                  {t('voiceStart')}
                </button>
                <span className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-brand-50 ring-1 ring-white/15">
                  {limits?.unlimited
                    ? t('limits.todayUnlimited')
                    : voiceLeft === null
                      ? t('voiceNote')
                      : voiceLeft === 0
                        ? t('limits.todayNone')
                        : t('limits.todayLeft', {
                            count: voiceLeft,
                            minutes: limits?.voice.sessionMinutes ?? 5,
                          })}
                </span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* quick tips */}
      <ul className="grid gap-3 sm:grid-cols-3">
        {(
          [
            { icon: Headphones, key: 'tip1' },
            { icon: Hand, key: 'tip2' },
            { icon: NotebookPen, key: 'tip3' },
          ] as const
        ).map(({ icon: Icon, key }) => (
          <li
            key={key}
            className="flex items-start gap-3 rounded-3xl bg-white p-4 ring-1 ring-slate-200/70 dark:bg-ink-800 dark:ring-white/[0.07]"
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <span>
              <span className="block text-sm font-bold">{t(`tips.${key}Title`)}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {t(`tips.${key}`)}
              </span>
            </span>
          </li>
        ))}
      </ul>

      <TutorLimitsCard limits={limits} />

      {/* Text chat */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-[17rem_1fr]">
        <aside className="rounded-3xl bg-white p-3 ring-1 ring-slate-200/70 dark:bg-ink-800 dark:ring-white/[0.07]">
          <div className="mb-2 flex items-center justify-between px-2 pt-1">
            <h2 className="text-sm font-bold">{t('conversations')}</h2>
            <button
              type="button"
              onClick={() => void createConversation()}
              aria-label={t('newChat')}
              className="grid h-8 w-8 cursor-pointer place-items-center rounded-xl text-brand-600 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-white/10"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <ul className="flex gap-2 overflow-x-auto pb-1 lg:max-h-[60vh] lg:flex-col lg:gap-1 lg:overflow-y-auto lg:overflow-x-visible">
            {conversations.length === 0 ? (
              <li className="px-2 py-3 text-xs text-slate-500">{t('noConversations')}</li>
            ) : null}
            {conversations.map((conv) => (
              <li key={conv.id} className="shrink-0 lg:shrink">
                <div
                  className={cn(
                    'group flex items-center gap-2 rounded-2xl px-3 py-2.5 transition-colors',
                    conv.id === activeId
                      ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200'
                      : 'hover:bg-slate-50 dark:hover:bg-white/5',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => selectConversation(conv)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                  >
                    {isVoiceConversation(conv) ? (
                      <AudioLines className="h-4 w-4 shrink-0 text-accent-500" />
                    ) : null}
                    <span className="max-w-[11rem] truncate text-sm font-semibold lg:max-w-none">
                      {conversationLabel(conv)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteConversation(conv.id)}
                    aria-label={confirmDelete === conv.id ? t('deleteConfirm') : tCommon('delete')}
                    title={confirmDelete === conv.id ? t('deleteConfirm') : tCommon('delete')}
                    className={cn(
                      'grid h-7 shrink-0 cursor-pointer place-items-center rounded-lg px-1.5 text-xs font-bold transition-colors',
                      confirmDelete === conv.id
                        ? 'bg-rose-500 text-white'
                        : 'text-slate-400 opacity-100 hover:text-rose-500 lg:opacity-0 lg:group-hover:opacity-100',
                    )}
                  >
                    {confirmDelete === conv.id ? (
                      t('deleteConfirm')
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </aside>

        <div className="flex min-h-[28rem] flex-col overflow-hidden rounded-3xl bg-white ring-1 ring-slate-200/70 dark:bg-ink-800 dark:ring-white/[0.07]">
          <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3 sm:px-5 dark:border-white/[0.06]">
            <UstozFace
              mood={loading ? 'thinking' : activePersona.mood}
              size={36}
              className="h-9 w-9 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{t(activePersona.label)}</p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {loading ? t('thinking') : t('chatSubtitle')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void createConversation()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold text-brand-600 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-white/10"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">{t('newChat')}</span>
            </button>
          </div>
          <div ref={scrollRef} className="max-h-[60vh] flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
            {messages.length === 0 ? (
              <div className="flex flex-col items-center py-8 text-center">
                <UstozFace mood="happy" size={96} className="h-24 w-24" />
                <p className="mt-3 max-w-md text-sm text-slate-500 dark:text-slate-400">
                  {t('emptyHint')}
                </p>
                <div className="mt-5 grid w-full max-w-xl gap-2 sm:grid-cols-2">
                  {(['s1', 's2', 's3', 's4'] as const).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => void send(t(`suggestions.${key}`))}
                      className="cursor-pointer rounded-2xl bg-slate-50 px-4 py-3 text-left text-sm font-semibold text-slate-700 ring-1 ring-slate-200/70 transition-colors hover:bg-brand-50 hover:text-brand-700 hover:ring-brand-200 dark:bg-white/[0.04] dark:text-slate-200 dark:ring-white/10 dark:hover:bg-brand-500/15"
                    >
                      {t(`suggestions.${key}`)}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {messages.map((m) =>
              m.role === 'user' ? (
                <div key={m.id} className="flex justify-end">
                  <p className="max-w-[85%] whitespace-pre-wrap rounded-3xl rounded-br-lg bg-brand-600 px-4 py-2.5 text-sm text-white">
                    {m.content}
                  </p>
                </div>
              ) : (
                <div key={m.id} className="flex items-end gap-2.5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-2xl bg-brand-50 dark:bg-brand-500/15">
                    <UstozFace size={28} className="h-7 w-7" />
                  </span>
                  <div className="max-w-[85%] rounded-3xl rounded-bl-lg bg-slate-100 px-4 py-2.5 text-sm text-slate-900 dark:bg-white/[0.06] dark:text-slate-100">
                    <p className="whitespace-pre-wrap">{m.content}</p>
                    {!m.id.startsWith('local_') ? (
                      <div className="mt-1.5">
                        {audioUrls[m.id] ? (
                          <audio
                            controls
                            autoPlay
                            preload="none"
                            src={audioUrls[m.id]}
                            className="h-9 w-full max-w-xs"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => void listen(m.id)}
                            disabled={ttsLoading === m.id}
                            className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-brand-600 hover:underline disabled:opacity-60 dark:text-brand-300"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                            {ttsLoading === m.id ? '…' : t('listen')}
                          </button>
                        )}
                      </div>
                    ) : null}
                  </div>
                </div>
              ),
            )}

            {loading ? (
              <div className="flex items-end gap-2.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-2xl bg-brand-50 dark:bg-brand-500/15">
                  <UstozFace mood="thinking" size={28} className="h-7 w-7" />
                </span>
                <span className="rounded-3xl rounded-bl-lg bg-slate-100 px-4 py-2.5 text-sm text-slate-500 dark:bg-white/[0.06]">
                  {t('thinking')}
                </span>
              </div>
            ) : null}
          </div>

          {error ? <p className="px-6 text-xs text-rose-600">{error}</p> : null}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
            className="flex items-end gap-2 border-t border-slate-100 p-3 sm:p-4 dark:border-white/[0.06]"
          >
            <textarea
              ref={inputRef}
              rows={1}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send(input);
                  e.currentTarget.style.height = 'auto';
                }
              }}
              placeholder={t('placeholder')}
              aria-label={t('placeholder')}
              className="max-h-40 min-h-12 min-w-0 flex-1 resize-none rounded-2xl bg-slate-100 px-4 py-3 text-sm leading-6 outline-none ring-brand-500 focus:ring-2 dark:bg-white/[0.06]"
            />
            <button
              type="button"
              onClick={openVoiceRoom}
              aria-label={t('voiceStart')}
              title={t('voiceStart')}
              className="grid h-12 w-12 shrink-0 cursor-pointer place-items-center rounded-2xl bg-accent-400 text-ink-900 transition-colors hover:bg-accent-300"
            >
              <Mic className="h-5 w-5" />
            </button>
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label={t('send')}
              className={buttonClass('primary', 'md', 'h-12 w-12 shrink-0 px-0')}
            >
              <SendHorizontal className="h-5 w-5" />
            </button>
          </form>
          {messagesLeft !== null ? (
            <p
              className={cn(
                'px-4 pb-3 text-right text-[11px] font-semibold sm:px-5',
                messagesLeft <= 3 ? 'text-rose-500' : 'text-slate-400',
              )}
            >
              {t('limits.messagesLeftInline', { count: messagesLeft })}
            </p>
          ) : null}
        </div>
      </section>
    </div>
  );
}
