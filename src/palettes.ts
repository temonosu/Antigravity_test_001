import * as THREE from 'three';
import type { ColorPalette } from './types';

export const PALETTES: ColorPalette[] = [
  {
    id: 'amber-obsidian',
    name: 'AMBER OBSIDIAN',
    code: 'PAL-01',
    bg: '#050506',
    primary: '#ff8c24',
    secondary: '#d9381e',
    accent: '#fff1d6',
    uiAccent: '#ff8c24',
  },
  {
    id: 'ice-cobalt',
    name: 'ICE COBALT',
    code: 'PAL-02',
    bg: '#03060a',
    primary: '#1cd4ff',
    secondary: '#0a4bff',
    accent: '#e8f9ff',
    uiAccent: '#1cd4ff',
  },
  {
    id: 'crimson-mono',
    name: 'CRIMSON MONO',
    code: 'PAL-03',
    bg: '#070405',
    primary: '#ff2438',
    secondary: '#6b0816',
    accent: '#f5f2ed',
    uiAccent: '#ff2438',
  },
  {
    id: 'acid-phosphor',
    name: 'ACID PHOSPHOR',
    code: 'PAL-04',
    bg: '#040705',
    primary: '#b8ff1a',
    secondary: '#00a86b',
    accent: '#f2ffe0',
    uiAccent: '#b8ff1a',
  },
];

export function paletteToColors(p: ColorPalette) {
  return {
    bg: new THREE.Color(p.bg),
    primary: new THREE.Color(p.primary),
    secondary: new THREE.Color(p.secondary),
    accent: new THREE.Color(p.accent),
  };
}
