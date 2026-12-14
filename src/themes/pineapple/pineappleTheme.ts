import {defineTheme} from '@astryxdesign/core/theme';
import {neutralTheme} from '@astryxdesign/theme-neutral/built';

export const colorModes = ['light'];

export const pineappleTheme = defineTheme({
  name: 'pineapple',
  extends: neutralTheme,
  color: {accent: ['#F2A305', '#F2A305'], neutralStyle: 'neutral'},
  typography: {
    scale: {base: 16, ratio: 1.2},
    body: {family: 'Inter Variable', fallbacks: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'},
    heading: {family: 'Inter Variable', fallbacks: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'},
  },
  radius: {base: 10, multiplier: 1.3},
  motion: {tempo: 1, character: 'expressive'},
  tokens: {
    // Pineapple orange buttons with black text (the brand), not a darkened orange.
    '--color-accent': '#F2A305',
    '--color-on-accent': '#0a0a0a',
    '--color-text-accent': '#9a6200',
    '--color-background-body': '#f5f5f4',
    '--color-background-surface': '#ffffff',
    '--color-background-card': '#ffffff',
    '--color-background-muted': '#f4f4f5',
  },
});
