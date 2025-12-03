import { createRequire } from 'module';
const require = createRequire(import.meta.url);

console.log('process.versions.electron:', process.versions.electron);
try {
    console.log('require.resolve("electron"):', require.resolve('electron'));
} catch (e) {
    console.log('require.resolve("electron") failed');
}

const electron = require('electron');
console.log('typeof electron:', typeof electron);
console.log('electron:', electron);
