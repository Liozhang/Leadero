import pathlib
import json

FILE = pathlib.Path('D:/github_code/leadero/node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs')

text = FILE.read_text(encoding='utf-8')

# --- 1. Patch runner.on(\"fail\" block inside mocha_setup_default ---
old_start = text.find('runner.on(\\"fail\\"')
if old_start == -1:
    raise SystemExit('runner.on fail block not found')

old_end = text.find('  });', old_start)
if old_end == -1:
    raise SystemExit('runner.on fail block end not found')
old_end += len('  });')

old_block = text[old_start:old_end]
print('Old fail block length:', len(old_block))

new_block = (
    'runner.on(\\"fail\\", async function (test, error) {\\n'
    '    console.log(\\"fail\\", test, error)\\n\\n'
    '    failed++;\\n'
    '    let indentStr = indent();\\n'
    '    // Normalize non-Error throws (strings, numbers, etc.) so downstream\\n'
    '    // reporters always see an object with .message/.stack/.expected/.actual.\\n'
    '    const normalizedError = error instanceof Error ? error : new Error(typeof error === \\"string\\" ? error : JSON.stringify(error));\\n'
    '    const str =\\n'
    '      indentStr +\\n'
    '      Mocha.reporters.Base.symbols.err +\\n'
    '      (Zotero.automatedTest ? \\"\\" : \\"\\\\x07\\") +\\n'
    '      \\" \\" +\\n'
    '      test.title +\\n'
    '      \\"\\\\n\\" +\\n'
    '      indentStr +\\n'
    '      \\"  \\" +\\n'
    '      normalizedError.message +\\n'
    '      \\"\\\\n\\\\n\\";\\n'
    '    dump(str);\\n\\n'
    '    await send({ type: \\"fail\\", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error: normalizedError, indents: indents + 1 } });\\n\\n'
    '  });'
)

if old_block not in text:
    raise SystemExit('Old runner.on fail block not found in text')
text = text.replace(old_block, new_block)
print('Replaced runner.on fail block')

# --- 2. Patch TestHttpReporter.onData case \"fail\" ---
case_start = text.find('case \"fail\":')
if case_start == -1:
    raise SystemExit('case fail start not found')

# Find the break; and closing } that ends this case block
# Pattern: break;\n\t\t\t\t}
case_end = text.find('break;\n\t\t\t\t}', case_start)
if case_end == -1:
    # Try with literal tabs
    case_end = text.find('break;\n\t\t\t}', case_start)
    if case_end == -1:
        raise SystemExit('case fail end not found')
    case_end += len('break;\n\t\t\t}')
else:
    case_end += len('break;\n\t\t\t\t}')

old_case = text[case_start:case_end]
print('Old case block length:', len(old_case))
print('Old case block repr:', repr(old_case[:100]))

new_case = (
    'case \"fail\": {\\n'
    '\\t\\t\\t\\tconst errorData = data.error || {};\\n'
    '\\t\\t\\t\\tconst message = errorData.message || String(data.title);\\n'
    '\\t\\t\\t\\tlogger.fail(styleText(\\"red\\", `${data.title}, ${message}`), logger_option);\\n'
    '\\t\\t\\t\\tlet expected = errorData.expected;\\n'
    '\\t\\t\\t\\tlet received = errorData.actual;\\n'
    '\\t\\t\\t\\tfunction formatOutput(obj, indent) {\\n'
    '\\t\\t\\t\\t\\tconst lines = JSON.stringify(obj, null, 2).split(\\"\\\\n\\");\\n'
    '\\t\\t\\t\\t\\treturn `${lines[0]}\\\\n${lines.slice(1).map((line) => \\"  \\".repeat(indent) + line).join(\\"\\\\n\\")}`;\\n'
    '\\t\\t\\t\\t}\\n'
    '\\t\\t\\t\\tif (expected && typeof expected === \\"object\\") expected = formatOutput(expected, data.indents + 1);\\n'
    '\\t\\t\\t\\tif (received && typeof received === \\"object\\") received = formatOutput(received, data.indents + 1);\\n'
    '\\t\\t\\t\\tlogger.log(`Expected: ${styleText(\\"green\\", String(expected))}`, { space: data.indents + .5 });\\n'
    '\\t\\t\\t\\tlogger.log(`Received: ${styleText(\\"red\\", String(received))}`, { space: data.indents + .5 });\\n'
    '\\t\\t\\t\\tbreak;\\n'
    '\\t\\t\\t}'
)

if old_case not in text:
    raise SystemExit('Old case block not found in text')
text = text.replace(old_case, new_case)
print('Replaced case fail block')

FILE.write_text(text, encoding='utf-8')

# --- 3. Verify on disk ---
text = FILE.read_text(encoding='utf-8')
assert 'normalizedError' in text, 'normalizedError missing after patch'
assert 'errorData' in text, 'errorData missing after patch'
print('Verification: normalizedError and errorData found in', FILE)

# --- 4. Extract patched mocha_setup_default and copy to .scaffold ---
start_marker = 'var mocha_setup_default = "'
str_start = text.find(start_marker)
if str_start == -1:
    raise SystemExit('mocha_setup_default marker not found')
str_start += len(start_marker)

# The string ends at the first occurrence of '";' after the start
end_idx = text.find('";', str_start)
if end_idx == -1:
    raise SystemExit('mocha_setup_default end not found')

raw = text[str_start:end_idx]
# Decode the JS string literal into actual content
js_content = json.loads('"' + raw + '"')

dst = pathlib.Path('D:/github_code/leadero/.scaffold/test/resource/content/mocha-setup.js')
dst.parent.mkdir(parents=True, exist_ok=True)
dst.write_text(js_content, encoding='utf-8')
print('Wrote patched mocha-setup.js to', dst)
