import type { Transition, Variants } from 'framer-motion';

export const motionTokens = {
  duration: {
    instant: 0.1,
    fast: 0.18,
    normal: 0.3,
    smooth: 0.45,
    slow: 0.65,
    cinematic: 0.95
  },
  stagger: {
    fast: 0.035,
    normal: 0.055,
    slow: 0.075
  },
  easing: {
    standard: [0.4, 0, 0.2, 1] as const,
    smooth: [0.22, 1, 0.36, 1] as const,
    cinematic: [0.65, 0, 0.35, 1] as const
  },
  spring: {
    type: 'spring' as const,
    stiffness: 260,
    damping: 28,
    mass: 0.8
  },
  snappySpring: {
    type: 'spring' as const,
    stiffness: 380,
    damping: 30,
    mass: 0.7
  }
};

export const staggerContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: motionTokens.stagger.normal,
      delayChildren: 0.04
    }
  }
};

export const bentoItemVariants: Variants = {
  hidden: {
    opacity: 0,
    y: 16,
    scale: 0.97,
    filter: 'blur(5px)'
  },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    filter: 'blur(0px)',
    transition: {
      duration: motionTokens.duration.smooth,
      ease: motionTokens.easing.smooth
    }
  }
};

export const innerRevealVariants: Variants = {
  hidden: {
    opacity: 0,
    y: 8
  },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: motionTokens.duration.normal,
      ease: motionTokens.easing.smooth
    }
  }
};

export const pageTransitionVariants: Variants = {
  initial: {
    opacity: 0,
    y: 12,
    scale: 0.985
  },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: motionTokens.duration.smooth,
      ease: motionTokens.easing.smooth,
      when: 'beforeChildren',
      staggerChildren: motionTokens.stagger.fast
    }
  },
  exit: {
    opacity: 0,
    y: -8,
    scale: 0.985,
    filter: 'blur(4px)',
    transition: {
      duration: motionTokens.duration.fast,
      ease: motionTokens.easing.standard
    }
  }
};

export const modalTransition: Transition = motionTokens.spring;

export const interactiveCardHover = {
  y: -3,
  scale: 1.015,
  transition: motionTokens.spring
};

export const buttonTap = {
  scale: 0.96
};
