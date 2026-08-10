const fs = require('fs');
const path = require('path');

const indexPath = path.join(__dirname, '..', '.scaffold', 'test', 'resource', 'content', 'index.xhtml');

function patchIndexXhtml() {
  let html = fs.readFileSync(indexPath, 'utf8');
  
  // Check if already patched
  if (html.includes('serializableError')) {
    console.log('[patch-test-reporter] index.xhtml already patched');
    return;
  }
  
  // Patch the fail handler
  const oldBlock = `    await send({ type: "fail", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error, indents: indents + 1 } });`;
  const newBlock = `    const serializableError = {
      message: error.message,
      stack: error.stack,
      expected: error.expected,
      actual: error.actual,
    };
    await send({ type: "fail", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error: serializableError, indents: indents + 1 } });`;
  
  if (html.includes(oldBlock)) {
    html = html.replace(oldBlock, newBlock);
    fs.writeFileSync(indexPath, html);
    console.log('[patch-test-reporter] Patched index.xhtml successfully');
  } else {
    console.log('[patch-test-reporter] Could not find patch target');
    console.log('[patch-test-reporter] Looking for alternative pattern...');
    
    // Try to find any fail handler
    const failIdx = html.indexOf('await send({ type: "fail"');
    if (failIdx >= 0) {
      console.log('[patch-test-reporter] Found fail handler at index', failIdx);
      console.log('[patch-test-reporter] Context:', html.substring(failIdx - 50, failIdx + 300));
    } else {
      console.log('[patch-test-reporter] No fail handler found');
    }
  }
}

patchIndexXhtml();
