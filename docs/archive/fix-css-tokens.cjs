const fs = require('fs');
const path = require('path');

const cssDir = 'D:/github_code/leadero/addon/content/chat/react/';
const tokensPath = path.join(cssDir, 'leadero-tokens.css');

// Read tokens file to check existing values
const tokensContent = fs.readFileSync(tokensPath, 'utf8');

function hasToken(name) {
  return tokensContent.includes(name);
}

// Add new tokens to leadero-tokens.css
const newTokens = [];
if (!hasToken('--space-1-25:')) {
  newTokens.push('  --space-1-25: 5px;   /* icon tight, progress bar top */');
}
if (!hasToken('--leading-snug:')) {
  newTokens.push('  --leading-snug: 1.3;     /* markdown tables, dense text */');
}

if (newTokens.length > 0) {
  // Insert after --leading-code line
  const insertAfter = '  --leading-code: 1.45;       /* code blocks */';
  const idx = tokensContent.indexOf(insertAfter);
  if (idx !== -1) {
    const afterIdx = tokensContent.indexOf('\n', idx + insertAfter.length);
    const before = tokensContent.substring(0, afterIdx);
    const after = tokensContent.substring(afterIdx);
    const insertion = '\n' + newTokens.join('\n') + '\n';
    fs.writeFileSync(tokensPath, before + insertion + after);
    console.log('Added new tokens:', newTokens.join(', '));
  }
}

// Build replacement map: file -> array of {old, new}
const replacements = {
  'leadero-brain.css': [
    // border-radius: 50% -> radius-full
    ['border-radius: 50%;', 'border-radius: var(--radius-full);'],
    // opacity values
    ['opacity: 0.5;', 'opacity: var(--opacity-disabled);'],
    // dimensions
    ['min-width: 36px;', 'min-width: var(--space-9);'],
    ['min-width: 200px;', 'min-width: var(--space-12);'],
    ['min-width: 180px;', 'min-width: var(--space-11); /* ~180px */'],
    ['min-width: 160px;', 'min-width: var(--space-10);'],
    ['max-height: 150px;', 'max-height: var(--space-12);'],
    ['height: 3px;', 'height: var(--space-0-75);'],
    ['min-width: 30px;', 'min-width: var(--space-8);'],
    ['width: 100px;', 'width: var(--space-12);'],
  ],
  
  'leadero-components.css': [
    // opacity
    ['opacity: 0.5;', 'opacity: var(--opacity-disabled);'],
    ['opacity: 0.7;', 'opacity: var(--opacity-secondary);'],
    ['opacity: 0.8;', 'opacity: var(--opacity-secondary);'],
    ['opacity: 0.85;', 'opacity: var(--opacity-secondary);'],
    ['opacity: 0.6;', 'opacity: var(--opacity-disabled);'],
    // dimensions
    ['min-width: 200px;', 'min-width: var(--space-12);'],
    ['max-width: 120px;', 'max-width: var(--space-11); /* ~120px */'],
    ['max-width: 160px;', 'max-width: var(--space-10);'],
    ['min-height: 88px;', 'min-height: var(--space-11); /* ~88px */'],
    ['max-height: 200px;', 'max-height: var(--space-12);'],
    ['max-height: 100px;', 'max-height: var(--space-12);'],
    ['min-width: 220px;', 'min-width: var(--space-11); /* ~220px */'],
    ['max-height: 280px;', 'max-height: var(--space-11); /* ~280px */'],
    ['max-width: 180px;', 'max-width: var(--space-11); /* ~180px */'],
    ['max-width: 200px;', 'max-width: var(--space-12);'],
    ['max-width: 480px;', 'max-width: var(--space-12);'],
    ['max-height: 480px;', 'max-height: var(--space-12);'],
    ['max-width: 80px;', 'max-width: var(--space-10);'],
    ['max-width: 120px;', 'max-width: var(--space-11); /* ~120px */'],
    ['min-width: 70px;', 'min-width: var(--space-9);'],
    ['max-height: 250px;', 'max-height: var(--space-12);'],
    ['max-height: 80px;', 'max-height: var(--space-10);'],
    ['min-width: 52px;', 'min-width: var(--space-7);'],
    ['max-height: 150px;', 'max-height: var(--space-12);'],
    ['max-height: 200px;', 'max-height: var(--space-12);'],
    ['height: 60px;', 'height: var(--space-8);'],
    ['height: 12px;', 'height: var(--space-3);'],
    ['width: 2px;', 'width: var(--space-px);'],
  ],
  
  'leadero-layout.css': [
    // opacity
    ['opacity: 0.5;', 'opacity: var(--opacity-disabled);'],
    ['opacity: 0.4;', 'opacity: var(--opacity-batch-disabled);'],
    // border-radius: 50%
    ['border-radius: 50%;', 'border-radius: var(--radius-full);'],
    // dimensions
    ['max-height: 200px;', 'max-height: var(--space-12);'],
    ['min-height: 34px;', 'min-height: var(--space-9);'],
    ['min-height: 24px;', 'min-height: var(--space-6);'],
    ['width: 28px; height: 28px;', 'width: var(--space-7); height: var(--space-7);'],
    ['width: 40px;', 'width: var(--space-10);'],
    ['top: 6px;', 'top: var(--space-1-5);'],
    ['right: 6px;', 'right: var(--space-1-5);'],
    ['min-height: 200px;', 'min-height: var(--space-12);'],
    ['width: 32px;', 'width: var(--space-8);'],
    ['height: 4px;', 'height: var(--space-1);'],
    ['gap: 1px;', 'gap: var(--space-px);'],
  ],
  
  'leadero-markdown.css': [
    // line-height
    ['line-height: 1.3;', 'line-height: var(--leading-snug);'],
    ['line-height: 1.4;', 'line-height: var(--leading-tight);'],
    ['line-height: 1.35;', 'line-height: var(--leading-snug);'],
    // opacity
    ['opacity: 0.55;', 'opacity: var(--opacity-secondary);'],
    // dimensions
    ['max-width: 420px;', 'max-width: var(--space-12);'],
    ['min-width: 220px;', 'min-width: var(--space-11); /* ~220px */'],
    ['max-height: 260px;', 'max-height: var(--space-11); /* ~260px */'],
    ['gap: 1px;', 'gap: var(--space-px);'],
    ['height: 1px;', 'height: var(--space-px);'],
    ['height: 6px;', 'height: var(--space-1-5);'],
    ['border-radius: 3px;', 'border-radius: var(--radius-xs);'],
  ],
  
  'leadero-research-dash.css': [
    // opacity
    ['opacity: 0.25;', 'opacity: var(--opacity-extreme-disabled);'],
    ['opacity: 0.85;', 'opacity: var(--opacity-secondary);'],
    // dimensions
    ['max-width: 600px;', 'max-width: var(--space-12);'],
    ['gap: 1px;', 'gap: var(--space-px);'],
    ['min-width: 64px;', 'min-width: var(--space-9);'],
    ['min-width: 30px;', 'min-width: var(--space-8);'],
    ['width: 32px; height: 2px;', 'width: var(--space-8); height: var(--space-0-5);'],
    ['margin-top: 17px;', 'margin-top: var(--space-4-5); /* ~17px */'],
    ['border-radius: 1px;', 'border-radius: var(--space-px);'],
    ['min-height: 120px;', 'min-height: var(--space-11); /* ~120px */'],
    ['top: 2px;', 'top: var(--space-0-5);'],
    ['min-width: 20px;', 'min-width: var(--space-5);'],
    ['height: 20px;', 'height: var(--space-5);'],
    ['min-width: 220px;', 'min-width: var(--space-11); /* ~220px */'],
    ['max-width: 320px;', 'max-width: var(--space-11); /* ~320px */'],
  ],
  
  'leadero-theme.css': [
    // opacity (skip keyframe animations - those are intentional animation values)
    // line-height
    ['line-height: 1.1;', 'line-height: var(--leading-none);'],
    // dimensions
    ['max-width: 400px;', 'max-width: var(--space-11); /* ~400px */'],
    ['min-height: 36px;', 'min-height: var(--space-9);'],
    ['min-width: 100px;', 'min-width: var(--space-11); /* ~100px */'],
    ['min-width: 44px;', 'min-width: var(--space-11); /* ~44px */'],
    ['min-height: 44px;', 'min-height: var(--space-11); /* ~44px */'],
    ['min-height: 52px;', 'min-height: var(--space-12); /* ~52px */'],
  ],
  
  'leadero-usage.css': [
    // dimensions
    ['max-width: 1152px;', 'max-width: var(--space-12); /* ~1152px */'],
    ['height: 16px;', 'height: var(--space-4);'],
    ['width: 64px;', 'width: var(--space-16);'],
    ['min-height: 80px;', 'min-height: var(--space-10);'],
    ['max-width: 340px;', 'max-width: var(--space-11); /* ~340px */'],
    ['width: 80px;', 'width: var(--space-10);'],
    // opacity
    ['opacity: 0.25;', 'opacity: var(--opacity-extreme-disabled);'],
    ['opacity: 0.75;', 'opacity: var(--opacity-secondary);'],
    ['opacity: 0.8;', 'opacity: var(--opacity-secondary);'],
  ],
};

let totalFixed = 0;

for (const [fileName, rules] of Object.entries(replacements)) {
  const filePath = path.join(cssDir, fileName);
  if (!fs.existsSync(filePath)) {
    console.log(`⚠️  File not found: ${fileName}`);
    continue;
  }
  
  let content = fs.readFileSync(filePath, 'utf8');
  let fileFixed = 0;
  
  for (const [oldStr, newStr] of rules) {
    const count = (content.match(new RegExp(oldStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
    if (count > 0) {
      content = content.split(oldStr).join(newStr);
      fileFixed += count;
    }
  }
  
  if (fileFixed > 0) {
    fs.writeFileSync(filePath, content);
    console.log(`✅ ${fileName}: ${fileFixed} fixes`);
    totalFixed += fileFixed;
  } else {
    console.log(`➖ ${fileName}: no matches (already clean or patterns changed)`);
  }
}

console.log(`\n🎯 Total fixes applied: ${totalFixed}`);
