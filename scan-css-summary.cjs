const fs = require('fs');
const path = require('path');

const cssDir = 'D:/github_code/leadero/addon/content/chat/react/';
const files = fs.readdirSync(cssDir).filter(f => f.endsWith('.css'));

// Comprehensive patterns including font-weight, line-height, opacity, all border-radius forms, and all dimension properties
const patterns = [
  { name: 'font-weight', regex: /(^|[^-a-zA-Z0-9_])font-weight:\s*[0-9]+/g },
  { name: 'line-height', regex: /(^|[^-a-zA-Z0-9_])line-height:\s*[0-9]*\.?[0-9]+/g },
  { name: 'opacity', regex: /(^|[^-a-zA-Z0-9_])opacity:\s*0\.[0-9]+/g },
  { name: 'border-radius-px', regex: /(^|[^-a-zA-Z0-9_])border-radius:\s*[0-9]+px/g },
  { name: 'border-radius-pct', regex: /(^|[^-a-zA-Z0-9_])border-radius:\s*[0-9]+%/g },
  { name: 'width-px', regex: /(^|[^-a-zA-Z0-9_])width:\s*[0-9]+px/g },
  { name: 'height-px', regex: /(^|[^-a-zA-Z0-9_])height:\s*[0-9]+px/g },
  { name: 'min-width-px', regex: /(^|[^-a-zA-Z0-9_])min-width:\s*[0-9]+px/g },
  { name: 'max-width-px', regex: /(^|[^-a-zA-Z0-9_])max-width:\s*[0-9]+px/g },
  { name: 'min-height-px', regex: /(^|[^-a-zA-Z0-9_])min-height:\s*[0-9]+px/g },
  { name: 'max-height-px', regex: /(^|[^-a-zA-Z0-9_])max-height:\s*[0-9]+px/g },
  { name: 'padding-px', regex: /(^|[^-a-zA-Z0-9_])padding:\s*[0-9]+px/g },
  { name: 'margin-px', regex: /(^|[^-a-zA-Z0-9_])margin:\s*[0-9]+px/g },
  { name: 'gap-px', regex: /(^|[^-a-zA-Z0-9_])gap:\s*[0-9]+px/g },
  { name: 'top-px', regex: /(^|[^-a-zA-Z0-9_])top:\s*[0-9]+px/g },
  { name: 'right-px', regex: /(^|[^-a-zA-Z0-9_])right:\s*[0-9]+px/g },
  { name: 'bottom-px', regex: /(^|[^-a-zA-Z0-9_])bottom:\s*[0-9]+px/g },
  { name: 'left-px', regex: /(^|[^-a-zA-Z0-9_])left:\s*[0-9]+px/g },
];

const summary = {};

for (const file of files.sort()) {
  const filePath = path.join(cssDir, file);
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split('\n');
  
  const fileIssues = [];
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('/*') || line.includes('@media') || line.includes('var(')) continue;
    
    for (const pattern of patterns) {
      let match;
      while ((match = pattern.regex.exec(line)) !== null) {
        fileIssues.push({
          line: i + 1,
          type: pattern.name,
          text: line.trim().substring(0, 120)
        });
      }
    }
  }
  
  if (fileIssues.length > 0) {
    summary[file] = fileIssues;
  }
}

// Print summary
console.log('=== CSS Hardcoded Value Summary ===\n');
for (const [file, issues] of Object.entries(summary)) {
  const typeCounts = {};
  for (const issue of issues) {
    typeCounts[issue.type] = (typeCounts[issue.type] || 0) + 1;
  }
  console.log(`📄 ${file}: ${issues.length} issues`);
  for (const [type, count] of Object.entries(typeCounts)) {
    console.log(`    ${type}: ${count}`);
  }
}

console.log('\n=== Total Issues ===');
let total = 0;
for (const issues of Object.values(summary)) total += issues.length;
console.log(`Total: ${total} hardcoded values across ${Object.keys(summary).length} files`);
