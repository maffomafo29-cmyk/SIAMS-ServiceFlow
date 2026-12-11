#!/usr/bin/env python3
import json

# Update tsconfig to include api/index.ts
tsconfig = json.load(open('tsconfig.json'))
tsconfig['include'] = ['src', 'api/index.ts']
open('tsconfig.json', 'w').write(json.dumps(tsconfig, indent=2))
print('Updated tsconfig')

content = open('api/index.ts').read()
lines = content.split('\n')

# Find all lines that are just '}' (possibly with whitespace) and check if they're extra
# An extra '}' is one that closes a block that was already closed by a previous '}'
# We'll track brace depth and report when depth goes negative

depth = 0
extra_brace_lines = []
for i, line in enumerate(lines):
    # Count braces, ignoring those in strings and template literals
    # Simple approach: count { and } but skip those inside backtick template literals
    in_template = False
    for ch in line:
        if ch == '`' and not in_template:
            in_template = True
        elif ch == '`' and in_template:
            in_template = False
        elif not in_template:
            if ch == '{':
                depth += 1
            elif ch == '}':
                depth -= 1
                if depth < 0:
                    extra_brace_lines.append(i + 1)
                    depth = 0  # reset to continue checking

print(f'Extra brace lines: {extra_brace_lines}')
print(f'Final depth: {depth}')

# Remove extra brace lines (in reverse order)
for line_num in sorted(extra_brace_lines, reverse=True):
    idx = line_num - 1
    print(f'Removing extra brace at line {line_num}: {lines[idx].strip()}')
    del lines[idx]

content = '\n'.join(lines)
open('api/index.ts', 'w').write(content)
print('Done removing extra braces')
