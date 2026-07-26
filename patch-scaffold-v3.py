import re

with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

# Find mocha_setup_default and patch the fail handler.
# We operate on the outer file content, not inside the string, so escaping
# differences don't matter.

# 1) Patch Reporter: replace `error,` with `error: normalizedError,`
#    inside the fail handler's await send(...).
old_reporter_send = 'await send({ type: "fail", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error, indents: indents + 1 } });'
new_reporter_send = '''await send({ type: "fail", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error: normalizedError, indents: indents + 1 } });'''

if old_reporter_send in content:
    content = content.replace(old_reporter_send, new_reporter_send, 1)
    print('Patched Reporter send')
else:
    print('Reporter send pattern not found')
    # Try with escaped quotes
    old_escaped = 'await send({ type: \\"fail\\", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error, indents: indents + 1 } });'
    if old_escaped in content:
        content = content.replace(old_escaped, new_reporter_send, 1)
        print('Patched Reporter send (escaped quotes)')
    else:
        print('Escaped quotes pattern not found either')

# 2) Patch TestHttpReporter.onData case "fail"
old_server = '''\t\t\tcase "fail": {
\t\t\t\tlogger.fail(styleText("red", `${data.title}, ${data?.error?.message}`), logger_option);
\t\t\t\tlet expected = data.error.expected;
\t\t\t\tlet received = data.error.actual;'''

new_server = '''\t\t\tcase "fail": {
\t\t\t\tconst errorData = data.error || {};
\t\t\t\tconst message = errorData.message || String(data.title);
\t\t\t\tlogger.fail(styleText("red", `${data.title}, ${message}`), logger_option);
\t\t\t\tlet expected = errorData.expected;
\t\t\t\tlet received = errorData.actual;'''

if old_server in content:
    content = content.replace(old_server, new_server, 1)
    print('Patched TestHttpReporter')
else:
    print('Server pattern not found')

with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'w', encoding='utf-8') as f:
    f.write(content)
