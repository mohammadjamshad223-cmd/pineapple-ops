import {defineTheme} from '@astryxdesign/core/theme';
import {neutralTheme} from '@astryxdesign/theme-neutral/built';

export const colorModes = ['light'];

export const pineappleTheme = defineTheme({
  name: 'pineapple',
  extends: neutralTheme,
  color: {accent: ['#F2A305', '#F2A305'], neutralStyle: 'warm'},
  typography: {
    scale: {base: 16, ratio: 1.2},
    body: {family: 'Inter Variable', fallbacks: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'},
    heading: {family: 'Inter Variable', fallbacks: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'},
  },
  radius: {base: 10, multiplier: 1.3},
  motion: {tempo: 1, character: 'expressive'},
  tokens: {
    '--color-on-accent': '#0a0a0a',
  },
});
