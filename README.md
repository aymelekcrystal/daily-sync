# daily-sync

Private personal automation. Engine (`engine/`, generic) and profile (`profile/`, personal) are kept apart.

    npm ci --ignore-scripts
    npm run check          # typecheck + lint + unit tests
    npx tsx engine/run.ts pick --dry-run
