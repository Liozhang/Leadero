with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

# Find the exact location
idx = content.find('error: normalizedError')
if idx < 0:
    print('error: normalizedError not found')
    exit(1)

print('Found at index', idx)
print('Context:', repr(content[idx-100:idx+200]))

# Replace just the specific line
old = 'error: normalizedError, indents: indents + 1 } });'
new = '''error: {
      message: normalizedError.message,
      stack: normalizedError.stack,
      expected: normalizedError.expected,
      actual: normalizedError.actual,
    }, indents: indents + 1 } });'''

if old in content:
    content = content.replace(old, new, 1)
    print('Replaced successfully')
else:
    print('Exact line not found, trying alternative...')
    # The issue might be escaped newlines
    old2 = 'error: normalizedError'
    if old2 in content:
        # Replace from this point to the next });
        start = idx
        end = content.find('});', start) + 3
        if end > start:
            print(f'Replacing from {start} to {end}')
            print('Old segment:', repr(content[start:end]))
            content = content[:start] + 'error: {\n      message: normalizedError.message,\n      stack: normalizedError.stack,\n      expected: normalizedError.expected,\n      actual: normalizedError.actual,\n    }' + content[end:]
            print('Replaced with alternative method')
        else:
            print('Could not find closing });')
    else:
        print('error: normalizedError not found for alternative either')

with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'w', encoding='utf-8') as f:
    f.write(content)
