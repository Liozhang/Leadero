with open('D:/github_code/leadero/node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    text = f.read()

start = text.find('runner.on(\\"fail\\"')
print('start:', start)
snippet = text[start:start+900]
end_rel = snippet.find('  });')
print('end_rel:', end_rel)
end_abs = start + end_rel + len('  });')
print('end_abs:', end_abs)
print('block:', repr(text[start:end_abs]))
