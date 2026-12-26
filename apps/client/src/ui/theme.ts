/** Colours meet WCAG 2.2 AA contrast on the light surfaces used here. */
export const colors = {
  background: '#f5f7fa',
  surface: '#ffffff',
  border: '#c9d2dc',
  controlBorder: '#6e7f90',
  readOnlyBg: '#eef2f6',
  text: '#172331',
  muted: '#4a5866',
  accent: '#165a51',
  accentText: '#ffffff',
  danger: '#a11d2b',
  warningBg: '#fff4e0',
  warningBorder: '#c77700',
  grid: '#e3e8ee',
  focusRing: '#0f4c81',
};

/**
 * Line colours and dash patterns per series. Dashes keep series apart without
 * relying on colour alone (product design, F3–F4).
 */
export const seriesStyles: readonly { color: string; dash?: string; name: string }[] = [
  { color: '#1f5fbf', name: 'solid' },
  { color: '#c2410c', dash: '8 4', name: 'long dashes' },
  { color: '#15803d', dash: '2 3', name: 'dots' },
  { color: '#7c3aed', dash: '10 3 2 3', name: 'dash-dot' },
  { color: '#b91c1c', dash: '4 4', name: 'short dashes' },
  { color: '#0f766e', name: 'solid' },
  { color: '#a16207', dash: '8 4', name: 'long dashes' },
  { color: '#be185d', dash: '2 3', name: 'dots' },
  { color: '#334155', dash: '10 3 2 3', name: 'dash-dot' },
  { color: '#4d7c0f', dash: '4 4', name: 'short dashes' },
];

export function seriesStyle(index: number) {
  return seriesStyles[index % seriesStyles.length] ?? { color: colors.text, name: 'solid' };
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
export const minTouch = 48;
