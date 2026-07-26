with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

# Patch mocha_setup_default Reporter fail handler.
# The string is on one line with \n escapes.
old = '''  runner.on("fail", async function (test, error) {
    console.log("fail", test, error)

    failed++;
    let indentStr = indent();
    const str =
      indentStr +
      Mocha.reporters.Base.symbols.err +
      (Zotero.automatedTest ? "" : "\\x07") +
      " " +
      test.title +
      "\\n" +
      indentStr +
      "  " +
      error.message +
      "\\n\\n";
    dump(str);

    await send({ type: "fail", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error, indents: indents + 1 } });

  });'''

new = '''  runner.on("fail", async function (test, error) {
    console.log("fail", test, error)

    failed++;
    let indentStr = indent();
    const normalizedError = error instanceof Error ? error : new Error(typeof error === "string" ? error : JSON.stringify(error));
    const serializableError = {
      message: normalizedError.message,
      stack: normalizedError.stack,
      expected: normalizedError.expected,
      actual: normalizedError.actual,
    };
    const str =
      indentStr +
      Mocha.reporters.Base.symbols.err +
      (Zotero.automatedTest ? "" : "\\x07") +
      " " +
      test.title +
      "\\n" +
      indentStr +
      "  " +
      serializableError.message +
      "\\n\\n";
    dump(str);

    await send({ type: "fail", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error: serializableError, indents: indents + 1 } });

  });'''

print('Searching for old pattern...')
idx = content.find(old)
if idx >= 0:
    print('Found at index', idx)
    content = content[:idx] + new + content[idx+len(old):]
    print('Replaced successfully')
else:
    print('Pattern not found')
    # Debug: show what error.message looks like
    idx = content.find('error.message')
    if idx >= 0:
        print('Found error.message at', idx)
        print('Context:', repr(content[idx-100:idx+200]))

with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'w', encoding='utf-8') as f:
    f.write(content)
