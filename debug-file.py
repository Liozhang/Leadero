with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

idx = content.find('error: {')
if idx >= 0:
    snippet = content[idx:idx+100]
    print('Raw snippet:', repr(snippet))
    print('Backslash char count:', snippet.count('\\'))
    print('Newline char count:', snippet.count('\n'))
    print('Contains backslash-n sequence:', '\\n' in snippet)
