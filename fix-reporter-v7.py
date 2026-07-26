with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

# Find the exact fail handler block with proper escaping
# The file contains literal \n (backslash-n) not actual newlines
old_block = 'await send({ type: "fail", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error: {\\n      message: normalizedError.message,\\n      stack: normalizedError.stack,\\n      expected: normalizedError.expected,\\n      actual: normalizedError.actual,\\n    }, indents: indents + 1 } });'

print('Searching for old_block...')
idx = content.find(old_block)
if idx >= 0:
    print('Found at index', idx)
    # Show context
    print('Context:', repr(content[idx-50:idx+len(old_block)+50]))
else:
    print('Old block not found')
    # Try shorter search
    short = 'error: {\\n      message: normalizedError.message'
    idx = content.find(short)
    if idx >= 0:
        print('Found short at', idx)
        print('Context:', repr(content[idx-100:idx+300]))
    else:
        print('Short not found either')
        # Show what error: looks like
        idx = content.find('error: {')
        if idx >= 0:
            print('Found error: { at', idx)
            print(repr(content[idx:idx+200]))
