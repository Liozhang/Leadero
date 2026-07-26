with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

# Patch the Reporter function inside mocha_setup_default to explicitly extract
# error properties before JSON.stringify drops them.
old_block = '''    await send({ type: "fail", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error: normalizedError, indents: indents + 1 } });'''

new_block = '''    const serializableError = {
      message: normalizedError.message,
      stack: normalizedError.stack,
      expected: normalizedError.expected,
      actual: normalizedError.actual,
    };
    await send({ type: "fail", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error: serializableError, indents: indents + 1 } });'''

if old_block in content:
    content = content.replace(old_block, new_block, 1)
    print('Patched Reporter to use serializableError')
else:
    print('Old block not found')
    # Debug
    idx = content.find('serializableError')
    if idx >= 0:
        print('serializableError already exists at', idx)
    idx = content.find('error: normalizedError')
    if idx >= 0:
        print('error: normalizedError found at', idx)
        print(repr(content[idx-50:idx+200]))

with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'w', encoding='utf-8') as f:
    f.write(content)
