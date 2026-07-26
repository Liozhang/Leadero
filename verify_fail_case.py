with open('D:/github_code/leadero/node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    text = f.read()

start = text.find('case \"fail\": {')
print('case fail start:', start)
snippet = text[start:start+600]
end_rel = snippet.find('    break;\n')
print('end_rel:', end_rel)
end_abs = start + end_rel + len('    break;\n')
print('end_abs:', end_abs)
print('block repr:')
print(repr(text[start:end_abs]))
