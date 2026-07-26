with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

# The string uses literal \n escape sequences (backslash-n, not newline).
# Search for the exact escaped form.
old_block = 'error: {\\n      message: normalizedError.message,\\n      stack: normalizedError.stack,\\n      expected: normalizedError.expected,\\n      actual: normalizedError.actual,\\n    }, indents: indents + 1 } });'

new_block = 'error: {\\n      message: normalizedError.message,\\n      stack: normalizedError.stack,\\n      expected: normalizedError.expected,\\n      actual: normalizedError.actual,\\n    }, indents: indents + 1 } });'

print('Searching for old_block...')
idx = content.find(old_block)
if idx >= 0:
    print('Found at index', idx)
    content = content[:idx] + new_block + content[idx+len(old_block):]
    print('Replaced (no-op since strings are identical)')
else:
    print('Old block not found')
    # Try with different spacing
    for candidate in [
        'error: {\\n      message: normalizedError.message',
        'error: {\\n    message: normalizedError.message',
        'error: {\\nmessage: normalizedError.message',
    ]:
        idx = content.find(candidate)
        if idx >= 0:
            print(f'Found candidate at {idx}: {repr(content[idx:idx+200])}')
            break

with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'w', encoding='utf-8') as f:
    f.write(content)
