import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Moon,
  Sun,
  Skull,
  Crosshair,
  Scale,
  Trophy,
  VenetianMask,
  Shuffle,
  Meh,
  Crown,
  Sparkles,
} from 'lucide-react';
import type { GamePhase, RoleId } from '../../../shared/src/types';

interface AtmosphereBackgroundProps {
  mode: 'NIGHT' | 'DAY' | 'BLOOD' | 'LOBBY';
}

export function AtmosphereBackground({ mode }: AtmosphereBackgroundProps) {
  const particles = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        id: i,
        left: `${(i * 17 + 7) % 96}%`,
        top: `${(i * 23 + 11) % 90}%`,
        size: 3 + (i % 4),
        duration: 6 + (i % 6) * 1.4,
        delay: (i % 5) * 0.7,
      })),
    [],
  );

  const isNightOrBlood = mode === 'NIGHT' || mode === 'BLOOD';

  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
      {/* Glowing Blood Moon / Pale Moon */}
      <div
        className={`absolute -top-20 right-[-40px] sm:right-12 h-56 w-56 rounded-full transition-all duration-1000 ${
          isNightOrBlood
            ? 'bg-gradient-to-br from-rose-500/35 via-rose-800/25 to-transparent animate-blood-moon opacity-90'
            : 'bg-gradient-to-br from-amber-300/25 via-amber-500/10 to-transparent opacity-60'
        }`}
      />

      {/* Drifting gothic mist layers */}
      <div
        className={`animate-fog absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t ${
          isNightOrBlood
            ? 'from-indigo-950/60 via-rose-950/15 to-transparent'
            : 'from-amber-950/35 via-slate-900/10 to-transparent'
        }`}
      />

      {/* Floating eerie embers / fireflies */}
      {particles.map((p) => (
        <span
          key={p.id}
          style={{
            left: p.left,
            top: p.top,
            width: `${p.size}px`,
            height: `${p.size}px`,
            animation: `floatSlow ${p.duration}s ease-in-out ${p.delay}s infinite`,
          }}
          className={`absolute rounded-full blur-[0.5px] ${
            isNightOrBlood
              ? p.id % 3 === 0
                ? 'bg-rose-400/60'
                : 'bg-indigo-300/40'
              : 'bg-amber-300/50'
          }`}
        />
      ))}
    </div>
  );
}

interface PhaseSplashProps {
  phase: GamePhase;
  roundNumber: number;
  narrationText?: string;
}

export function PhaseTransitionSplash({
  phase,
  roundNumber,
  narrationText,
}: PhaseSplashProps) {
  const [visibleKey, setVisibleKey] = useState<string | null>(null);

  const bannerKey = useMemo(() => {
    if (phase === 'NIGHT_CUPID' || phase === 'NIGHT_BODYGUARD' || phase === 'NIGHT_WOLF') {
      return `NIGHT_${roundNumber}`;
    }
    if (phase === 'DAWN_RESULT') return `DAWN_${roundNumber}`;
    if (phase === 'HUNTER_SHOT') return `HUNTER_${roundNumber}`;
    if (phase === 'DAY_TRIAL') return `TRIAL_${roundNumber}`;
    if (phase === 'WEREWORDS_PLAY') return `WW_PLAY`;
    if (phase === 'WEREWORDS_WOLF_GUESS') return `WW_GUESS`;
    if (phase === 'GAME_OVER') return `GAMEOVER`;
    return null;
  }, [phase, roundNumber]);

  useEffect(() => {
    if (!bannerKey) return;
    setVisibleKey(bannerKey);
    const timer = setTimeout(() => {
      setVisibleKey((prev) => (prev === bannerKey ? null : prev));
    }, 2400);
    return () => clearTimeout(timer);
  }, [bannerKey]);

  const config = useMemo(() => {
    if (!visibleKey) return null;
    if (visibleKey.startsWith('NIGHT_')) {
      return {
        title: `ĐÊM THỨ ${roundNumber}`,
        subtitle: 'Bóng tối phủ xuống ngôi làng... Ma Sói bắt đầu đi săn',
        icon: <Moon className="h-12 w-12 text-rose-400" strokeWidth={1.5} />,
        glow: 'from-rose-950/90 via-slate-950/95 to-indigo-950/90 border-rose-500/50 text-rose-100',
      };
    }
    if (visibleKey.startsWith('DAWN_')) {
      const hasDeath = narrationText?.includes('thiệt mạng');
      return {
        title: hasDeath ? 'BÌNH MINH ĐẪM MÁU' : `BÌNH MINH NGÀY ${roundNumber}`,
        subtitle: hasDeath
          ? 'Đêm qua có tiếng thét vang trong rừng...'
          : 'Mặt trời lên — cả làng bình an qua đêm',
        icon: hasDeath ? (
          <Skull className="h-12 w-12 text-rose-400" strokeWidth={1.5} />
        ) : (
          <Sun className="h-12 w-12 text-amber-300" strokeWidth={1.5} />
        ),
        glow: hasDeath
          ? 'from-rose-950/90 via-slate-950/95 to-black border-rose-500/60 text-rose-100'
          : 'from-amber-950/90 via-slate-950/95 to-slate-900/90 border-amber-400/50 text-amber-100',
      };
    }
    if (visibleKey.startsWith('HUNTER_')) {
      return {
        title: 'PHÁT SÚNG CUỐI CÙNG',
        subtitle: 'Thợ Săn đang nhắm nòng súng trả thù!',
        icon: <Crosshair className="h-12 w-12 text-rose-400" strokeWidth={1.5} />,
        glow: 'from-rose-950/90 via-slate-950/95 to-black border-rose-500 text-rose-100',
      };
    }
    if (visibleKey.startsWith('TRIAL_')) {
      return {
        title: 'PHIÊN XÉT XỬ',
        subtitle: 'Giàn treo đã dựng — dân làng hãy phán quyết!',
        icon: <Scale className="h-12 w-12 text-amber-300" strokeWidth={1.5} />,
        glow: 'from-amber-950/90 via-slate-950/95 to-black border-amber-500/60 text-amber-100',
      };
    }
    if (visibleKey === 'WW_PLAY') {
      return {
        title: 'MA SÓI ĐOÁN TỪ',
        subtitle: '4 phút đặt câu hỏi Có / Không để tìm ra từ khóa bí mật!',
        icon: <Sparkles className="h-12 w-12 text-amber-300" strokeWidth={1.5} />,
        glow: 'from-amber-950/90 via-slate-950/95 to-indigo-950/90 border-amber-400/60 text-amber-100',
      };
    }
    if (visibleKey === 'WW_GUESS') {
      return {
        title: 'ĐOÁN TRÚNG TỪ KHÓA!',
        subtitle: 'Ma Sói có 1 cơ hội chỉ mặt Tiên Tri để lật kèo!',
        icon: <Crosshair className="h-12 w-12 text-rose-400" strokeWidth={1.5} />,
        glow: 'from-rose-950/90 via-slate-950/95 to-black border-rose-500 text-rose-100',
      };
    }
    if (visibleKey === 'GAMEOVER') {
      return {
        title: 'HẠ MÀN ĐỊNH MỆNH',
        subtitle: 'Toàn bộ thân phận bí mật đã được phơi bày!',
        icon: <Trophy className="h-12 w-12 text-amber-300" strokeWidth={1.5} />,
        glow: 'from-amber-950/90 via-slate-950/95 to-black border-amber-400 text-amber-100',
      };
    }
    return null;
  }, [visibleKey, roundNumber, narrationText]);

  return (
    <AnimatePresence>
      {config && (
        <motion.div
          key={visibleKey}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setVisibleKey(null)}
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 backdrop-blur-sm px-4 cursor-pointer"
        >
          <motion.div
            initial={{ scale: 0.86, y: 18, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 1.05, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 22 }}
            className={`max-w-md w-full rounded-3xl border bg-gradient-to-b p-7 text-center shadow-2xl ${config.glow}`}
          >
            <div className="mx-auto mb-3 flex h-20 w-20 items-center justify-center rounded-full border border-white/10 bg-black/40 shadow-inner">
              {config.icon}
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-widest">
              {config.title}
            </h2>
            <p className="mt-2 text-xs sm:text-sm opacity-85">{config.subtitle}</p>
            <p className="mt-3 text-[10px] uppercase tracking-widest opacity-50">
              Chạm để bỏ qua
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface RoleArtworkProps {
  imageFile: string | null;
  roleId?: RoleId;
  nameVi: string;
  className?: string;
}

export function RoleArtwork({
  imageFile,
  roleId,
  nameVi,
  className = 'h-14 w-10',
}: RoleArtworkProps) {
  if (imageFile) {
    return (
      <img
        src={`/cards/${imageFile}`}
        alt={nameVi}
        className={`${className} rounded-lg object-cover border border-slate-700`}
        loading="lazy"
      />
    );
  }

  const palette =
    roleId === 'ROBBER'
      ? 'from-emerald-900 via-slate-900 to-black border-emerald-500/50 text-emerald-300'
      : roleId === 'TROUBLEMAKER'
        ? 'from-fuchsia-900 via-slate-900 to-black border-fuchsia-500/50 text-fuchsia-300'
        : roleId === 'TANNER'
          ? 'from-amber-900 via-stone-900 to-black border-amber-500/50 text-amber-300'
          : 'from-sky-900 via-slate-900 to-black border-sky-400/50 text-sky-300';

  const Icon =
    roleId === 'ROBBER'
      ? VenetianMask
      : roleId === 'TROUBLEMAKER'
        ? Shuffle
        : roleId === 'TANNER'
          ? Meh
          : Crown;

  return (
    <div
      className={`${className} flex flex-col items-center justify-center rounded-lg border bg-gradient-to-b p-1 text-center shadow-inner ${palette}`}
    >
      <Icon className="h-5 w-5 shrink-0" strokeWidth={1.5} />
      <span className="mt-1 line-clamp-2 text-[9px] font-bold leading-tight text-white/90">
        {nameVi}
      </span>
    </div>
  );
}

interface FlipRoleCardProps {
  imageFile: string | null;
  roleId?: RoleId;
  nameVi: string;
  isFlipped: boolean;
  onToggle: () => void;
}

export function FlipRoleCard({
  imageFile,
  roleId,
  nameVi,
  isFlipped,
  onToggle,
}: FlipRoleCardProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="perspective-1000 group relative h-44 w-32 cursor-pointer focus:outline-none"
      title={isFlipped ? 'Bấm để úp bài' : 'Bấm để lật bài'}
    >
      <motion.div
        animate={{ rotateY: isFlipped ? 180 : 0 }}
        transition={{ duration: 0.55, type: 'spring', stiffness: 200, damping: 20 }}
        className="preserve-3d relative h-full w-full"
      >
        {/* Back of card (Face-down gothic sigil) */}
        <div className="backface-hidden absolute inset-0 flex flex-col items-center justify-center rounded-xl border-2 border-amber-500/50 bg-[radial-gradient(circle_at_center,_#3b0764_0%,_#0f172a_70%,_#020617_100%)] p-2 shadow-xl group-hover:border-amber-300 transition-colors">
          <div className="flex h-14 w-14 items-center justify-center rounded-full border border-amber-400/40 bg-black/40">
            <Moon className="h-7 w-7 text-rose-400" strokeWidth={1.5} />
          </div>
          <span className="mt-2 font-display text-[11px] font-bold tracking-widest text-amber-200">
            MA SÓI
          </span>
          <span className="mt-0.5 text-[10px] text-slate-400">Chạm để lật</span>
        </div>

        {/* Front of card */}
        <div
          style={{ transform: 'rotateY(180deg)' }}
          className="backface-hidden absolute inset-0 overflow-hidden rounded-xl border-2 border-amber-400/70 shadow-2xl shadow-amber-900/40"
        >
          <RoleArtwork
            imageFile={imageFile}
            roleId={roleId}
            nameVi={nameVi}
            className="h-full w-full"
          />
        </div>
      </motion.div>
    </button>
  );
}
