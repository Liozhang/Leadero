with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

# Find mocha_setup_default
idx = content.find('var mocha_setup_default = "')
if idx < 0:
    print('mocha_setup_default not found')
    exit(1)

# Find the fail handler within the string
fail_marker = 'runner.on("fail", async function (test, error) {\\n    console.log("fail", test, error)\\n\\n    failed++;\\n    let indentStr = indent();'
fail_idx = content.find(fail_marker, idx)
if fail_idx < 0:
    print('fail marker not found')
    exit(1)

print('Found fail marker at index', fail_idx)

# Find the end of the fail handler (before runner.on("end"))
end_marker = 'runner.on("end"'
end_idx = content.find(end_marker, fail_idx)
if end_idx < 0:
    print('end marker not found')
    exit(1)

print('Found end marker at index', end_idx)

# Show the current fail handler
old_block = content[fail_idx:end_idx]
print('Current fail handler:')
print(old_block[:500])
print('...')

# Build the new fail handler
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

print('\\nNew fail handler:')
print(new_block[:500])

# Replace
content = content[:fail_idx] + new_block + content[end_idx:]

with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'w', encoding='utf-8') as f:
    f.write(content)

print('\\nPatched successfully')
