import { X, Shield, Moon } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { ROLES } from '../../../shared/src/roles';
import { RoleArtwork } from './AtmosphereEffects';

interface RoleGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function RoleGuideModal({ isOpen, onClose }: RoleGuideModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 sm:p-6 backdrop-blur-md"
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700/70 bg-slate-900 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div>
                <h2 className="font-display text-xl font-bold text-amber-200">
                  Kho Nhân Vật Ma Sói (Truyền Thống • Một Đêm • Nerf • Đoán Từ)
                </h2>
                <p className="text-xs text-slate-400">
                  Điểm cân bằng được giữ nguyên theo lá bài của bạn (âm = lợi Sói, dương = lợi Dân).
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
              >
                <X className="h-5 w-5" strokeWidth={1.5} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 overflow-y-auto p-4 sm:grid-cols-2 lg:grid-cols-3">
              {Object.values(ROLES).map((role) => {
                const isWolf = role.team === 'WEREWOLF';
                return (
                  <div
                    key={role.id}
                    className={`flex gap-3 rounded-xl border p-3 ${
                      isWolf
                        ? 'border-rose-900/60 bg-rose-950/20'
                        : 'border-slate-800 bg-slate-950/60'
                    }`}
                  >
                    <RoleArtwork
                      imageFile={role.imageFile}
                      roleId={role.id}
                      nameVi={role.nameVi}
                      className="h-28 w-20 shrink-0 shadow-md"
                    />
                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <h3
                            className={`font-semibold text-sm truncate ${
                              isWolf ? 'text-rose-300' : 'text-sky-200'
                            }`}
                          >
                            {role.nameVi}
                          </h3>
                          <span
                            className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                              role.powerScore < 0
                                ? 'bg-rose-500/20 text-rose-300'
                                : role.powerScore > 0
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-slate-700/60 text-slate-300'
                            }`}
                          >
                            <Shield className="h-3 w-3" strokeWidth={1.5} />
                            {role.powerScore > 0 ? `+${role.powerScore}` : role.powerScore}
                          </span>
                        </div>
                        <p className="text-[11px] uppercase tracking-wider text-slate-500">
                          {role.nameEn}
                        </p>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                          {role.descriptionVi}
                        </p>
                      </div>
                      {role.nightOrder !== null && (
                        <div className="mt-2 flex items-center gap-1 text-[11px] text-indigo-300">
                          <Moon className="h-3 w-3" strokeWidth={1.5} />
                          <span>Thức dậy ban đêm (lượt #{role.nightOrder})</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
