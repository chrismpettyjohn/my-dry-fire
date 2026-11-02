import {Icon, svgIcon, type GradientName} from '@ex-operato/design-kit';

export const Glyph = {
  bell: Icon.bell,
  target: () =>
    svgIcon(
      <>
        <circle cx="12" cy="12" r="7" />
        <path d="M12 2v5M12 17v5M2 12h5M17 12h5" />
      </>,
    ),
  play: () => svgIcon(<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />),
};

export const TILE = {
  weapons: 'orange',
  notifications: 'red',
} as const satisfies Record<string, GradientName>;
