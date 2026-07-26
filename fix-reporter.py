with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'r', encoding='utf-8') as f:
    content = f.read()

start = content.find('case "fail": {')
end = content.find('case "pending":')

if start == -1 or end == -1:
    print('Could not find markers')
    exit(1)

replacement = '''case "fail": {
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
			}
'''

content = content[:start] + replacement + content[end:]

with open('node_modules/zotero-plugin-scaffold/dist/shared/scaffold-src-CVBxl6Yv.mjs', 'w', encoding='utf-8') as f:
    f.write(content)

print('Fixed')
