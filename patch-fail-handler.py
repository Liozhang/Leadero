with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

# Find mocha_setup_default
idx = content.find('var mocha_setup_default = "')
if idx < 0:
    print('mocha_setup_default not found')
    exit(1)

# Find the fail handler within mocha_setup_default
# We need to find the exact text as it exists in the file
search_start = idx

# Find the fail handler block
fail_marker = 'runner.on("fail", async function (test, error) {'
fail_idx = content.find(fail_marker, search_start)
if fail_idx < 0:
    print('fail handler not found')
    exit(1)

print('Found fail handler at index', fail_idx)

# Find the end of the fail handler (the closing `});`)
# We need to find the matching closing brace
# The fail handler ends with `  });` followed by `runner.on("end"`
end_idx = content.find('runner.on("end"', fail_idx)
if end_idx < 0:
    print('end handler not found')
    exit(1)

print('fail handler spans from', fail_idx, 'to', end_idx)
print('Current fail handler:')
print(repr(content[fail_idx:end_idx]))

# Now build the replacement
old_block = content[fail_idx:end_idx]

new_block = '''runner.on("fail", async function (test, error) {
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

  });
  runner.on("end'''

print('\\nNew block:')
print(repr(new_block))

if old_block in content:
    content = content.replace(old_block, new_block, 1)
    print('\\nReplaced successfully')
else:
    print('\\nOld block not found in content')
    # Try to find a shorter unique substring
    short_old = 'error.message +\\n\\n";\\n    dump(str);\\n\\n    await send({ type: "fail"'
    idx2 = content.find(short_old, fail_idx)
    if idx2 >= 0:
        print('Found short marker at', idx2)
        print('Context:', repr(content[idx2-50:idx2+300]))
    else:
        print('Short marker not found')

with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'w', encoding='utf-8') as f:
    f.write(content)
