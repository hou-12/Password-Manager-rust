const fs = require('fs');
const path = require('path');

// Path to the preload.js file
const preloadPath = path.join(__dirname, 'dist_electron', 'preload.js');

// Read the file
let content = fs.readFileSync(preloadPath, 'utf8');

// Remove any export statements
content = content.replace(/\s*export\s*\{[^}]*\}\s*;?\s*$/g, '');

// Write the file back
fs.writeFileSync(preloadPath, content);

console.log('Successfully cleaned preload.js'); 