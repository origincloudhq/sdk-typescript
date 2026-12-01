#!/usr/bin/env bash
# Type-checks a program that uses the packed packages the way a customer's
# does: in a project of its own, with the current TypeScript and its default
# options, which load no `@types/*` package the program doesn't name.
# Run after `npm run build`.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "${work}"' EXIT

for package in core pvs; do
  (cd "${root}/packages/${package}" && npm pack --silent --pack-destination "${work}" >/dev/null)
done

cd "${work}"
npm init -y >/dev/null
npm install --silent --no-audit --no-fund ./*.tgz
npm install --silent --no-audit --no-fund -D typescript@latest @types/node
cat > main.ts <<'TS'
import { Client } from "@origincloud/core";
import { VolumeClient } from "@origincloud/pvs/v1beta1";

new VolumeClient(new Client());
TS
echo "TypeScript $(npx tsc -v)"
npx tsc --noEmit --strict --module nodenext --moduleResolution nodenext main.ts
