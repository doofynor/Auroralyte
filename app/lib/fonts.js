'use strict';
// Display name -> @fontsource package folder (fonts are bundled, so the screen works offline)
exports.FONTS = {
  'IBM Plex Sans': 'ibm-plex-sans',
  'Inter': 'inter',
  'Roboto': 'roboto',
  'Open Sans': 'open-sans',
  'Lato': 'lato',
  'Source Sans 3': 'source-sans-3',
  'Montserrat': 'montserrat',
  'Poppins': 'poppins',
  'Nunito': 'nunito',
  'Raleway': 'raleway',
  'Rubik': 'rubik',
  'DM Sans': 'dm-sans',
  'Manrope': 'manrope',
  'Work Sans': 'work-sans',
  'Outfit': 'outfit',
  'Sora': 'sora',
  'Lexend': 'lexend',
  'Space Grotesk': 'space-grotesk',
  'Quicksand': 'quicksand',
  'Josefin Sans': 'josefin-sans',
  'Barlow Condensed': 'barlow-condensed',
  'Oswald': 'oswald',
  'Bebas Neue': 'bebas-neue',
  'Orbitron': 'orbitron',
  'Ubuntu': 'ubuntu',
  'Playfair Display': 'playfair-display',
  'Merriweather': 'merriweather',
  'Fraunces': 'fraunces',
  'DM Serif Display': 'dm-serif-display',
  'Cinzel': 'cinzel',
  'Comfortaa': 'comfortaa',
  'JetBrains Mono': 'jetbrains-mono'
};

const fs = require('fs');
const path = require('path');
const cache = {};
// Which weights are actually bundled for a font (e.g. Bebas Neue only has 400)
exports.weightsFor = pkg => {
  if (cache[pkg]) return cache[pkg];
  let w = [];
  try { w = fs.readdirSync(path.join(__dirname, '..', 'node_modules', '@fontsource', pkg)).map(f => (f.match(/^(\d{3})\.css$/) || [])[1]).filter(Boolean).map(Number).sort(); } catch (_) { /* not installed */ }
  return (cache[pkg] = w.length ? w : [400]);
};
