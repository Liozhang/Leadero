with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

# Patch 1: Reporter function in mocha_setup_default - explicitly extract error properties
old_reporter_fail = '''  runner.on("fail", async function (test, error) {
    console.log("fail", test, error)

    failed++;
    let indentStr = indent();
    // Normalize non-Error throws (strings, numbers, etc.) so downstream
    // reporters always see an object with .message/.stack/.expected/.actual.
    const normalizedError = error instanceof Error ? error : new Error(typeof error === "string" ? error : JSON.stringify(error));
    const str =
      indentStr +
      Mocha.reporters.Base.symbols.err +
      (Zotero.automatedTest ? "" : "\\x07") +
      " " +
      test.title +
      "\\n" +
      indentStr +
      "  " +
      normalizedError.message +
      "\\n\\n";
    dump(str);

    await send({ type: "fail", data: { title: test.title, fulltest: test.fullTitle(), duration: test.duration, error: normalizedError, indents: indents + 1 } });

  });'''

new_reporter_fail = '''  runner.on("fail", async function (test, error) {
    console.log("fail", test, error)

    failed++;
    let indentStr = indent();
    // Normalize and explicitly extract error properties because JSON.stringify
    // drops non-enumerable Error properties (.message, .stack, .expected, .actual).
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

if old_reporter_fail in content:
    content = content.replace(old_reporter_fail, new_reporter_fail, 1)
    print('Patched Reporter function')
else:
    print('Reporter pattern not found, trying alternative...')
    # Try to find and show what's there
    idx = content.find('runner.on("fail"')
    if idx >= 0:
        print('Found runner.on(fail at index', idx)
        print(repr(content[idx:idx+300]))
    else:
        print('runner.on("fail" not found')

with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'w', encoding='utf-8') as f:
    f.write(content)
