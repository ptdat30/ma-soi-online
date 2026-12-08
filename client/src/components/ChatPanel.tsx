import { useEffect, useRef, useState } from 'react';
import {
  Send,
  MessageSquare,
  Skull,
  Moon,
  ScrollText,
  VolumeX,
} from 'lucide-react';
import { WOLF_ROLES } from '../../../shared/src/roles';
import type { GameStateSnapshot } from '../../../shared/src/types';

interface ChatPanelProps {
  gameState: GameStateSnapshot;
  playerId: string;
  onSendChat: (
    channel: 'PUBLIC' | 'WOLF' | 'GHOST',
    content: string,
  ) => Promise<{ ok: boolean }>;
}

type TabKey = 'PUBLIC' | 'WOLF' | 'GHOST' | 'LOG';

export function ChatPanel({ gameState, playerId, onSendChat }: ChatPanelProps) {
  const me = gameState.players.find((p) => p.id === playerId);
  const priv = gameState.privateState;
  const isWolf = Boolean(priv && WOLF_ROLES.has(priv.currentRole));
  const isDead = Boolean(me && !me.isAlive);
  const isIrl = gameState.settings.playMode === 'IRL_VOICE';

  const [activeTab, setActiveTab] = useState<TabKey>(isIrl ? 'LOG' : 'PUBLIC');
  const [draft, setDraft] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  // Auto switch to Wolf chat at night for wolves in silent mode
  useEffect(() => {
    if (!isIrl && gameState.phase === 'NIGHT_WOLF' && isWolf && me?.isAlive) {
      setActiveTab('WOLF');
    } else if (!isIrl && gameState.phase === 'DAY_DISCUSSION' && me?.isAlive && activeTab === 'WOLF') {
      setActiveTab('PUBLIC');
    }
  }, [gameState.phase, isIrl, isWolf, me?.isAlive]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [
    activeTab,
    gameState.publicMessages.length,
    gameState.wolfMessages.length,
    gameState.ghostMessages.length,
    gameState.narrationLog.length,
  ]);

  const canSendPublic = (() => {
    if (gameState.phase === 'LOBBY' || gameState.phase === 'GAME_OVER') return true;
    if (!me?.isAlive) return false;
    if (me.isMutedToday) return false;
    return (
      gameState.phase === 'DAY_DISCUSSION' ||
      gameState.phase === 'DAY_VOTE' ||
      gameState.phase === 'DAY_TRIAL' ||
      gameState.phase === 'DAWN_RESULT'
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
    await onSendChat(activeTab, text);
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
    <div className="flex h-[420px] flex-col rounded-2xl border border-slate-800 bg-slate-900/80 shadow-xl backdrop-blur">
      {/* Channel Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-800 p-2 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('PUBLIC')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
            activeTab === 'PUBLIC'
              ? 'bg-amber-500/20 text-amber-200 border border-amber-500/30'
              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.5} />
          Chat Làng
        </button>

        {(isWolf || gameState.phase === 'GAME_OVER') && (
          <button
            type="button"
            onClick={() => setActiveTab('WOLF')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'WOLF'
                ? 'bg-rose-500/20 text-rose-200 border border-rose-500/30'
                : 'text-slate-400 hover:bg-slate-800 hover:text-rose-200'
            }`}
          >
            <Moon className="h-3.5 w-3.5" strokeWidth={1.5} />
            Bầy Sói
          </button>
        )}

        {(isDead || gameState.phase === 'GAME_OVER') && (
          <button
            type="button"
            onClick={() => setActiveTab('GHOST')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'GHOST'
                ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/30'
                : 'text-slate-400 hover:bg-slate-800 hover:text-indigo-200'
            }`}
          >
            <Skull className="h-3.5 w-3.5" strokeWidth={1.5} />
            Hồn Ma
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab('LOG')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
            activeTab === 'LOG'
              ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/30'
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
          Chế độ Quản Trò Thực Tế: mọi người thảo luận bằng lời nói bên ngoài (chat vẫn mở nếu cần ghi chú).
        </div>
      )}

      {/* Message Stream */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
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
          <div className="flex h-full items-center justify-center text-xs text-slate-500">
            Chưa có tin nhắn nào trong kênh này.
          </div>
        ) : (
          currentMessages.map((msg) => {
            const isMine = msg.senderId === playerId;
            const isSys = msg.channel === 'SYSTEM' || msg.senderId === null;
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
                <span className="mb-0.5 text-[10px] font-medium text-slate-400">
                  {msg.senderName}
                </span>
                <div
                  className={`max-w-[85%] rounded-xl px-3 py-1.5 text-xs leading-relaxed ${
                    isMine
                      ? 'bg-amber-500/20 text-amber-100 border border-amber-500/30'
                      : activeTab === 'WOLF'
                        ? 'bg-rose-950/60 text-rose-100 border border-rose-800/50'
                        : 'bg-slate-800/90 text-slate-100 border border-slate-700/60'
                  }`}
                >
                  {msg.content}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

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
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={400}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={
                  activeTab === 'WOLF'
                    ? 'Bàn bạc bí mật với bầy Sói...'
                    : activeTab === 'GHOST'
                      ? 'Trò chuyện cùng các hồn ma...'
                      : 'Nhập tin nhắn thảo luận...'
                }
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-400/70 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-35 transition-colors"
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
