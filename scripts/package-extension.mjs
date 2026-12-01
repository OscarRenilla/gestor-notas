import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const extDir = path.join(rootDir, 'extension');
const distDir = path.join(rootDir, 'dist');

const INCLUDE_FILES = [
  'manifest.json',
  'platforms.js',
  'background.js',
  'content.js',
  'popup.html',
  'popup.js',
  'icons/icon16.png',
  'icons/icon48.png',
  'icons/icon128.png'
];

const LOCAL_PATTERNS = new Set([
  'http://localhost/*',
  'http://127.0.0.1/*'
]);

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const compressed = zlib.deflateRawSync(data, { level: 9 });

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32BE(0x504b0304, 0); // PK\x03\x04
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0, 6); // flags
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x5421, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32BE(0x504b0102, 0); // PK\x01\x02
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32BE(0x504b0506, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function buildStoreManifest() {
  const raw = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8'));
  raw.host_permissions = (raw.host_permissions || []).filter(p => !LOCAL_PATTERNS.has(p));
  raw.content_scripts = (raw.content_scripts || []).map(cs => ({
    ...cs,
    matches: (cs.matches || []).filter(m => !LOCAL_PATTERNS.has(m))
  }));
  return Buffer.from(`${JSON.stringify(raw, null, 2)}\n`, 'utf8');
}

fs.mkdirSync(distDir, { recursive: true });

const entries = INCLUDE_FILES.map(relPath => {
  if (relPath === 'manifest.json') {
    return { name: relPath, data: buildStoreManifest() };
  }
  const fullPath = path.join(extDir, relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Falta archivo requerido para el paquete: ${relPath}`);
  }
  return { name: relPath, data: fs.readFileSync(fullPath) };
});

const manifest = JSON.parse(entries.find(e => e.name === 'manifest.json').data.toString('utf8'));
const zipName = `gestor-notas-extension-v${manifest.version}.zip`;
const outPath = path.join(distDir, zipName);
fs.writeFileSync(outPath, buildZip(entries));

console.log(`Paquete Chrome Web Store generado: ${outPath} (${entries.length} archivos)`);
