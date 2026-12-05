import React from 'react';
import { Download, Printer, X } from 'lucide-react';
import { downloadPrintableHtml, triggerIframePrint } from '../utils/printHelper';

interface PrintPreviewModalProps {
  title: string;
  subtitle: string;
  filename: string;
  html: string;
  onClose: () => void;
}

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  title,
  subtitle,
  filename,
  html,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
      <div className="flex h-[90vh] w-full max-w-4xl flex-col rounded-xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div>
            <h3 className="font-display text-base font-bold text-white">{title}</h3>
            <p className="text-xs text-slate-400">{subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => downloadPrintableHtml(filename, html)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Download Printable Sheet (.html)
            </button>
            <button
              onClick={() => triggerIframePrint(html)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap shrink-0"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Now
            </button>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              title="Close preview"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="border-b border-slate-800 bg-slate-950/60 px-5 py-2 text-[11px] text-slate-400">
          If your embedded preview blocks the browser print dialog, click{' '}
          <strong className="text-slate-200">Download Printable Sheet (.html)</strong> and open it
          to print or save as PDF cleanly.
        </div>

        <div className="flex-1 overflow-hidden bg-slate-950 p-4">
          <iframe
            title={title}
            srcDoc={html}
            className="h-full w-full rounded-lg border border-slate-800 bg-white"
          />
        </div>
      </div>
    </div>
  );
};
