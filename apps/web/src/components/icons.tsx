import {Icon, type GradientName} from '@ex-operato/design-kit';

export const Glyph = {
  bell: Icon.bell,
};

export const TILE = {
  notifications: 'red',
} as const satisfies Record<string, GradientName>;
