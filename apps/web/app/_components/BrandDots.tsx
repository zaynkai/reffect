'use client';

import { motion } from 'motion/react';
import { motion as tokens } from '@reffect/design';

const DOTS = ['bg-cyan', 'bg-amber', 'bg-crimson'] as const;

/** The three brand dots, entering one after another. */
export function BrandDots() {
  return (
    <div className="flex gap-2" aria-hidden="true">
      {DOTS.map((c, i) => (
        <motion.span
          key={c}
          className={`${c} size-3 rounded-full`}
          initial={{ opacity: 0, scale: 0.4 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ ...tokens.spring, delay: 0.1 + i * 0.09 }}
        />
      ))}
    </div>
  );
}
