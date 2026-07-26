with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

# Patch 1: Reporter function inside mocha_setup_default string.
# This is a double-quoted string with \\n escapes.
old1 = '''await send({ type: "fail", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error, indents: indents + 1 } });'''
new1 = '''await send({ type: "fail", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error: normalizedError, indents: indents + 1 } });'''

if old1 in content:
    content = content.replace(old1, new1, 1)
    print('Patched Reporter send')
else:
    print('Reporter send pattern not found')

# Patch 2: TestHttpReporter.onData case "fail" - uses actual tabs, not spaces
old2 = '''\t\t\tcase "fail": {
\t\t\t\tlogger.fail(styleText("red", `${data.title}, ${data?.error?.message}`), logger_option);
\t\t\t\tlet expected = data.error.expected;
\t\t\t\tlet received = data.error.actual;'''

new2 = '''\t\t\tcase "fail": {
\t\t\t\tconst errorData = data.error || {};
\t\t\t\tconst message = errorData.message || String(data.title);
\t\t\t\tlogger.fail(styleText("red", `${data.title}, ${message}`), logger_option);
\t\t\t\tlet expected = errorData.expected;
\t\t\t\tlet received = errorData.actual;'''

if old2 in content:
    content = content.replace(old2, new2, 1)
    print('Patched TestHttpReporter')
else:
    print('Server pattern not found')

with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'w', encoding='utf-8') as f:
    f.write(content)
