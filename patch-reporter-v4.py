with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

# Add normalizedError declaration before const str = ...
# Match the exact text as it appears in the file (literal \\n escapes)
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

print('Searching for pattern...')
idx = content.find(old)
if idx >= 0:
    print('Found at index', idx)
    content = content[:idx] + new + content[idx+len(old):]
    print('Replaced successfully')
else:
    print('Pattern not found')
    # Try with actual newlines in the file
    old2 = '''    let indentStr = indent();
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
    idx2 = content.find(old2)
    if idx2 >= 0:
        print('Found with actual newlines at', idx2)
        content = content[:idx2] + new + content[idx2+len(old2):]
        print('Replaced with actual newlines')
    else:
        print('Neither pattern found')
        # Show what's around error.message
        idx3 = content.find('error.message')
        if idx3 >= 0:
            print('error.message context:', repr(content[idx3-100:idx3+200]))

with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'w', encoding='utf-8') as f:
    f.write(content)
