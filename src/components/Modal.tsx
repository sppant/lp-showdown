import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';

/** Small accessible modal used by the champion pick, the recap and the top-10 maker. */
export function Modal({ open, onClose, labelledBy, children, wide = false }: {
  open: boolean; onClose: () => void; labelledBy: string; children: ReactNode; wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  // Drawn straight into <body>, so no page section (the footer, for one) can paint over it.
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[70] grid place-items-center bg-black/80 px-4 backdrop-blur-sm"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div role="dialog" aria-modal="true" aria-labelledby={labelledBy}
            initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 8, opacity: 0 }}
            className={`relative max-h-[90vh] w-full overflow-y-auto border border-white/15 bg-ink-900 p-6 shadow-2xl sm:p-7 ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
            <button type="button" aria-label="Close" onClick={onClose} className="absolute right-3 top-3 p-2 text-bone-dim hover:text-white"><X size={18} /></button>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
