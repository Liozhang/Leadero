with open('D:/github_code/leadero/node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    text = f.read()

# The mocha setup is inside a JS string literal, so quotes are escaped with backslashes
# In the file, we have runner.on(\"fail\", ...)
start_marker = 'runner.on(\\\"fail\\\"'
print(f"Searching for: {repr(start_marker)}")
idx = text.find(start_marker)
print(f"idx: {idx}")

if idx != -1:
    snippet = text[idx:idx+900]
    print("Snippet repr:")
    print(repr(snippet))
    # Find the end of the runner.on fail block
    end_idx = snippet.find('  });')
    if end_idx != -1:
        print(f"Block end relative index: {end_idx}")
        print("Full block repr:")
        print(repr(snippet[:end_idx+4]))
else:
    print("NOT FOUND")
    # Show what we got from the start search
    idx2 = text.find('runner.on')
    print(f"runner.on idx: {idx2}")
    print(repr(text[idx2:idx2+200]))
