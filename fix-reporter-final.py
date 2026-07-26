with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

# The mocha_setup_default string uses \\n escape sequences (two characters:
# backslash + n), not literal newlines. We must match that exact form.
# Build the search/replace strings with escaped backslash-n.
search = 'await send({ type: "fail", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error: normalizedError, indents: indents + 1 } });'

replace = '''await send({ type: "fail", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error: {\\n      message: normalizedError.message,\\n      stack: normalizedError.stack,\\n      expected: normalizedError.expected,\\n      actual: normalizedError.actual,\\n    }, indents: indents + 1 } });'''

print('Searching for pattern...')
idx = content.find(search)
if idx >= 0:
    print('Found at index', idx)
    content = content[:idx] + replace + content[idx+len(search):]
    print('Replaced successfully')
else:
    print('Pattern not found')
    # Debug: show what's around 'error: normalizedError'
    idx = content.find('error: normalizedError')
    if idx >= 0:
        print('Found error: normalizedError at', idx)
        print('Context:', repr(content[idx-50:idx+200]))

with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'w', encoding='utf-8') as f:
    f.write(content)
