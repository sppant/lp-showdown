import '@testing-library/jest-dom/vitest';
import { MotionGlobalConfig } from 'framer-motion';

// Animations add nothing to what the tests assert and make dialog open/close timing depend on test order.
MotionGlobalConfig.skipAnimations = true;
