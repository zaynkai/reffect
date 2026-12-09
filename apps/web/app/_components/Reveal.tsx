'use client';

import { motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { motion as tokens } from '@reffect/design';

/** Fade-and-rise entrance for UI chrome. Respects prefers-reduced-motion. */
export function Reveal({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: tokens.duration.slow,
        ease: [...tokens.ease.enter],
        delay,
      }}
    >
      {children}
    </motion.div>
  );
}
