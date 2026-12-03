// A method with additional_bindings: the client generated from a fixture of
// IAM's GetRole and ListRoles, compiled and called against a local server.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { Client, OriginCloudError, accessToken } from "@origincloud/core";
import ts from "typescript";

import type { FileDescriptorSet, HttpRule, MethodDescriptor } from "./descriptors.js";
import { generate } from "./main.js";

const pkg = ".origincloud.iam.v1beta1";

const method = (name: string, outputType: string, rule: HttpRule): MethodDescriptor => ({
  name,
  inputType: `${pkg}.${name}Request`,
  outputType: `${pkg}.${outputType}`,
  options: { "[google.api.http]": rule },
});

const fixture = (...methods: MethodDescriptor[]): FileDescriptorSet => ({
  file: [
    {
      name: "origincloud/iam/v1beta1/role.proto",
      package: "origincloud.iam.v1beta1",
      options: {
        // The parents of a custom role, which a `parent` takes the names of.
        "[google.api.resource_definition]": [
          { type: "resourcemanager.origincloudapis.eu/Organization", pattern: ["organizations/{organization}"] },
          { type: "resourcemanager.origincloudapis.eu/Project", pattern: ["projects/{project}"] },
        ],
      },
      messageType: [
        {
          name: "Role",
          field: [{ name: "name", type: "TYPE_STRING" }],
          options: {
            "[google.api.resource]": {
              type: "iam.origincloudapis.eu/Role",
              pattern: ["roles/{role}", "organizations/{organization}/roles/{role}", "projects/{project}/roles/{role}"],
            },
          },
        },
        { name: "GetRoleRequest", field: [{ name: "name", type: "TYPE_STRING" }] },
        {
          name: "ListRolesRequest",
          field: [
            {
              name: "parent",
              type: "TYPE_STRING",
              options: { "[google.api.resource_reference]": { childType: "iam.origincloudapis.eu/Role" } },
            },
            { name: "page_size", jsonName: "pageSize", type: "TYPE_INT32" },
          ],
        },
        { name: "ListRolesResponse" },
        { name: "UpdateRoleRequest", field: [{ name: "role", type: "TYPE_MESSAGE", typeName: `${pkg}.Role` }] },
      ],
      service: [{ name: "RoleService", options: { "[google.api.default_host]": "iam.origincloudapis.eu" }, method: methods }],
    },
  ],
});

const getRole = method("GetRole", "Role", {
  get: "/v1beta1/{name=roles/*}",
  additionalBindings: [{ get: "/v1beta1/{name=organizations/*/roles/*}" }, { get: "/v1beta1/{name=projects/*/roles/*}" }],
});
const listRoles = method("ListRoles", "ListRolesResponse", {
  get: "/v1beta1/roles",
  additionalBindings: [{ get: "/v1beta1/{parent=organizations/*}/roles" }, { get: "/v1beta1/{parent=projects/*}/roles" }],
});
// Each binding with its own verb and body.
const updateRole = method("UpdateRole", "Role", {
  patch: "/v1beta1/{role.name=organizations/*/roles/*}",
  body: "role",
  additionalBindings: [{ post: "/v1beta1/{role.name=roles/*}:update", body: "*" }],
});

interface RoleClient {
  getRole(request: { name?: string }): Promise<unknown>;
  listRoles(request: { parent?: string; pageSize?: number }): Promise<unknown>;
  updateRole(request: { role?: { name?: string } }): Promise<unknown>;
}

// Beside this test, so that the generated module finds @origincloud/core.
const dir = mkdtempSync(join(dirname(fileURLToPath(import.meta.url)), "generated-"));
after(() => rmSync(dir, { recursive: true, force: true }));

/** A generated client of the fixture, and the requests it sends. */
async function client(): Promise<[RoleClient, string[]]> {
  const source = generate(fixture(getRole, listRoles, updateRole)).get("iam/src/v1beta1/role.ts")!;
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const module = join(dir, "role.mjs");
  mkdirSync(dir, { recursive: true });
  writeFileSync(module, outputText);
  const { RoleClient } = (await import(pathToFileURL(module).href)) as { RoleClient: new (c: Client) => RoleClient };
  const sent: string[] = [];
  const core = new Client({
    credentials: accessToken("t"),
    fetch: async (url, init) => {
      const { pathname, search } = new URL(String(url));
      sent.push([init?.method, pathname + search, init?.body].filter(Boolean).join(" "));
      return new Response("{}");
    },
  });
  return [new RoleClient(core), sent];
}

test("a request is sent with the binding its fields match", async () => {
  const [roles, sent] = await client();
  await roles.getRole({ name: "roles/viewer" });
  await roles.getRole({ name: "organizations/o1/roles/r1" });
  await roles.getRole({ name: "projects/p1/roles/r1" });
  await roles.getRole({ name: "//iam.origincloudapis.eu/projects/p1/roles/r1" });
  await roles.listRoles({});
  await roles.listRoles({ parent: "", pageSize: 5 });
  await roles.listRoles({ parent: "organizations/o1", pageSize: 5 });
  await roles.listRoles({ parent: "//resourcemanager.origincloudapis.eu/projects/p1" });
  await roles.updateRole({ role: { name: "organizations/o1/roles/r1" } });
  await roles.updateRole({ role: { name: "//iam.origincloudapis.eu/roles/viewer" } });
  assert.deepEqual(sent, [
    "GET /v1beta1/roles/viewer",
    "GET /v1beta1/organizations/o1/roles/r1",
    "GET /v1beta1/projects/p1/roles/r1",
    "GET /v1beta1/projects/p1/roles/r1",
    "GET /v1beta1/roles",
    "GET /v1beta1/roles?pageSize=5",
    "GET /v1beta1/organizations/o1/roles?pageSize=5",
    "GET /v1beta1/projects/p1/roles",
    'PATCH /v1beta1/organizations/o1/roles/r1 {"name":"organizations/o1/roles/r1"}',
    'POST /v1beta1/roles/viewer:update {"role":{"name":"roles/viewer"}}',
  ]);
});

test("a request no binding matches fails as an invalid argument, and isn't sent", async () => {
  const [roles, sent] = await client();
  const refused = (field: string, message: RegExp) => (err: unknown) => {
    assert.ok(err instanceof OriginCloudError);
    assert.equal(err.status, "INVALID_ARGUMENT");
    assert.deepEqual(err.fieldViolations.map((v) => v.field), [field]);
    assert.match(err.message, message);
    return true;
  };
  const names = /^name must have the form roles\/\* or organizations\/\*\/roles\/\* or projects\/\*\/roles\/\*, got /;
  for (const name of [undefined, "", "viewer", "folders/f1/roles/r1", "roles/..", "projects/p1/roles/"]) {
    await assert.rejects(roles.getRole(name === undefined ? {} : { name }), refused("name", names));
  }
  await assert.rejects(
    roles.listRoles({ parent: "folders/f1" }),
    refused("parent", /^parent must be empty or have the form organizations\/\* or projects\/\*, got "folders\/f1"$/),
  );
  await assert.rejects(roles.updateRole({}), refused("role.name", /^role\.name must have the form /));
  assert.deepEqual(sent, []);
});

test("nested additional_bindings are refused", () => {
  const nested = method("GetRole", "Role", {
    get: "/v1beta1/{name=roles/*}",
    additionalBindings: [{ get: "/v1beta1/{name=projects/*/roles/*}", additionalBindings: [{ get: "/v1beta1/roles" }] }],
  });
  assert.throws(() => generate(fixture(nested)), /RoleService\.GetRole: nested additional_bindings aren't allowed/);
});
