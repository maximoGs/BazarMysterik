import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, posix, relative, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

/**
 * Reglas duras de arquitectura (docs/mvp-0.5/ARQUITECTURA.md). Si este archivo falla, el cambio no entra.
 * Las reglas se verifican leyendo el código fuente, no por convención.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_LINES = 300;

type Source = { readonly path: string; readonly text: string };

function walk(dir: string, skip: readonly string[]): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!skip.includes(entry.name)) out.push(...walk(full, skip));
    } else {
      out.push(full);
    }
  }
  return out;
}

function load(dir: string, extension: string, skip: readonly string[] = []): Source[] {
  return walk(join(ROOT, dir), skip)
    .filter((file) => file.endsWith(extension))
    .map((file) => ({ path: relative(ROOT, file).split(sep).join('/'), text: readFileSync(file, 'utf8') }));
}

const SRC = load('src', '.ts');
const TESTS = load('test', '.ts');
const WEB_JS = load('web', '.js', ['vendor']);
const WEB_HTML = load('web', '.html', ['vendor']);

const isTestFile = (path: string): boolean => path.endsWith('.test.ts') || path.endsWith('.contract.ts');

function specifiers(text: string): string[] {
  const patterns = [/\bfrom\s+['"]([^'"]+)['"]/g, /\bimport\s+['"]([^'"]+)['"]/g, /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g];
  return patterns.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => match[1] ?? ''));
}

type Layer = string; // 'domain' | 'application' | 'seed' | 'root' | 'adapter:<nombre>'

function layerOf(path: string): Layer | null {
  if (path.startsWith('src/domain/')) return 'domain';
  if (path.startsWith('src/application/')) return 'application';
  if (path.startsWith('src/seed/')) return 'seed';
  const adapter = /^src\/adapters\/([^/]+)\//.exec(path);
  if (adapter) return `adapter:${adapter[1]}`;
  if (/^src\/[^/]+\.ts$/.test(path)) return 'root';
  return null;
}

/** Hacia dónde puede importar cada capa. Las dependencias apuntan siempre hacia el dominio. */
function mayImport(from: Layer, to: Layer): boolean {
  if (from === 'root') return true; // raíces de composición: cablean todo
  if (from === 'domain') return to === 'domain';
  if (from === 'application') return to === 'domain' || to === 'application';
  if (from === 'seed') return to === 'domain';
  return to === 'domain' || to === 'application' || to === from; // un adapter no conoce a otro adapter
}

const mayUseNode = (layer: Layer, path: string): boolean =>
  layer === 'root' || layer.startsWith('adapter:') || isTestFile(path);

test('R1-R3: las dependencias apuntan hacia el dominio y no hay paquetes externos', () => {
  const violations: string[] = [];
  for (const file of SRC) {
    const layer = layerOf(file.path);
    if (layer === null) {
      violations.push(`${file.path}: está fuera de las capas conocidas`);
      continue;
    }
    if (/\bcreateRequire\b|\brequire\s*\(/.test(file.text)) violations.push(`${file.path}: usa createRequire o require()`);
    if (layer !== 'root' && /\bimport\s*\(/.test(file.text)) {
      violations.push(`${file.path}: usa import() dinámico`);
    }
    for (const spec of specifiers(file.text)) {
      if (spec.startsWith('.')) {
        if (!spec.endsWith('.ts')) violations.push(`${file.path}: el import '${spec}' no lleva extensión .ts`);
        const target = posix.normalize(posix.join(posix.dirname(file.path), spec));
        const targetLayer = layerOf(target);
        if (targetLayer === null || !mayImport(layer, targetLayer)) {
          violations.push(`${file.path} (${layer}) no puede importar ${target} (${targetLayer ?? 'fuera de capas'})`);
        }
      } else if (spec.startsWith('node:')) {
        if (!mayUseNode(layer, file.path)) violations.push(`${file.path} (${layer}) no puede importar ${spec}`);
      } else {
        violations.push(`${file.path}: dependencia externa '${spec}' (el runtime no lleva paquetes)`);
      }
    }
  }
  assert.deepEqual(violations, []);
});

/** Patrones prohibidos en domain y application, cada uno con un ejemplo que tiene que detectar. */
const IMPURE: readonly (readonly [RegExp, string, string])[] = [
  [/\bDate\b/, 'Date (la hora entra por DecisionContext o por el puerto Clock)', 'new Date()'],
  [/\bperformance\b/, 'performance', 'performance.now()'],
  [/\bglobalThis\b/, 'globalThis', 'globalThis.x'],
  [/\bMath\.random\b|\bMath\s*\[/, 'Math.random', 'const r = Math.random;'],
  [/\bcrypto\b/, 'crypto', 'crypto.randomUUID()'],
  [/\bprocess\b/, 'process', "process['env']"],
  [/\bconsole\./, 'console.*', 'console.log(1)'],
  [/\bfetch\s*\(/, 'fetch()', 'fetch(url)'],
  [/\bset(?:Timeout|Interval|Immediate)\s*\(/, 'temporizadores', 'setImmediate(f)'],
  [/\bqueueMicrotask\b/, 'queueMicrotask', 'queueMicrotask(f)'],
  [/\bIntl\.DateTimeFormat\b/, 'Intl.DateTimeFormat', 'new Intl.DateTimeFormat()'],
];

test('R4: los patrones prohibidos detectan cada forma de esquivarlos', () => {
  for (const [pattern, name, sample] of IMPURE) assert.match(sample, pattern, name);
  assert.match("process['env']", IMPURE[5]?.[0] ?? /x^/);
  assert.match('Math["random"]()', IMPURE[3]?.[0] ?? /x^/);
});

test('R4: dominio y aplicación son puros (sin reloj, azar, entorno ni E/S)', () => {
  const violations: string[] = [];
  for (const file of SRC) {
    const layer = layerOf(file.path);
    if ((layer !== 'domain' && layer !== 'application') || isTestFile(file.path)) continue;
    for (const [pattern, name] of IMPURE) {
      if (pattern.test(file.text)) violations.push(`${file.path}: usa ${name}`);
    }
  }
  assert.deepEqual(violations, []);
});

test('R5: sin dependencias de runtime y con las de desarrollo fijadas', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  assert.deepEqual(Object.keys(pkg.dependencies ?? {}), []);
  assert.deepEqual(Object.keys(pkg.devDependencies ?? {}).sort(), ['@types/node', 'typescript']);
  for (const [name, version] of Object.entries(pkg.devDependencies ?? {})) {
    assert.match(version, /^\d+\.\d+\.\d+$/, `${name} tiene que estar fijado a una versión exacta`);
  }
});

test(`R6: ningún archivo de código supera ${MAX_LINES} líneas`, () => {
  const tooLong = [...SRC, ...TESTS, ...WEB_JS]
    .map((file) => ({ path: file.path, lines: file.text.split('\n').length }))
    .filter((file) => file.lines > MAX_LINES)
    .map((file) => `${file.path}: ${file.lines} líneas`);
  assert.deepEqual(tooLong, []);
});

test('R7: el front no arma HTML con strings ni ejecuta código dinámico', () => {
  const forbidden: readonly [RegExp, string][] = [
    [/\binnerHTML\b/, 'innerHTML'],
    [/\bouterHTML\b/, 'outerHTML'],
    [/\binsertAdjacentHTML\b/, 'insertAdjacentHTML'],
    [/\bdocument\.write\b/, 'document.write'],
    [/\beval\s*\(/, 'eval()'],
    [/\bnew\s+Function\s*\(/, 'new Function()'],
    [/\bfrom\s+['"]https?:/, 'import desde una URL'],
    [/\bcreateContextualFragment\b/, 'createContextualFragment'],
    [/\bsetHTMLUnsafe\b/, 'setHTMLUnsafe'],
    [/\bDOMParser\b/, 'DOMParser'],
    [/\bsrcdoc\b/, 'srcdoc'],
    // Leaflet mete estos contenidos con innerHTML: tienen que ser nodos armados con el(), nunca strings.
    [/\bhtml\s*:\s*['"`]/, 'divIcon con html en string'],
    [/\b(?:bindPopup|bindTooltip|setContent|setPopupContent|setTooltipContent)\s*\(\s*['"`]/, 'popup o tooltip con string'],
  ];
  const violations: string[] = [];
  const mjs = walk(join(ROOT, 'web'), ['vendor']).filter((file) => file.endsWith('.mjs'));
  assert.deepEqual(mjs, [], 'el front usa solo archivos .js');
  for (const file of WEB_JS) {
    for (const [pattern, name] of forbidden) {
      if (pattern.test(file.text)) violations.push(`${file.path}: usa ${name}`);
    }
  }
  assert.deepEqual(violations, []);
});

test('R8: el HTML no lleva scripts, estilos ni handlers inline, ni carga recursos de terceros', () => {
  const violations: string[] = [];
  for (const file of WEB_HTML) {
    for (const match of file.text.matchAll(/<([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>/g)) {
      const tag = (match[1] ?? '').toLowerCase();
      const attrs = match[2] ?? '';
      if (tag === 'script' && !/\bsrc\s*=/.test(attrs)) violations.push(`${file.path}: <script> inline`);
      if (tag === 'style') violations.push(`${file.path}: <style> inline`);
      if (/\son[a-z]+\s*=/i.test(attrs)) violations.push(`${file.path}: handler inline en <${tag}>`);
      if (/\sstyle\s*=/i.test(attrs)) violations.push(`${file.path}: atributo style en <${tag}>`);
      if (tag !== 'a' && /\b(?:src|href)\s*=\s*["']?(?:https?:)?\/\//i.test(attrs)) {
        violations.push(`${file.path}: <${tag}> carga un recurso de otro origen`);
      }
    }
  }
  assert.deepEqual(violations, []);
});

test('R14: cada módulo del dominio con funciones tiene tests, y no quedan funciones sin implementar', () => {
  const violations: string[] = [];
  const domainTests = SRC.filter((file) => file.path.startsWith('src/domain/') && isTestFile(file.path));
  for (const file of SRC) {
    if (isTestFile(file.path)) continue;
    if (/not implemented/.test(file.text)) violations.push(`${file.path}: tiene una función sin implementar`);
    if (!file.path.startsWith('src/domain/') || !/\bexport\s+function\b/.test(file.text)) continue;
    const base = file.path.slice(0, -'.ts'.length);
    const hasTest = domainTests.some((candidate) => candidate.path.startsWith(`${base}.`) || candidate.path.startsWith(`${base}-`));
    if (!hasTest) violations.push(`${file.path}: no tiene ningún archivo de test`);
  }
  assert.deepEqual(violations, []);
});

test('R15: ningún archivo propio lleva caracteres de control o invisibles', () => {
  // Un carácter que no se ve puede cambiar lo que el código hace sin que se note al leerlo.
  // Se prohíben las categorías Unicode de control (Cc) y de formato (Cf), salvo tabulación y saltos de
  // línea, más las letras que no dibujan nada. Los códigos van como números para que este archivo no
  // contenga lo mismo que prohíbe.
  const controlOrFormat = /[\p{Cc}\p{Cf}]/u;
  const allowed = new Set([0x09, 0x0a, 0x0d]);
  const blankLetters = new Set([0x115f, 0x1160, 0x3164, 0xffa0]);
  const isHidden = (char: string): boolean => {
    const code = char.codePointAt(0) ?? 0;
    return blankLetters.has(code) || (controlOrFormat.test(char) && !allowed.has(code));
  };
  const rootFiles = ['package.json', 'tsconfig.json', '.gitignore'].map((path) => ({
    path,
    text: readFileSync(join(ROOT, path), 'utf8'),
  }));
  const files = [...SRC, ...TESTS, ...WEB_JS, ...WEB_HTML, ...load('web', '.css', ['vendor']), ...load('web', '.svg', ['vendor']), ...load('docs', '.md'), ...rootFiles];
  const violations = files.filter((file) => [...file.text].some(isHidden)).map((file) => file.path);
  assert.deepEqual(violations, []);
});
