with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

# The file stores the fail handler as a single-line JS string with literal
# backslash-n escapes. Match that exact form.
old = '''    let indentStr = indent();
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
      "\\n\\n";'''

new = '''    let indentStr = indent();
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
      "\\n\\n";'''

print('Searching for old pattern...')
idx = content.find(old)
if idx >= 0:
    print('Found at index', idx)
    content = content[:idx] + new + content[idx+len(old):]
    print('Replaced successfully')
else:
    print('Pattern not found')
    # Debug: show what error.message looks like in the file
    idx = content.find('error.message')
    if idx >= 0:
        print('Found error.message at', idx)
        print('Context:', repr(content[idx-100:idx+200]))

with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'w', encoding='utf-8') as f:
    f.write(content)
