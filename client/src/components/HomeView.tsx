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

interface HomeViewProps {
  connected: boolean;
  lastError: string | null;
  onCreateRoom: (playerName: string) => Promise<{ ok: boolean }>;
  onJoinRoom: (roomCode: string, playerName: string) => Promise<{ ok: boolean }>;
  onOpenGuide: () => void;
}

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
    <div className="relative min-h-screen overflow-hidden bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-950/60 via-slate-950 to-black px-4 py-10">
      <div className="mx-auto max-w-4xl">
        {/* Hero Header */}
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center"
        >
          <div className="mx-auto mb-4 inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-950/50 px-3.5 py-1 text-xs font-medium text-indigo-200">
            <Moon className="h-3.5 w-3.5 text-amber-300" strokeWidth={1.5} />
            <span>Quản Trò Tự Động • Bộ Bài 17 Nhân Vật</span>
          </div>

          <h1 className="font-display text-4xl font-extrabold tracking-wide text-transparent bg-clip-text bg-gradient-to-b from-amber-100 via-amber-200 to-rose-300 sm:text-6xl">
            MA SÓI ĐÊM TRĂNG
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm text-slate-300 sm:text-base">
            Kết nối bạn bè qua điện thoại hoặc máy tính. Quản Trò AI tự động điều phối từ đêm tới ngày, hỗ trợ cả chơi Im Lặng Chat Online lẫn Trò Chuyện Trực Tiếp.
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs">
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
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900/80 px-3.5 py-1 text-slate-200 hover:border-amber-400/50 hover:text-amber-200 transition-colors"
            >
              <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
              Xem 17 Lá Bài Nhân Vật
            </button>
          </div>
        </motion.div>

        {/* Main Form Card */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
          className="mx-auto mt-8 max-w-2xl rounded-2xl border border-slate-800/90 bg-slate-900/75 p-5 shadow-2xl backdrop-blur-xl sm:p-7"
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
              className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-4 py-3 text-base text-white placeholder-slate-500 focus:border-amber-400/70 focus:outline-none focus:ring-2 focus:ring-amber-400/20"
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
              className="flex flex-col justify-between rounded-xl border border-amber-500/25 bg-gradient-to-b from-amber-500/10 to-slate-950/60 p-4"
            >
              <div>
                <div className="flex items-center gap-2 text-amber-200 font-semibold">
                  <Sparkles className="h-4 w-4" strokeWidth={1.5} />
                  <span>Tạo Phòng Mới</span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  Làm chủ phòng để chọn chế độ chơi, setup nhân vật và mời bạn bè.
                </p>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <Plus className="h-4 w-4" strokeWidth={2} />
                {busy ? 'Đang tạo phòng...' : 'Tạo Phòng Ngay'}
              </button>
            </form>

            {/* Join Room */}
            <form
              onSubmit={handleJoin}
              className="flex flex-col justify-between rounded-xl border border-indigo-500/25 bg-gradient-to-b from-indigo-500/10 to-slate-950/60 p-4"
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
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <LogIn className="h-4 w-4" strokeWidth={1.5} />
                {busy ? 'Đang vào phòng...' : 'Tham Gia Phòng'}
              </button>
            </form>
          </div>
        </motion.div>

        {/* 2 Modes Showcase */}
        <div className="mx-auto mt-6 grid max-w-2xl grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4">
            <div className="flex items-center gap-2 text-sky-300 font-semibold text-sm">
              <MessageSquareOff className="h-4 w-4" strokeWidth={1.5} />
              <span>Chế độ 1: Im Lặng Chơi Online</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              Cả nhóm chat trực tiếp trong web theo từng phe (Làng ban ngày, Bầy Sói ban đêm, Hồn Ma). Người Phù Phép sẽ tự động khóa chat mục tiêu!
            </p>
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4">
            <div className="flex items-center gap-2 text-emerald-300 font-semibold text-sm">
              <Mic className="h-4 w-4" strokeWidth={1.5} />
              <span>Chế độ 2: Quản Trò Thực Tế</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              Dành cho nhóm ngồi chơi chung hoặc gọi Discord/Voice. Hệ thống đọc giọng Quản Trò tiếng Việt và chỉ bật màn hình cho vai đang thức dậy!
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
