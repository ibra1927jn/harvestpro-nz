/**
 * Los dos botones de escanear, siempre a la vista encima del menú. Se dibujan en
 * Runner.tsx, fuera de la pestaña: su contenedor va animado y ahí «fixed» no fija nada
 * (quedaban al final de la página, y había que bajar cada vez).
 */
import React from 'react';
import { useTranslation } from '@/i18n';

const ScanBar: React.FC<{ onScan: (type: 'BIN' | 'BUCKET') => void; barRef?: React.Ref<HTMLDivElement> }> = ({ onScan, barRef }) => {
  const { t } = useTranslation();
  return (
    <div ref={barRef} className="fixed z-30 inset-x-0 bottom-[calc(68px+env(safe-area-inset-bottom))] px-4 flex gap-3 md:left-auto md:right-6 md:bottom-6 md:w-96 md:px-0">
      <button
        onClick={() => onScan('BIN')}
        className="flex-1 flex flex-col items-center justify-center py-3 bg-white border-2 border-primary/30 text-primary rounded-[1.25rem] font-black text-xs uppercase tracking-widest active:scale-95 shadow-[0_8px_30px_rgba(15,23,42,0.18)] hover:border-primary/50 transition-all"
      >
        <span aria-hidden="true" className="material-symbols-outlined mb-1 text-[28px]">crop_free</span>
        {t('runner.scan_bin')}
      </button>
      <button
        onClick={() => onScan('BUCKET')}
        className="flex-1 flex flex-col items-center justify-center py-3 bg-gradient-to-r from-primary to-blue-500 text-white rounded-[1.25rem] font-black text-xs uppercase tracking-widest shadow-[0_8px_20px_rgba(37,99,235,0.3)] active:scale-95 transition-all"
      >
        <span aria-hidden="true" className="material-symbols-outlined mb-1 text-[28px]">label</span>
        {t('runner.scan_sticker')}
      </button>
    </div>
  );
};

export default ScanBar;
