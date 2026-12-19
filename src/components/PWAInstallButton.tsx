import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-white px-3 py-1.5 text-xs font-medium text-[#111618] transition-colors hover:border-[#111618] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9480F] whitespace-nowrap shrink-0 dark:border-[#293338] dark:bg-[#151B1E] dark:text-[#F1F3F2] dark:hover:border-[#F1F3F2]"
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        Install Offline
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-white px-3 py-1.5 text-xs font-medium text-[#111618] transition-colors hover:border-[#111618] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9480F] whitespace-nowrap shrink-0 dark:border-[#293338] dark:bg-[#151B1E] dark:text-[#F1F3F2] dark:hover:border-[#F1F3F2]"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Save Offline
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-2xl border border-[#DDD9CE] bg-white p-6 dark:border-[#293338] dark:bg-[#151B1E]">
              <div className="flex items-start justify-between gap-4">
                <h3
                  id="ios-install-title"
                  className="font-display text-2xl font-bold tracking-tight text-[#111618] dark:text-[#F1F3F2]"
                >
                  Save for Offline Hiking
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[#4D575C] hover:bg-[#ECEAE3] dark:text-[#9BA6AB] dark:hover:bg-[#1D2529]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <ol className="mt-4 space-y-2 text-sm leading-relaxed text-[#4D575C] dark:text-[#9BA6AB]">
                <li>1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.</li>
                <li>2. Scroll down and select <strong>Add to Home Screen</strong>.</li>
                <li>3. Open Lighthouse once before leaving cell coverage to cache it offline.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl bg-[#111618] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#2B3337] dark:bg-[#F1F3F2] dark:text-[#0D1113] dark:hover:bg-white"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
