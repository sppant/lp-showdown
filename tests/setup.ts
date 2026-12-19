import '@testing-library/jest-dom/vitest';
import { MotionGlobalConfig } from 'framer-motion';

// Animations add nothing to what the tests assert and make dialog open/close timing depend on test order.
MotionGlobalConfig.skipAnimations = true;

// jsdom has no canvas; the game and sprites skip drawing when there is no 2D context.
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
