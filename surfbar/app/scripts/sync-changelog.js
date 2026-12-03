// Copies surfbar/CHANGELOG.md into the app so «Novedades» can show it after an update.
const fs = require('fs'); const path = require('path');
fs.copyFileSync(path.join(__dirname, '..', '..', 'CHANGELOG.md'), path.join(__dirname, '..', 'src', 'assets', 'CHANGELOG.md'));
