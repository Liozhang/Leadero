// Extract prompt template name/desc from markdown frontmatter
const fs = require('fs');
const path = require('path');

const promptsDir = 'addon/content/prompts';
const files = fs.readdirSync(promptsDir).filter(f => f.endsWith('.md'));

console.log(`Found ${files.length} prompt templates:\n`);

files.sort().forEach(file => {
  const content = fs.readFileSync(path.join(promptsDir, file), 'utf-8');
  const frontmatterMatch = content.match(/^---\s*\n([\s\S]*?)\n---/);
  if (frontmatterMatch) {
    const frontmatter = frontmatterMatch[1];
    const idMatch = frontmatter.match(/^id:\s*(.+)$/m);
    const nameMatch = frontmatter.match(/^name:\s*(.+)$/m);
    const descMatch = frontmatter.match(/^description:\s*(.+)$/m);
    if (idMatch && nameMatch && descMatch) {
      const id = idMatch[1].trim();
      const name = nameMatch[1].trim();
      const desc = descMatch[1].trim();
      console.log(`${file} | ${id} | ${name} | ${desc.substring(0, 50)}...`);
    }
  }
});

console.log('\n=== FTL entries ===\n');
files.sort().forEach(file => {
  const content = fs.readFileSync(path.join(promptsDir, file), 'utf-8');
  const frontmatterMatch = content.match(/^---\s*\n([\s\S]*?)\n---/);
  if (frontmatterMatch) {
    const frontmatter = frontmatterMatch[1];
    const idMatch = frontmatter.match(/^id:\s*(.+)$/m);
    const nameMatch = frontmatter.match(/^name:\s*(.+)$/m);
    const descMatch = frontmatter.match(/^description:\s*(.+)$/m);
    if (idMatch && nameMatch && descMatch) {
      const id = idMatch[1].trim();
      const name = nameMatch[1].trim();
      const desc = descMatch[1].trim();
      console.log(`prompt-${id}-name = ${name}`);
      console.log(`prompt-${id}-desc = ${desc}`);
      console.log('');
    }
  }
});
