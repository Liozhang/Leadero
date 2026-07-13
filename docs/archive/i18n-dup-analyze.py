import re, codecs, sys

zh = {}; tw = {}; en = {}
for lang, d, path in [('en', en, 'addon/locale/en-US/addon.ftl'),
                     ('zh', zh, 'addon/locale/zh-CN/addon.ftl'),
                     ('tw', tw, 'addon/locale/zh-TW/addon.ftl')]:
    for line in codecs.open(path, 'r', 'utf-8'):
        m = re.match(r'^([a-z][a-z0-9-]*) = (.*)$', line.rstrip('\n'))
        if m:
            d[m.group(1)] = m.group(2).strip()

# Build groups from dup-groups.txt
groups = []; cur = None
for line in codecs.open('tmp/dup-groups.txt', 'r', 'utf-8'):
    line = line.rstrip('\n')
    m = re.match(r'^\[(\d+)\] (.*)$', line)
    if m:
        if cur: groups.append(cur)
        cur = {'en_text': m.group(2), 'keys': []}
    elif line.startswith('    '):
        cur['keys'].append(line[4:])
if cur: groups.append(cur)

safe = []; unsafe = []
for g in groups:
    zh_vals = set(zh.get(k, '\x00MISSING') for k in g['keys'])
    tw_vals = set(tw.get(k, '\x00MISSING') for k in g['keys'])
    ok = (len(zh_vals) == 1 and len(tw_vals) == 1
          and '\x00MISSING' not in zh_vals and '\x00MISSING' not in tw_vals)
    (safe if ok else unsafe).append(g)

out = codecs.open('tmp/i18n-dup-report.md', 'w', 'utf-8')
w = out.write
w('# i18n 重复 key 分析报告\n\n')
w('## SAFE (en/zh-CN/zh-TW 三语全一致 → 可安全合并)\n\n')
w('组数: %d | 涉及 key 数: %d | 可减少 key 数: %d\n\n'
  % (len(safe), sum(len(g['keys']) for g in safe),
     sum(len(g['keys']) - 1 for g in safe)))
for g in safe:
    w('**[%d] %s**\n' % (len(g['keys']), g['en_text']))
    for k in g['keys']:
        w('- `%s`\n' % k)
    w('\n')

w('## UNSAFE (英文相同但中文/繁体不同 → 不可合并)\n\n')
w('组数: %d\n\n' % len(unsafe))
for g in unsafe:
    w('**%s**\n\n' % g['en_text'])
    w('| key | zh-CN | zh-TW |\n|---|---|---|\n')
    for k in g['keys']:
        w('| `%s` | %s | %s |\n' % (k, zh.get(k, '?'), tw.get(k, '?')))
    w('\n')
out.close()
print('done')
