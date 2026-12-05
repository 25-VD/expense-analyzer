// Builds the app from src/. No dependencies beyond Node.js.
//   docs/index.html   the whole app in one file: what GitHub Pages serves, and the file to host anywhere or open from disk
//   dist/artifact/    the same scripts as separate files, for publishing inside Claude (chart library from a CDN there)
const fs = require('fs'); const path = require('path');
const SRC = path.join(__dirname, 'src');
const SCRIPTS = ['rules.js', 'engine.js', 'generic.js', 'runtime.js', 'app.js', 'years.js', 'income.js', 'merchants.js', 'ui.js'];
const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');
const html = read('index.html');
if (!html.includes('<!--CSS-->') || !html.includes('<!--JS-->')) throw new Error('markers missing in src/index.html');
const inlineJs = (code, name) => {
  if (/<\/script/i.test(code) || code.includes('<!--')) throw new Error(name + ' holds text that would end a script block');
  return '<script>\n' + code + '\n</script>';
};

// 1. one file, with the chart library and its licence inside
const d3 = fs.readFileSync(path.join(__dirname, 'vendor', 'd3.min.js'), 'utf8');
const licence = fs.readFileSync(path.join(__dirname, 'vendor', 'd3.LICENSE'), 'utf8').trim();
if (licence.includes('*/')) throw new Error('the licence text would end its comment');
const lib = '/*! D3 v7.9.0, https://d3js.org, ISC licence\n\n' + licence + '\n*/\n' + d3;
const single = html
  .replace('<!--CSS-->', () => '<style>\n' + read('style.css') + '</style>')
  .replace('<!--JS-->', () => [inlineJs(lib, 'd3')].concat(SCRIPTS.map((f) => inlineJs(read(f), f))).join('\n'));
const DOCS = path.join(__dirname, 'docs');
fs.mkdirSync(DOCS, { recursive: true });
fs.writeFileSync(path.join(DOCS, 'index.html'), single);
fs.writeFileSync(path.join(DOCS, '.nojekyll'), ''); // GitHub Pages: serve the folder as it is

// 2. separate files for the artifact
const A = path.join(__dirname, 'dist', 'artifact');
fs.rmSync(A, { recursive: true, force: true });
fs.mkdirSync(A, { recursive: true });
const multi = html
  .replace('<!--CSS-->', '<link rel="stylesheet" href="style.css">')
  .replace('<!--JS-->', () => '<script>\n' + read('loader.js').replace('/*SCRIPTS*/', SCRIPTS.map((f) => "'" + f + "'").join(', ')) + '</script>');
fs.writeFileSync(path.join(A, 'index.html'), multi);
fs.copyFileSync(path.join(SRC, 'style.css'), path.join(A, 'style.css'));
SCRIPTS.forEach((f) => fs.copyFileSync(path.join(SRC, f), path.join(A, f)));

const kb = (f) => (fs.statSync(f).size / 1024).toFixed(0) + ' KB';
console.log('docs/index.html', kb(path.join(DOCS, 'index.html')), '| dist/artifact:', fs.readdirSync(A).map((f) => f + ' ' + kb(path.join(A, f))).join(', '));
