/**
 * Asset Optimization & Sprite Sheet Generation Script
 * 
 * 1. Reads all raw images in public/assets/raw recursively.
 * 2. Converts each image to optimized WebP format and outputs to public/assets/optimized,
 *    preserving original directory structure.
 * 3. Combines all token images into a single CSS sprite sheet (tokens-sprite.webp + tokens-sprite.png),
 *    and generates a complete CSS stylesheet (tokens-sprite.css) and JSON metadata (tokens-sprite.json).
 */

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ROOT_DIR = path.resolve(__dirname, '..');
const RAW_DIR = path.join(ROOT_DIR, 'public', 'assets', 'raw');
const OPTIMIZED_DIR = path.join(ROOT_DIR, 'public', 'assets', 'optimized');

// Supported image extensions
const VALID_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.tiff', '.webp', '.gif']);

/**
 * Recursively scans a directory for image files.
 */
function scanImages(dir) {
  let results = [];
  if (!fs.existsSync(dir)) return results;

  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results = results.concat(scanImages(fullPath));
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (VALID_EXTENSIONS.has(ext)) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

/**
 * Formats bytes into human-readable string.
 */
function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(2)} ${sizes[i]}`;
}

/**
 * Converts camelCase to kebab-case.
 */
function toKebabCase(str) {
  return str.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

/**
 * Main optimization runner.
 */
async function runOptimization() {
  console.log('='.repeat(60));
  console.log('🎨 Pokémon Arena! Asset Optimization & Sprite Sheet Generator');
  console.log('='.repeat(60));
  console.log(`Source directory:      ${RAW_DIR}`);
  console.log(`Destination directory: ${OPTIMIZED_DIR}`);
  console.log('');

  const startTime = Date.now();

  // Step 1: Discover all raw images
  const allImages = scanImages(RAW_DIR);
  console.log(`🔍 Found ${allImages.length} raw images across subdirectories.`);

  if (allImages.length === 0) {
    console.error('❌ No images found in raw directory. Exiting.');
    return;
  }

  let totalRawBytes = 0;
  let totalOptimizedBytes = 0;
  let processedCount = 0;

  // Step 2: Convert all images to optimized WebP
  console.log('\n⚙️  Converting and optimizing images to WebP format...');

  for (const srcPath of allImages) {
    const relativePath = path.relative(RAW_DIR, srcPath);
    const parsed = path.parse(relativePath);
    const targetDir = path.join(OPTIMIZED_DIR, parsed.dir);
    const targetFile = path.join(targetDir, `${parsed.name}.webp`);

    fs.mkdirSync(targetDir, { recursive: true });

    const rawStats = fs.statSync(srcPath);
    totalRawBytes += rawStats.size;

    // Animated GIFs (Pokémon sprites) are copied unchanged: converting them would drop the animation
    if (parsed.ext.toLowerCase() === '.gif') {
      const gifTarget = path.join(targetDir, parsed.base);
      fs.copyFileSync(srcPath, gifTarget);
      totalOptimizedBytes += fs.statSync(gifTarget).size;
      processedCount++;
      continue;
    }

    // Convert with sharp
    // Quality 82 with effort 6 provides exceptional visual quality and massive compression
    await sharp(srcPath)
      .webp({
        quality: 82,
        effort: 6,
        alphaQuality: 90
      })
      .toFile(targetFile);

    const optStats = fs.statSync(targetFile);
    totalOptimizedBytes += optStats.size;
    processedCount++;

    const reduction = ((1 - optStats.size / rawStats.size) * 100).toFixed(1);
    if (processedCount % 20 === 0 || processedCount === allImages.length) {
      console.log(`  ✓ [${processedCount}/${allImages.length}] Processed ${parsed.name}.webp (-${reduction}%)`);
    }
  }

  const totalSaved = totalRawBytes - totalOptimizedBytes;
  const overallReduction = ((totalSaved / totalRawBytes) * 100).toFixed(1);

  console.log('\n📊 Conversion Summary:');
  console.log(`  • Total images converted: ${processedCount}`);
  console.log(`  • Raw total size:         ${formatBytes(totalRawBytes)}`);
  console.log(`  • Optimized total size:   ${formatBytes(totalOptimizedBytes)}`);
  console.log(`  • Storage saved:          ${formatBytes(totalSaved)} (${overallReduction}% reduction)`);

  // Step 3: Combine Token Images into a single CSS Sprite Sheet
  console.log('\n🧩 Generating Token Sprite Sheet...');
  const tokensRawDir = path.join(RAW_DIR, 'tokens');

  if (fs.existsSync(tokensRawDir)) {
    const tokenFiles = fs.readdirSync(tokensRawDir)
      .filter(f => VALID_EXTENSIONS.has(path.extname(f).toLowerCase()))
      .sort();

    console.log(`  Found ${tokenFiles.length} tokens to combine.`);

    if (tokenFiles.length > 0) {
      // Analyze token dimensions
      const tokenMetas = [];
      for (const file of tokenFiles) {
        const filePath = path.join(tokensRawDir, file);
        const meta = await sharp(filePath).metadata();
        const baseName = path.parse(file).name;
        tokenMetas.push({
          file,
          baseName,
          filePath,
          width: meta.width,
          height: meta.height
        });
      }

      // We'll layout tokens in a 4-column grid (4x4 for 16 tokens)
      const spriteWidth = tokenMetas[0].width;
      const spriteHeight = tokenMetas[0].height;
      const columns = 4;
      const rows = Math.ceil(tokenMetas.length / columns);
      const sheetWidth = columns * spriteWidth;
      const sheetHeight = rows * spriteHeight;

      console.log(`  Sprite dimensions: ${spriteWidth}x${spriteHeight} px each`);
      console.log(`  Sheet dimensions:  ${sheetWidth}x${sheetHeight} px (${columns} cols × ${rows} rows)`);

      const compositeItems = [];
      const spriteData = {
        meta: {
          imageWebp: 'tokens-sprite.webp',
          imagePng: 'tokens-sprite.png',
          totalTokens: tokenMetas.length,
          sheetWidth,
          sheetHeight,
          tokenWidth: spriteWidth,
          tokenHeight: spriteHeight,
          columns,
          rows
        },
        tokens: {}
      };

      for (let i = 0; i < tokenMetas.length; i++) {
        const token = tokenMetas[i];
        const col = i % columns;
        const row = Math.floor(i / columns);
        const x = col * spriteWidth;
        const y = row * spriteHeight;

        compositeItems.push({
          input: token.filePath,
          left: x,
          top: y
        });

        spriteData.tokens[token.baseName] = {
          name: token.baseName,
          x,
          y,
          width: spriteWidth,
          height: spriteHeight,
          cssClassCamel: `token-${token.baseName}`,
          cssClassKebab: `token-${toKebabCase(token.baseName)}`
        };
      }

      // Create transparent canvas
      const spriteCanvas = sharp({
        create: {
          width: sheetWidth,
          height: sheetHeight,
          channels: 4,
          background: { r: 0, g: 0, b: 0, alpha: 0 }
        }
      });

      const tokensOptimizedDir = path.join(OPTIMIZED_DIR, 'tokens');
      fs.mkdirSync(tokensOptimizedDir, { recursive: true });

      const spriteWebpPath = path.join(tokensOptimizedDir, 'tokens-sprite.webp');
      const spritePngPath = path.join(tokensOptimizedDir, 'tokens-sprite.png');

      // Export WebP sprite sheet
      await sharp({
        create: {
          width: sheetWidth,
          height: sheetHeight,
          channels: 4,
          background: { r: 0, g: 0, b: 0, alpha: 0 }
        }
      })
      .composite(compositeItems)
      .webp({ quality: 90, effort: 6 })
      .toFile(spriteWebpPath);

      // Export PNG sprite sheet as fallback
      await sharp({
        create: {
          width: sheetWidth,
          height: sheetHeight,
          channels: 4,
          background: { r: 0, g: 0, b: 0, alpha: 0 }
        }
      })
      .composite(compositeItems)
      .png({ compressionLevel: 9 })
      .toFile(spritePngPath);

      const webpSpriteSize = fs.statSync(spriteWebpPath).size;
      const pngSpriteSize = fs.statSync(spritePngPath).size;
      console.log(`  ✓ Generated WebP sprite sheet: ${formatBytes(webpSpriteSize)} -> tokens-sprite.webp`);
      console.log(`  ✓ Generated PNG sprite sheet:  ${formatBytes(pngSpriteSize)} -> tokens-sprite.png`);

      // Write JSON metadata
      const jsonPath = path.join(tokensOptimizedDir, 'tokens-sprite.json');
      fs.writeFileSync(jsonPath, JSON.stringify(spriteData, null, 2), 'utf-8');
      console.log(`  ✓ Generated sprite metadata JSON -> tokens-sprite.json`);

      // Generate CSS stylesheet
      let cssContent = `/**
 * Pokémon Arena! Token CSS Sprite Sheet
 * Auto-generated by scripts/optimizeAssets.js
 * Total Sprites: ${tokenMetas.length} (${columns} columns x ${rows} rows)
 * Sheet Size: ${sheetWidth}px x ${sheetHeight}px
 */

:root {
  --token-sheet-width: ${sheetWidth}px;
  --token-sheet-height: ${sheetHeight}px;
  --token-base-size: ${spriteWidth}px;
}

/* Base Sprite Class */
.token-sprite {
  display: inline-block;
  vertical-align: middle;
  width: ${spriteWidth}px;
  height: ${spriteHeight}px;
  background-image: url('./tokens-sprite.webp');
  background-repeat: no-repeat;
  background-size: ${sheetWidth}px ${sheetHeight}px;
  image-rendering: auto;
}

/* PNG Fallback for older browsers (if no-webp class applied) */
.no-webp .token-sprite {
  background-image: url('./tokens-sprite.png');
}

/* Scaled Convenience Modifiers */
.token-sprite.token-sm {
  width: 32px;
  height: 32px;
  background-size: calc(${sheetWidth}px * (32 / ${spriteWidth})) calc(${sheetHeight}px * (32 / ${spriteHeight}));
}

.token-sprite.token-md {
  width: 48px;
  height: 48px;
  background-size: calc(${sheetWidth}px * (48 / ${spriteWidth})) calc(${sheetHeight}px * (48 / ${spriteHeight}));
}

.token-sprite.token-lg {
  width: 64px;
  height: 64px;
  background-size: calc(${sheetWidth}px * (64 / ${spriteWidth})) calc(${sheetHeight}px * (64 / ${spriteHeight}));
}

.token-sprite.token-xl {
  width: 96px;
  height: 96px;
  background-size: calc(${sheetWidth}px * (96 / ${spriteWidth})) calc(${sheetHeight}px * (96 / ${spriteHeight}));
}

/* Individual Token Positions (both camelCase and kebab-case classes supported) */
`;

      for (const [key, item] of Object.entries(spriteData.tokens)) {
        const posX = item.x === 0 ? '0' : `-${item.x}px`;
        const posY = item.y === 0 ? '0' : `-${item.y}px`;

        cssContent += `
/* ${item.name} */
.token-sprite.${item.cssClassCamel},
.token-sprite.${item.cssClassKebab},
.${item.cssClassCamel},
.${item.cssClassKebab} {
  background-position: ${posX} ${posY};
}
`;
      }

      // Add dynamic scaling calculation using CSS variables
      cssContent += `
/* Responsive / Scaled via CSS Variables */
.token-sprite[style*="--scale"] {
  width: calc(${spriteWidth}px * var(--scale, 1));
  height: calc(${spriteHeight}px * var(--scale, 1));
  background-size: calc(${sheetWidth}px * var(--scale, 1)) calc(${sheetHeight}px * var(--scale, 1));
}
`;

      const cssPath = path.join(tokensOptimizedDir, 'tokens-sprite.css');
      fs.writeFileSync(cssPath, cssContent, 'utf-8');
      console.log(`  ✓ Generated CSS sprite sheet stylesheet -> tokens-sprite.css`);

      // Generate an interactive HTML preview file to verify visual layout
      const htmlPreview = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Pokémon Arena! Token Sprite Sheet Preview</title>
  <link rel="stylesheet" href="./tokens-sprite.css">
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #1e1e2f;
      color: #f0f0f5;
      padding: 2rem;
      margin: 0;
    }
    h1 { color: #f59e0b; margin-bottom: 0.5rem; }
    p.subtitle { color: #94a3b8; margin-top: 0; margin-bottom: 2rem; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
      gap: 1.5rem;
    }
    .token-card {
      background: #2a2a3f;
      border: 1px solid #3d3d5c;
      border-radius: 12px;
      padding: 1rem;
      text-align: center;
      transition: transform 0.2s, box-shadow 0.2s;
    }
    .token-card:hover {
      transform: translateY(-4px);
      box-shadow: 0 8px 20px rgba(0,0,0,0.4);
      border-color: #f59e0b;
    }
    .token-card .name {
      font-size: 0.9rem;
      font-weight: 600;
      color: #e2e8f0;
      margin-top: 0.75rem;
    }
    .token-card .classes {
      font-size: 0.75rem;
      font-family: monospace;
      color: #38bdf8;
      margin-top: 0.25rem;
    }
    .preview-box {
      display: flex;
      justify-content: center;
      align-items: center;
      height: 100px;
    }
    .sizes-section {
      margin-top: 3rem;
      background: #2a2a3f;
      padding: 1.5rem;
      border-radius: 12px;
      border: 1px solid #3d3d5c;
    }
    .sizes-demo {
      display: flex;
      align-items: center;
      gap: 2rem;
      margin-top: 1rem;
    }
  </style>
</head>
<body>
  <h1>Pokémon Arena! Token Spritesheet Preview</h1>
  <p class="subtitle">Generated from ${tokenMetas.length} individual tokens into a single WebP sprite sheet.</p>

  <div class="grid">
${tokenMetas.map(t => `    <div class="token-card">
      <div class="preview-box">
        <span class="token-sprite ${spriteData.tokens[t.baseName].cssClassCamel} token-lg"></span>
      </div>
      <div class="name">${t.baseName}</div>
      <div class="classes">.${spriteData.tokens[t.baseName].cssClassCamel}</div>
    </div>`).join('\n')}
  </div>

  <div class="sizes-section">
    <h2>Preset Sizing Classes (using .token-sm, .token-md, .token-lg, .token-xl)</h2>
    <div class="sizes-demo">
      <div><span class="token-sprite token-apBoost token-sm"></span><br><small>32px (.token-sm)</small></div>
      <div><span class="token-sprite token-apBoost token-md"></span><br><small>48px (.token-md)</small></div>
      <div><span class="token-sprite token-apBoost token-lg"></span><br><small>64px (.token-lg)</small></div>
      <div><span class="token-sprite token-apBoost token-xl"></span><br><small>96px (.token-xl)</small></div>
    </div>
  </div>
</body>
</html>`;
      const previewPath = path.join(tokensOptimizedDir, 'sprite-preview.html');
      fs.writeFileSync(previewPath, htmlPreview, 'utf-8');
      console.log(`  ✓ Generated HTML sprite preview -> sprite-preview.html`);
    }
  }

  const duration = ((Date.now() - startTime) / 1000).toFixed(2);
  console.log('\n' + '='.repeat(60));
  console.log(`✨ All tasks completed successfully in ${duration}s!`);
  console.log('='.repeat(60));
}

// Execute if run directly
if (require.main === module) {
  runOptimization().catch(err => {
    console.error('Fatal error during optimization:', err);
    process.exit(1);
  });
}

module.exports = { runOptimization };
