with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

# The mocha_setup_default is a regular double-quoted string, so we must use
# escaped \\n for newlines, not literal newlines.
old_block = '''await send({ type: "fail", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error: {
      message: normalizedError.message,
      stack: normalizedError.stack,
      expected: normalizedError.expected,
      actual: normalizedError.actual,
    }, indents: indents + 1 } });'''

new_block = '''await send({ type: "fail", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error: {\\n      message: normalizedError.message,\\n      stack: normalizedError.stack,\\n      expected: normalizedError.expected,\\n      actual: normalizedError.actual,\\n    }, indents: indents + 1 } });'''

if old_block in content:
    content = content.replace(old_block, new_block, 1)
    print('Patched with escaped newlines')
else:
    print('Old block not found')
    # Show what's actually there
    idx = content.find('error: {\\n      message:')
    if idx >= 0:
        print('Found escaped version at', idx)
    else:
        idx = content.find('error: {')
        if idx >= 0:
            print('Found error: { at', idx)
            print(repr(content[idx:idx+300]))

with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'w', encoding='utf-8') as f:
    f.write(content)
