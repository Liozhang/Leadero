const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '..', 'node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs');
let content = fs.readFileSync(filePath, 'utf8');

// The old pattern in the raw JS source file uses \" for quotes inside the string literal
const oldPattern = 'await send({ type: \\"fail\\", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error, indents: indents + 1 } });';

// The replacement must also use \" for quotes and \\n for newlines
// because it's being inserted into a double-quoted JS string literal
const newPattern = 'const serializableError = {\\n      message: error.message,\\n      stack: error.stack,\\n      expected: error.expected,\\n      actual: error.actual,\\n    };\\n    await send({ type: \\"fail\\", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error: serializableError, indents: indents + 1 } });';

if (!content.includes(oldPattern)) {
  console.error('Could not find old pattern in scaffold bundle');
  console.error('Looking for alternatives...');
  
  // Try unescaped
  const altPattern = 'await send({ type: "fail", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error, indents: indents + 1 } });';
  if (content.includes(altPattern)) {
    console.log('Found unescaped pattern');
    content = content.replace(altPattern, newPattern);
  } else {
    // Find context
    const failIdx = content.indexOf('type: "fail"');
    if (failIdx >= 0) {
      console.log('Found "fail" at index', failIdx);
      console.log('Context:', content.substring(failIdx - 20, failIdx + 200));
    } else {
      console.log('Could not find any fail pattern');
    }
    process.exit(1);
  }
} else {
  content = content.replace(oldPattern, newPattern);
}

fs.writeFileSync(filePath, content);
console.log('Successfully patched mocha_setup_default in scaffold bundle');
