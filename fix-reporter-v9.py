with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

# The minified bundle stores mocha_setup_default as a single-line JS string
# where newlines are escaped as \\n (two chars). We must preserve that form.
old = 'error: normalizedError, indents: indents + 1 } });\\n\\n  });\\n\\n  runner.on(\\"end\\"'
new = '''error: {
      message: normalizedError.message,
      stack: normalizedError.stack,
      expected: normalizedError.expected,
      actual: normalizedError.actual,
    }, indents: indents + 1 } });\\n\\n  });\\n\\n  runner.on(\\"end\\"'''

print('Searching for old pattern...')
idx = content.find(old)
if idx >= 0:
    print('Found at index', idx)
    content = content[:idx] + new + content[idx+len(old):]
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
