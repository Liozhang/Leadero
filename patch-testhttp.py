with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

# Patch ONLY TestHttpReporter.onData case "fail" to guard against missing
# error properties. This is a safe, targeted patch.
old = '''\t\t\tcase "fail": {
\t\t\t\tlogger.fail(styleText("red", `${data.title}, ${data?.error?.message}`), logger_option);
\t\t\t\tlet expected = data.error.expected;
\t\t\t\tlet received = data.error.actual;'''

new = '''\t\t\tcase "fail": {
\t\t\t\tconst errorData = data.error || {};
\t\t\t\tconst message = errorData.message || String(data.title);
\t\t\t\tlogger.fail(styleText("red", `${data.title}, ${message}`), logger_option);
\t\t\t\tlet expected = errorData.expected;
\t\t\t\tlet received = errorData.actual;'''

if old in content:
    content = content.replace(old, new, 1)
    print('Patched TestHttpReporter.onData case "fail"')
else:
    print('Pattern not found')
    # Debug
    idx = content.find('case "fail"')
    if idx >= 0:
        print('Found case "fail" at', idx)
        print('Context:', repr(content[idx:idx+300]))

with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'w', encoding='utf-8') as f:
    f.write(content)
