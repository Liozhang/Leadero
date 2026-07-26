import pathlib
import codecs

FILE = pathlib.Path('D:/github_code/leadero/node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs')

text = FILE.read_text(encoding='utf-8')

# Verify patches
assert 'normalizedError' in text, 'normalizedError missing after patch'
assert 'errorData' in text, 'errorData missing after patch'
print('Verification: normalizedError and errorData found in', FILE)

# Extract mocha_setup_default string literal robustly
marker = 'var mocha_setup_default = "'
idx = text.find(marker)
if idx == -1:
    raise SystemExit('mocha_setup_default marker not found')

open_quote = idx + len(marker) - 1
str_start = open_quote + 1

# Find closing quote, skipping escaped chars
i = str_start
while i < len(text):
    if text[i] == '\\':
        i += 2
        continue
    if text[i] == '"':
        break
    i += 1
else:
    raise SystemExit('mocha_setup_default closing quote not found')

raw = text[str_start:i]
print('Extracted raw string length:', len(raw))

# Decode JS string literal escapes into actual content
js_content = codecs.decode(raw, 'unicode_escape')
print('Decoded JS content length:', len(js_content))

dst = pathlib.Path('D:/github_code/leadero/.scaffold/test/resource/content/mocha-setup.js')
dst.parent.mkdir(parents=True, exist_ok=True)
dst.write_text(js_content, encoding='utf-8')
print('Wrote patched mocha-setup.js to', dst)

# Final verification
assert 'normalizedError' in dst.read_text(encoding='utf-8'), 'normalizedError missing in mocha-setup.js'
assert 'errorData' not in dst.read_text(encoding='utf-8'), 'errorData unexpectedly in mocha-setup.js (it belongs to http-reporter)'
print('Final verification passed')
