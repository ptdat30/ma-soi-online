import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Send,
  MessageSquare,
  Skull,
  Moon,
  ScrollText,
  VolumeX,
  AtSign,
  BellRing,
} from 'lucide-react';
import { WOLF_ROLES } from '../../../shared/src/roles';
import type { ChatMessage, GameStateSnapshot, PlayerPublicView } from '../../../shared/src/types';

interface ChatPanelProps {
  gameState: GameStateSnapshot;
  playerId: string;
  onSendChat: (
    channel: 'PUBLIC' | 'WOLF' | 'GHOST',
    content: string,
  ) => Promise<{ ok: boolean }>;
}

type TabKey = 'PUBLIC' | 'WOLF' | 'GHOST' | 'LOG';

function playMentionDing(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') void ctx.resume();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(659.25, now);
    osc.frequency.setValueAtTime(880, now + 0.08);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  } catch {
    // Ignore autoplay errors
  }
}

function renderMessageWithMentions(
  content: string,
  players: PlayerPublicView[],
  myId: string,
): React.ReactNode {
  if (!content.includes('@')) return content;

  const sorted = [...players].sort((a, b) => b.name.length - a.name.length);
  const parts: React.ReactNode[] = [];
  let cursor = 0;

  while (cursor < content.length) {
    const atIndex = content.indexOf('@', cursor);
    if (atIndex === -1) {
      parts.push(content.slice(cursor));
      break;
    }

    if (atIndex > cursor) {
      parts.push(content.slice(cursor, atIndex));
    }

    const sliceAfterAt = content.slice(atIndex + 1).toLowerCase();
    const matched = sorted.find((p) => {
      const lowerName = p.name.toLowerCase();
      if (!sliceAfterAt.startsWith(lowerName)) return false;
      const nextChar = sliceAfterAt[lowerName.length];
      return !nextChar || /[\s.,!?;:)\]]/.test(nextChar);
    });

    if (matched) {
      const exactText = content.slice(atIndex, atIndex + 1 + matched.name.length);
      const isMe = matched.id === myId;
      parts.push(
        <span
          key={`${atIndex}-${matched.id}`}
          className={`inline-flex items-center rounded-md px-1.5 py-0.5 font-bold mx-0.5 ${
            isMe
              ? 'bg-amber-400 text-slate-950 shadow-sm shadow-amber-400/50 animate-pulse'
              : 'bg-sky-500/20 text-sky-200 border border-sky-400/30'
          }`}
        >
          {exactText}
        </span>,
      );
      cursor = atIndex + 1 + matched.name.length;
    } else {
      parts.push('@');
      cursor = atIndex + 1;
    }
  }

  return parts;
}

export function ChatPanel({ gameState, playerId, onSendChat }: ChatPanelProps) {
  const me = gameState.players.find((p) => p.id === playerId);
  const priv = gameState.privateState;
  const isWolf = Boolean(priv && WOLF_ROLES.has(priv.currentRole));
  const isDead = Boolean(me && !me.isAlive);
  const isIrl = gameState.settings.playMode === 'IRL_VOICE';

  const [activeTab, setActiveTab] = useState<TabKey>(isIrl ? 'LOG' : 'PUBLIC');
  const [draft, setDraft] = useState('');
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionStartIdx, setMentionStartIdx] = useState<number>(-1);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [unreadMentions, setUnreadMentions] = useState<Record<'PUBLIC' | 'WOLF' | 'GHOST', number>>({
    PUBLIC: 0,
    WOLF: 0,
    GHOST: 0,
  });

  const inputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const seenMentionMsgIdsRef = useRef<Set<string>>(new Set());

  // Auto switch to Wolf chat at night for wolves in silent mode
  useEffect(() => {
    if (!isIrl && gameState.phase === 'NIGHT_WOLF' && isWolf && me?.isAlive) {
      setActiveTab('WOLF');
    } else if (!isIrl && gameState.phase === 'DAY_DISCUSSION' && me?.isAlive && activeTab === 'WOLF') {
      setActiveTab('PUBLIC');
    }
  }, [gameState.phase, isIrl, isWolf, me?.isAlive]);

  // Clear unread badge when viewing a tab
  useEffect(() => {
    if (activeTab !== 'LOG') {
      setUnreadMentions((prev) =>
        prev[activeTab] > 0 ? { ...prev, [activeTab]: 0 } : prev,
      );
    }
  }, [activeTab]);

  // Detect incoming @mentions targeting current player
  useEffect(() => {
    const checkChannel = (ch: 'PUBLIC' | 'WOLF' | 'GHOST', list: ChatMessage[]) => {
      let added = 0;
      for (const msg of list) {
        if (seenMentionMsgIdsRef.current.has(msg.id)) continue;
        seenMentionMsgIdsRef.current.add(msg.id);
        if (
          msg.senderId !== playerId &&
          msg.mentionedPlayerIds?.includes(playerId)
        ) {
          playMentionDing();
          if (activeTab !== ch) {
            added += 1;
          }
        }
      }
      if (added > 0) {
        setUnreadMentions((prev) => ({ ...prev, [ch]: prev[ch] + added }));
      }
    };

    checkChannel('PUBLIC', gameState.publicMessages);
    checkChannel('WOLF', gameState.wolfMessages);
    checkChannel('GHOST', gameState.ghostMessages);
  }, [
    gameState.publicMessages,
    gameState.wolfMessages,
    gameState.ghostMessages,
    playerId,
    activeTab,
  ]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [
    activeTab,
    gameState.publicMessages.length,
    gameState.wolfMessages.length,
    gameState.ghostMessages.length,
    gameState.narrationLog.length,
  ]);

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return gameState.players.filter(
      (p) => p.id !== playerId && p.name.toLowerCase().includes(q),
    );
  }, [mentionQuery, gameState.players, playerId]);

  const handleDraftChange = (value: string) => {
    setDraft(value);
    const cursorPos = inputRef.current?.selectionStart ?? value.length;
    const beforeCursor = value.slice(0, cursorPos);
    const lastAt = beforeCursor.lastIndexOf('@');

    if (lastAt !== -1 && (lastAt === 0 || /\s/.test(beforeCursor[lastAt - 1]))) {
      const query = beforeCursor.slice(lastAt + 1);
      if (!query.includes('\n') && query.length <= 24) {
        setMentionQuery(query);
        setMentionStartIdx(lastAt);
        setHighlightIndex(0);
        return;
      }
    }
    setMentionQuery(null);
    setMentionStartIdx(-1);
  };

  const insertMention = (playerName: string) => {
    if (mentionStartIdx >= 0) {
      const cursorPos = inputRef.current?.selectionStart ?? draft.length;
      const before = draft.slice(0, mentionStartIdx);
      const after = draft.slice(cursorPos);
      const next = `${before}@${playerName} ${after.trimStart()}`;
      setDraft(next);
    } else {
      const prefix = draft.length > 0 && !draft.endsWith(' ') ? `${draft} ` : draft;
      setDraft(`${prefix}@${playerName} `);
    }
    setMentionQuery(null);
    setMentionStartIdx(-1);
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const toggleQuickMentionMenu = () => {
    if (mentionQuery !== null) {
      setMentionQuery(null);
      setMentionStartIdx(-1);
      return;
    }
    const prefix = draft.length > 0 && !draft.endsWith(' ') ? `${draft} @` : `${draft}@`;
    const newIdx = prefix.length - 1;
    setDraft(prefix);
    setMentionQuery('');
    setMentionStartIdx(newIdx);
    setHighlightIndex(0);
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const canSendPublic = (() => {
    if (gameState.phase === 'LOBBY' || gameState.phase === 'GAME_OVER') return true;
    if (!me?.isAlive) return false;
    if (me.isMutedToday) return false;
    return (
      gameState.phase === 'DAY_DISCUSSION' ||
      gameState.phase === 'DAY_VOTE' ||
      gameState.phase === 'ONE_NIGHT_VOTE' ||
      gameState.phase === 'DAY_TRIAL' ||
      gameState.phase === 'DAWN_RESULT' ||
      gameState.phase === 'WEREWORDS_PLAY' ||
      gameState.phase === 'WEREWORDS_VOTE'
    );
  })();

  const canSendWolf =
    Boolean(me?.isAlive) && isWolf && gameState.phase === 'NIGHT_WOLF';
  const canSendGhost = Boolean(me && !me.isAlive);

  const publicDisabledReason = !me?.isAlive
    ? 'Bạn đã chết — hãy chuyển qua kênh Hồn Ma.'
    : me.isMutedToday
      ? 'Bạn đã bị Người Phù Phép làm câm lặng hôm nay!'
      : 'Ban đêm cả làng phải giữ im lặng.';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || activeTab === 'LOG') return;
    const text = draft.trim();
    setDraft('');
    setMentionQuery(null);
    setMentionStartIdx(-1);
    await onSendChat(activeTab, text);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (mentionQuery !== null && mentionCandidates.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightIndex((i) => (i + 1) % mentionCandidates.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightIndex(
          (i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length,
        );
      } else if (e.key === 'Tab' || e.key === 'Enter') {
        e.preventDefault();
        const chosen = mentionCandidates[highlightIndex] ?? mentionCandidates[0];
        if (chosen) insertMention(chosen.name);
      } else if (e.key === 'Escape') {
        setMentionQuery(null);
        setMentionStartIdx(-1);
      }
    }
  };

  const currentMessages =
    activeTab === 'PUBLIC'
      ? gameState.publicMessages
      : activeTab === 'WOLF'
        ? gameState.wolfMessages
        : activeTab === 'GHOST'
          ? gameState.ghostMessages
          : [];

  return (
    <div className="relative flex h-[430px] flex-col rounded-2xl border border-slate-800/90 bg-slate-900/80 shadow-2xl backdrop-blur-md">
      {/* Channel Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-800 p-2 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('PUBLIC')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
            activeTab === 'PUBLIC'
              ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.5} />
          Chat Làng
          {unreadMentions.PUBLIC > 0 && (
            <span className="rounded-full bg-rose-500 px-1.5 py-0.2 text-[10px] font-bold text-white animate-pulse">
              @{unreadMentions.PUBLIC}
            </span>
          )}
        </button>

        {(isWolf || gameState.phase === 'GAME_OVER') && (
          <button
            type="button"
            onClick={() => setActiveTab('WOLF')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'WOLF'
                ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
                : 'text-slate-400 hover:bg-slate-800 hover:text-rose-200'
            }`}
          >
            <Moon className="h-3.5 w-3.5" strokeWidth={1.5} />
            Bầy Sói
            {unreadMentions.WOLF > 0 && (
              <span className="rounded-full bg-rose-500 px-1.5 py-0.2 text-[10px] font-bold text-white animate-pulse">
                @{unreadMentions.WOLF}
              </span>
            )}
          </button>
        )}

        {(isDead || gameState.phase === 'GAME_OVER') && (
          <button
            type="button"
            onClick={() => setActiveTab('GHOST')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'GHOST'
                ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/40'
                : 'text-slate-400 hover:bg-slate-800 hover:text-indigo-200'
            }`}
          >
            <Skull className="h-3.5 w-3.5" strokeWidth={1.5} />
            Hồn Ma
            {unreadMentions.GHOST > 0 && (
              <span className="rounded-full bg-rose-500 px-1.5 py-0.2 text-[10px] font-bold text-white animate-pulse">
                @{unreadMentions.GHOST}
              </span>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab('LOG')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
            activeTab === 'LOG'
              ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40'
              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
          }`}
        >
          <ScrollText className="h-3.5 w-3.5" strokeWidth={1.5} />
          Nhật Ký Quản Trò
        </button>
      </div>

      {/* IRL Mode hint banner */}
      {isIrl && activeTab === 'PUBLIC' && (
        <div className="border-b border-emerald-500/20 bg-emerald-950/30 px-3 py-1.5 text-[11px] text-emerald-300">
          Chế độ Quản Trò Thực Tế: mọi người thảo luận bằng lời nói bên ngoài (gõ @tên để nhắc ai đó nếu cần).
        </div>
      )}

      {/* Message Stream */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {activeTab === 'LOG' ? (
          gameState.narrationLog.map((entry) => (
            <div
              key={entry.id}
              className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${
                entry.mood === 'NIGHT'
                  ? 'border-indigo-800/60 bg-indigo-950/30 text-indigo-200'
                  : entry.mood === 'DAWN'
                    ? 'border-amber-700/50 bg-amber-950/25 text-amber-100'
                    : entry.mood === 'ALERT'
                      ? 'border-rose-700/60 bg-rose-950/35 text-rose-200'
                      : entry.mood === 'VICTORY'
                        ? 'border-emerald-600/60 bg-emerald-950/40 text-emerald-200 font-semibold'
                        : 'border-slate-800 bg-slate-950/50 text-slate-300'
              }`}
            >
              {entry.text}
            </div>
          ))
        ) : currentMessages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-xs text-slate-500 gap-1">
            <span>Chưa có tin nhắn nào trong kênh này.</span>
            <span className="text-[11px] text-slate-600">
              Mẹo: gõ <code className="text-amber-400">@tên</code> để gọi tên và làm nổi bật tin nhắn với người đó!
            </span>
          </div>
        ) : (
          currentMessages.map((msg) => {
            const isMine = msg.senderId === playerId;
            const isSys = msg.channel === 'SYSTEM' || msg.senderId === null;
            const mentionsMe = Boolean(
              !isMine && msg.mentionedPlayerIds?.includes(playerId),
            );

            if (isSys) {
              return (
                <div
                  key={msg.id}
                  className="rounded-lg bg-rose-950/40 border border-rose-500/30 px-3 py-1.5 text-xs text-rose-200"
                >
                  {msg.content}
                </div>
              );
            }

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div className="mb-0.5 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => !isMine && insertMention(msg.senderName)}
                    className="text-[10px] font-semibold text-slate-400 hover:text-amber-300 transition-colors"
                    title={isMine ? undefined : `Bấm để @${msg.senderName}`}
                  >
                    {msg.senderName}
                  </button>
                  {mentionsMe && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/20 border border-amber-400/50 px-1.5 py-0.2 text-[9px] font-bold text-amber-300">
                      <BellRing className="h-2.5 w-2.5" strokeWidth={1.75} />
                      Nhắc đến bạn
                    </span>
                  )}
                </div>

                <div
                  className={`max-w-[88%] rounded-xl px-3 py-2 text-xs leading-relaxed transition-all ${
                    mentionsMe
                      ? 'border-2 border-amber-400 bg-gradient-to-r from-amber-500/25 via-rose-500/15 to-amber-950/60 text-amber-50 shadow-lg shadow-amber-500/20'
                      : isMine
                        ? 'bg-amber-500/20 text-amber-100 border border-amber-500/30'
                        : activeTab === 'WOLF'
                          ? 'bg-rose-950/60 text-rose-100 border border-rose-800/50'
                          : 'bg-slate-800/90 text-slate-100 border border-slate-700/60'
                  }`}
                >
                  {renderMessageWithMentions(msg.content, gameState.players, playerId)}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* @Mention Autocomplete Popover */}
      {activeTab !== 'LOG' && mentionQuery !== null && mentionCandidates.length > 0 && (
        <div className="mx-2.5 mb-1 max-h-40 overflow-y-auto rounded-xl border border-amber-500/40 bg-slate-950/95 p-1 shadow-2xl backdrop-blur">
          <div className="px-2 py-1 text-[10px] uppercase tracking-wider text-slate-500">
            Chọn người chơi để @nhắc tên
          </div>
          {mentionCandidates.map((candidate, idx) => (
            <button
              key={candidate.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                insertMention(candidate.name);
              }}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                idx === highlightIndex
                  ? 'bg-amber-500/25 text-amber-100 font-semibold'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <span>
                <span className="text-amber-400">@</span>
                {candidate.name}
              </span>
              <span className="text-[10px] text-slate-500">
                {candidate.isAlive ? `Ghế #${candidate.seatIndex + 1}` : '💀 Đã chết'}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Input Footer */}
      {activeTab !== 'LOG' && (
        <form onSubmit={handleSubmit} className="border-t border-slate-800 p-2.5">
          {((activeTab === 'PUBLIC' && !canSendPublic) ||
            (activeTab === 'WOLF' && !canSendWolf) ||
            (activeTab === 'GHOST' && !canSendGhost)) ? (
            <div className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-950/70 px-3 py-2 text-xs text-slate-400">
              <VolumeX className="h-3.5 w-3.5 text-rose-400" strokeWidth={1.5} />
              <span>
                {activeTab === 'PUBLIC'
                  ? publicDisabledReason
                  : activeTab === 'WOLF'
                    ? 'Chỉ chat được khi Bầy Sói đang thức dậy ban đêm.'
                    : 'Chỉ hồn ma mới nhắn được ở đây.'}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleQuickMentionMenu}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-950 text-amber-300 hover:border-amber-400/60 hover:bg-slate-800 transition-colors"
                title="Nhắc tên người chơi (@)"
              >
                <AtSign className="h-4 w-4" strokeWidth={1.5} />
              </button>
              <input
                ref={inputRef}
                type="text"
                maxLength={400}
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                onKeyDown={handleInputKeyDown}
                placeholder={
                  activeTab === 'WOLF'
                    ? 'Bàn bạc với bầy Sói (gõ @tên)...'
                    : activeTab === 'GHOST'
                      ? 'Hồn ma thì thầm (gõ @tên)...'
                      : 'Nhập tin nhắn (gõ @ để nhắc tên)...'
                }
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-400/70 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-35 transition-colors"
              >
                <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
