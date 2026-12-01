// 把 机甲-策划 的 docs/parts_catalog.json 打包成内置兜底 src/catalog_fallback.js（fetch 失败 / file:// 时使用）
// 用法：node tools/build_catalog_fallback.mjs   （策划更新 JSON 后重跑一次即可）
import { readFileSync, writeFileSync } from 'node:fs';
const j = JSON.parse(readFileSync(new URL('../docs/parts_catalog.json', import.meta.url), 'utf8'));
writeFileSync(new URL('../src/catalog_fallback.js', import.meta.url),
  `// 自动生成：docs/parts_catalog.json v${j.version} 的内置兜底副本（${j.parts.length} 个零件）。请勿手改，改 JSON 后运行 node tools/build_catalog_fallback.mjs\nexport default ${JSON.stringify(j)};\n`);
console.log('src/catalog_fallback.js <- docs/parts_catalog.json', j.version, j.parts.length, 'parts');
