#!/bin/bash
# Launch Claude Code from source
export NODE_ENV=production
exec bun run "$(dirname "$0")/src/entrypoints/cli.tsx" "$@"
