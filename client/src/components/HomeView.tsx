import { useState, useEffect, useRef } from 'react';
import {
  Moon,
  Users,
  Plus,
  LogIn,
  BookOpen,
  MessageSquareOff,
  Mic,
  Sparkles,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { AtmosphereBackground } from './AtmosphereEffects';

interface HomeViewProps {
  connected: boolean;
  lastError: string | null;
  onCreateRoom: (playerName: string) => Promise<{ ok: boolean }>;
  onJoinRoom: (roomCode: string, playerName: string) => Promise<{ ok: boolean }>;
  onOpenGuide: () => void;
}

const SHOWCASE_CARDS = [
  { file: 'BigBagWoft.png', label: 'Sói Đầu Đàn', rotate: -10, offset: 'translate-y-2' },
  { file: 'Seer.png', label: 'Tiên Tri', rotate: -3, offset: '-translate-y-1' },
  { file: 'Witch.png', label: 'Phù Thuỷ', rotate: 4, offset: '-translate-y-1' },
  { file: 'WereWoft.png', label: 'Ma Sói', rotate: 11, offset: 'translate-y-2' },
];

export function HomeView({
  connected,
  lastError,
  onCreateRoom,
  onJoinRoom,
  onOpenGuide,
}: HomeViewProps) {
  const [playerName, setPlayerName] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (code) {
      setRoomCode(code.toUpperCase());
    }
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!playerName.trim()) {
      setLocalError('Vui lòng nhập tên hiển thị của bạn trước khi tạo phòng!');
      nameInputRef.current?.focus();
      return;
    }
    setLocalError(null);
    setBusy(true);
    try {
      await onCreateRoom(playerName.trim());
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!playerName.trim()) {
      setLocalError('Vui lòng nhập tên hiển thị của bạn trước khi vào phòng!');
      nameInputRef.current?.focus();
      return;
    }
    if (!roomCode.trim()) {
      setLocalError('Vui lòng nhập mã phòng!');
      return;
    }
    setLocalError(null);
    setBusy(true);
    try {
      await onJoinRoom(roomCode.trim().toUpperCase(), playerName.trim());
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-rose-950/40 via-slate-950 to-black px-4 py-8 sm:py-10">
      <AtmosphereBackground mode="BLOOD" />

      <div className="relative z-10 mx-auto max-w-4xl">
        {/* Hero Header */}
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center"
        >
          <div className="mx-auto mb-3 inline-flex items-center gap-2 rounded-full border border-rose-500/35 bg-rose-950/50 px-3.5 py-1 text-xs font-medium text-rose-200 shadow-lg shadow-rose-950/40">
            <Moon className="h-3.5 w-3.5 text-rose-400" strokeWidth={1.5} />
            <span>Quản Trò Tự Động • Bộ Bài 17 Nhân Vật THEKAS</span>
          </div>

          <h1 className="font-display text-4xl font-extrabold tracking-wider text-transparent bg-clip-text bg-gradient-to-b from-amber-100 via-rose-200 to-rose-500 drop-shadow sm:text-6xl">
            MA SÓI ĐÊM TRĂNG
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm text-slate-300 sm:text-base">
            Khi màn đêm buông xuống, không ai biết kẻ ngồi cạnh mình là Dân hay Sói. Kết nối điện thoại & máy tính để bắt đầu cuộc săn!
          </p>

          {/* Fanned Eerie Card Spread */}
          <div className="mt-6 flex items-center justify-center gap-1 sm:gap-2">
            {SHOWCASE_CARDS.map((card, i) => (
              <motion.div
                key={card.file}
                initial={{ opacity: 0, y: 20, rotate: 0 }}
                animate={{ opacity: 1, y: 0, rotate: card.rotate }}
                transition={{ delay: 0.08 * i, type: 'spring', stiffness: 180 }}
                whileHover={{ y: -12, scale: 1.08, rotate: 0, zIndex: 20 }}
                onClick={onOpenGuide}
                className={`cursor-pointer overflow-hidden rounded-xl border border-rose-500/40 shadow-2xl shadow-black/80 transition-shadow hover:border-amber-400/80 hover:shadow-rose-900/50 ${card.offset}`}
              >
                <img
                  src={`/cards/${card.file}`}
                  alt={card.label}
                  className="h-24 w-16 sm:h-32 sm:w-22 object-cover"
                />
              </motion.div>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 ${
                connected
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  connected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
                }`}
              />
              {connected ? 'Đã kết nối máy chủ' : 'Đang kết nối...'}
            </span>
            <button
              type="button"
              onClick={onOpenGuide}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900/85 px-3.5 py-1 text-slate-200 hover:border-amber-400/60 hover:text-amber-200 transition-colors"
            >
              <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
              Xem Kho 17 Lá Bài Nhân Vật
            </button>
          </div>
        </motion.div>

        {/* Main Form Card */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12 }}
          className="mx-auto mt-6 max-w-2xl rounded-2xl border border-rose-900/50 bg-slate-900/80 p-5 shadow-2xl shadow-black/70 backdrop-blur-xl sm:p-7"
        >
          <div className="mb-5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Tên hiển thị của bạn
            </label>
            <input
              ref={nameInputRef}
              type="text"
              maxLength={24}
              value={playerName}
              onChange={(e) => {
                setPlayerName(e.target.value);
                if (localError) setLocalError(null);
              }}
              placeholder="Ví dụ: Minh, Lan, Sói Già..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950/85 px-4 py-3 text-base text-white placeholder-slate-500 focus:border-rose-400/70 focus:outline-none focus:ring-2 focus:ring-rose-400/20"
            />
          </div>

          {(localError || lastError) && (
            <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-950/50 px-4 py-2.5 text-sm text-rose-200">
              {localError ?? lastError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Create Room */}
            <form
              onSubmit={handleCreate}
              className="flex flex-col justify-between rounded-xl border border-amber-500/30 bg-gradient-to-b from-amber-500/10 to-slate-950/75 p-4"
            >
              <div>
                <div className="flex items-center gap-2 text-amber-200 font-semibold">
                  <Sparkles className="h-4 w-4" strokeWidth={1.5} />
                  <span>Tạo Phòng Mới</span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  Làm chủ phòng để chọn chế độ chơi, 6 bộ bài đề xuất hoặc tự phối nhân vật.
                </p>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-950/40 hover:from-amber-400 hover:to-orange-400 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                <Plus className="h-4 w-4" strokeWidth={2} />
                {busy ? 'Đang tạo phòng...' : 'Tạo Phòng Ngay'}
              </button>
            </form>

            {/* Join Room */}
            <form
              onSubmit={handleJoin}
              className="flex flex-col justify-between rounded-xl border border-indigo-500/30 bg-gradient-to-b from-indigo-500/10 to-slate-950/75 p-4"
            >
              <div>
                <div className="flex items-center gap-2 text-indigo-200 font-semibold">
                  <Users className="h-4 w-4" strokeWidth={1.5} />
                  <span>Vào Phòng Có Sẵn</span>
                </div>
                <input
                  type="text"
                  maxLength={6}
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                  placeholder="Nhập mã phòng (VD: A7K9)"
                  className="mt-3 w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-2 text-center font-mono text-base font-bold tracking-widest uppercase text-white placeholder-slate-500 focus:border-indigo-400 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-indigo-950/40 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                <LogIn className="h-4 w-4" strokeWidth={1.5} />
                {busy ? 'Đang vào phòng...' : 'Tham Gia Phòng'}
              </button>
            </form>
          </div>
        </motion.div>

        {/* 2 Modes Showcase */}
        <div className="mx-auto mt-6 grid max-w-2xl grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-4 backdrop-blur">
            <div className="flex items-center gap-2 text-sky-300 font-semibold text-sm">
              <MessageSquareOff className="h-4 w-4" strokeWidth={1.5} />
              <span>Chế độ 1: Im Lặng Chơi Online</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              Chat theo phe (Làng, Bầy Sói, Hồn Ma) với tính năng <span className="text-amber-300 font-medium">@tên</span> nhắc nổi bật. Bị Phù Phép sẽ khóa chat cả ngày!
            </p>
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-4 backdrop-blur">
            <div className="flex items-center gap-2 text-emerald-300 font-semibold text-sm">
              <Mic className="h-4 w-4" strokeWidth={1.5} />
              <span>Chế độ 2: Quản Trò Thực Tế</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              Ngồi chơi trực tiếp hoặc qua Discord/Voice. Máy tự đọc lời Quản Trò tiếng Việt và chỉ bật màn hình cho đúng vai đang thức!
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
