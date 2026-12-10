import React from 'react';
import type { LoopStep } from '../../shared/types.ts';

interface LoopRailProps {
  currentStep: LoopStep;
  topic?: string;
}

const LOOP_STEPS: Array<{ step: LoopStep; code: string; label: string }> = [
  { step: 1, code: '01', label: 'Topic' },
  { step: 2, code: '02', label: 'Gauge' },
  { step: 3, code: '03', label: 'Profile' },
  { step: 4, code: '04', label: 'Path' },
  { step: 5, code: '05', label: 'Reveal' },
  { step: 6, code: '06', label: 'Assume' },
  { step: 7, code: '07', label: 'Verify' },
  { step: 8, code: '08', label: 'Adapt' },
  { step: 9, code: '09', label: 'Final' },
  { step: 10, code: '10', label: 'Explore' },
];

export const LoopRail: React.FC<LoopRailProps> = ({ currentStep, topic }) => {
  return (
    <div className="bg-[#FFFFFF] border-b border-[#E4E4E7]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <ol
          aria-label="Learning loop progress"
          className="flex items-center gap-x-4 gap-y-1.5 overflow-x-auto no-scrollbar text-xs"
        >
          {LOOP_STEPS.map((item, idx) => {
            const isActive = item.step === currentStep;
            const isPast = item.step < currentStep;
            return (
              <li key={item.step} className="flex items-center gap-4 shrink-0">
                <span
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap ${
                    isActive
                      ? 'text-[#1D4ED8] font-semibold'
                      : isPast
                        ? 'text-[#111827] font-medium'
                        : 'text-[#71717A]'
                  }`}
                >
                  <span className="font-mono tabular-nums">{item.code}</span>
                  <span>{item.label}</span>
                </span>
                {idx < LOOP_STEPS.length - 1 && (
                  <span aria-hidden="true" className="text-[#D4D4D8] select-none">
                    /
                  </span>
                )}
              </li>
            );
          })}
        </ol>

        {topic && (
          <div className="text-xs text-[#52525B] truncate max-w-md lg:text-right">
            <span className="text-[#71717A]">Active concept: </span>
            <span className="font-medium text-[#111827]">{topic}</span>
          </div>
        )}
      </div>
    </div>
  );
};
