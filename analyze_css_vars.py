import re

# Extract all defined variables from #leadero-chat block
defined_vars = set([
    '--l-bg-primary', '--l-bg-secondary', '--l-bg-tertiary', '--l-bg-sidebar',
    '--l-text-primary', '--l-text-secondary', '--l-text-muted', '--l-border',
    '--l-border-light', '--l-accent', '--l-accent-hover', '--l-error',
    '--l-success', '--l-warning', '--l-overlay', '--l-mix-quarternary',
    '--material-sidepane', '--material-mix-quarternary', '--fill-primary',
    '--fill-secondary', '--fill-tertiary', '--fill-quaternary', '--fill-quinary',
    '--fill-senary', '--accent-blue10', '--accent-red10',
    '--tag-blue-primary', '--tag-blue-secondary', '--tag-blue-tertiary',
    '--tag-blue-quarternary', '--tag-blue-quinary', '--tag-blue-senary',
    '--tag-red-primary', '--tag-red-secondary', '--tag-red-tertiary',
    '--tag-red-quarternary', '--tag-green-primary', '--tag-green-secondary',
    '--tag-green-tertiary', '--tag-green-quinary', '--tag-orange-primary',
    '--tag-orange-secondary', '--tag-orange-tertiary', '--tag-orange-quinary',
    '--tag-yellow-primary', '--tag-yellow-secondary', '--tag-yellow-quinary',
    '--tag-purple-primary', '--tag-purple-secondary', '--tag-purple-quinary',
    '--space-xs', '--space-sm', '--space-md', '--space-lg', '--space-xl',
    '--space-2xl', '--font-sans', '--font-mono', '--text-xs', '--text-sm',
    '--text-base', '--text-lg', '--radius-sm', '--radius-md', '--radius-lg',
    '--radius-xl', '--shadow-sm', '--shadow-md', '--shadow-lg', '--shadow-md-top',
    '--transition-fast', '--transition-normal'
])

# Extract all var() usages from the file
with open('addon/content/chat/react/leadero.css', 'r') as f:
    content = f.read()

# Find all var() usages
var_pattern = r'var\(--([^)]+)\)'
all_usages = re.findall(var_pattern, content)

# Convert to set to get unique variables
all_vars = set(all_usages)

# Find missing variables (used but not defined)
missing_vars = all_vars - defined_vars

# Sort the results
missing_vars = sorted(missing_vars)

# Print results
print("Missing CSS custom properties (used but not defined in #leadero-chat block):")
if missing_vars:
    for var in missing_vars:
        print(f"  {var}")
else:
    print("  No missing variables found")
    
print(f"\nTotal defined variables: {len(defined_vars)}")
print(f"Total unique variables used: {len(all_vars)}")
print(f"Missing variables: {len(missing_vars)}")

# Print some additional context for critical variables that are commonly missing
critical_patterns = ['--l-red', '--l-green', '--material-', '--color-']
context_vars = [v for v in missing_vars if any(pattern in v for pattern in critical_patterns)]
if context_vars:
    print(f"\nCritical missing variables that might affect Zotero integration:")
    for var in context_vars:
        print(f"  {var}")
