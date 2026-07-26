with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

# 1) Patch Reporter function inside mocha_setup_default.
#    The string is a single-line JS template with \\n escapes, so we must
#    keep everything on one line and use escaped newlines.
old_reporter = '''runner.on("fail", async function (test, error) {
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

new_reporter = '''runner.on("fail", async function (test, error) {
    console.log("fail", test, error)

    failed++;
    let indentStr = indent();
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

if old_reporter in content:
    content = content.replace(old_reporter, new_reporter, 1)
    print('Patched Reporter')
else:
    print('Reporter pattern not found')

# 2) Patch TestHttpReporter.onData case "fail" to guard against missing
#    error properties.
old_server = '''case "fail": {
    logger.fail(styleText("red", `${data.title}, ${data?.error?.message}`), logger_option);
    let expected = data.error.expected;
    let received = data.error.actual;
    function formatOutput(obj, indent) {
      const lines = JSON.stringify(obj, null, 2).split("\\n");
      return `${lines[0]}\\n${lines.slice(1).map((line) => "  ".repeat(indent) + line).join("\\n")}`;
    }
    if (expected && typeof expected === "object") expected = formatOutput(expected, data.indents + 1);
    if (received && typeof received === "object") received = formatOutput(received, data.indents + 1);
    logger.log(`Expected: ${styleText("green", String(expected))}`, { space: data.indents + .5 });
    logger.log(`Received: ${styleText("red", String(received))}`, { space: data.indents + .5 });
    break;
  }'''

new_server = '''case "fail": {
    const errorData = data.error || {};
    const message = errorData.message || String(data.title);
    logger.fail(styleText("red", `${data.title}, ${message}`), logger_option);
    let expected = errorData.expected;
    let received = errorData.actual;
    function formatOutput(obj, indent) {
      const lines = JSON.stringify(obj, null, 2).split("\\n");
      return `${lines[0]}\\n${lines.slice(1).map((line) => "  ".repeat(indent) + line).join("\\n")}`;
    }
    if (expected && typeof expected === "object") expected = formatOutput(expected, data.indents + 1);
    if (received && typeof received === "object") received = formatOutput(received, data.indents + 1);
    logger.log(`Expected: ${styleText("green", String(expected))}`, { space: data.indents + .5 });
    logger.log(`Received: ${styleText("red", String(received))}`, { space: data.indents + .5 });
    break;
  }'''

if old_server in content:
    content = content.replace(old_server, new_server, 1)
    print('Patched TestHttpReporter')
else:
    print('Server pattern not found')

with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'w', encoding='utf-8') as f:
    f.write(content)
