import React, { useEffect } from 'react';

export type StatusBannerType = 'searching' | 'not_found';

export interface StatusBannerProps {
  type: StatusBannerType;
  onClose: () => void;
}

const StatusBanner: React.FC<StatusBannerProps> = ({ type, onClose }) => {
  useEffect(() => {
    const ms = type === 'searching' ? 5000 : 4000;
    const timer = setTimeout(onClose, ms);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="w-full max-w-sm animate-slide-in">
      <div className="bg-white backdrop-blur-sm rounded-xl shadow-2xl overflow-hidden border border-white/20 ring-1 ring-black/5 font-sans">
        <div className="h-1.5 w-full bg-gradient-to-r from-orange-500 to-red-500" />
        <div className="p-4 relative">
          <button
            onClick={onClose}
            className="absolute top-2 right-2 p-1 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>

          <div className="flex items-center gap-3 pr-6">
            {type === 'searching' ? (
              <>
                <svg className="w-5 h-5 text-orange-500 animate-spin shrink-0" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                <span className="text-sm font-medium text-gray-700">Searching on AliExpress…</span>
              </>
            ) : (
              <>
                <svg className="w-5 h-5 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM13 10H7" />
                </svg>
                <span className="text-sm font-medium text-gray-700">No matching product found on AliExpress.</span>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default StatusBanner;
