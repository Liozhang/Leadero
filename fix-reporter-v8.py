with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

# The file has actual literal newlines at the error block (not escaped \n).
# Find and replace the corrupted block.
old = '''error: {
      message: normalizedError.message,
      stack: normalizedError.stack,
      expected: normalizedError.expected,
      actual: normalizedError.actual,
    }, indents: indents + 1 } });'''

new = '''error: {
      message: normalizedError.message,
      stack: normalizedError.stack,
      expected: normalizedError.expected,
      actual: normalizedError.actual,
    }, indents: indents + 1 } });'''

print('Searching for old block with literal newlines...')
idx = content.find(old)
if idx >= 0:
    print('Found at index', idx)
    content = content[:idx] + new + content[idx+len(old):]
    print('Replaced successfully')
else:
    print('Old block not found')
    # Try progressively shorter snippets
    for attempt in [
        'error: {\n      message: normalizedError.message',
        'error: {\n    message: normalizedError.message',
        'error: {\nmessage: normalizedError.message',
        'error: {',
    ]:
        idx = content.find(attempt)
        if idx >= 0:
            print(f'Found "{attempt[:30]}..." at {idx}')
            print('Context:', repr(content[idx:idx+200]))
            break
    else:
        print('Nothing found at all')

with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'w', encoding='utf-8') as f:
    f.write(content)
