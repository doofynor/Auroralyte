'use strict';
// Colour themes. The first ones are taken from the Auroralyte logo: teal-cyan ribbon (#14bddb / #0aece3),
// violet (#c63bc6), magenta/pink (#e335d6), on the logo's navy (#040e20).
const THEMES = {
  auroralyte: { label: 'Auroralyte (logo)', theme: { accent: '#19d3c5', accent2: '#c63bc6', text: '#e6f1fb', bg1: '#040e20', bg2: '#161a3f' }, saver: { clockColor: '#19d3c5', clockColor2: '#e335d6', textColor: '#cfe0f0' } },
  teal:       { label: 'Aurora teal',       theme: { accent: '#14bddb', accent2: '#0aece3', text: '#e6f6fb', bg1: '#040e20', bg2: '#0a2a3a' }, saver: { clockColor: '#0aece3', clockColor2: '#14bddb', textColor: '#cfe9f0' } },
  violet:     { label: 'Aurora violet',     theme: { accent: '#c63bc6', accent2: '#14bddb', text: '#f0e8fb', bg1: '#0a0620', bg2: '#241448' }, saver: { clockColor: '#c63bc6', clockColor2: '#14bddb', textColor: '#e2d4f2' } },
  pink:       { label: 'Aurora pink',       theme: { accent: '#e335d6', accent2: '#ff6fb5', text: '#fbe8f6', bg1: '#12061c', bg2: '#2d1040' }, saver: { clockColor: '#ff6fb5', clockColor2: '#e335d6', textColor: '#f2d4e8' } },
  midnight:   { label: 'Midnight',          theme: { accent: '#7fd6ff', accent2: '#7fd6ff', text: '#e8f0f8', bg1: '#040e20', bg2: '#0b1b33' }, saver: { clockColor: '#7fd6ff', clockColor2: '#7fd6ff', textColor: '#b9cbdc' } },
  amber:      { label: 'Amber (classic)',   theme: { accent: '#ffb347', accent2: '#ffb347', text: '#eeeae2', bg1: '#0e1b20', bg2: '#1b2f37' }, saver: { clockColor: '#ffb347', clockColor2: '#ffb347', textColor: '#eeeae2' } }
};
if (typeof window !== 'undefined') window.Themes = THEMES;
if (typeof module !== 'undefined' && module.exports) module.exports = THEMES;
