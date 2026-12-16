import assert from "node:assert/strict";
import { test } from "node:test";

import { Client, accessToken } from "@origincloud/core";
import { ClusterClient } from "@origincloud/kubernetes/v1beta1";

test("getCluster gets a resource by its name from kubernetes.origincloudapis.eu", async () => {
  const urls: string[] = [];
  const client = new Client({
    credentials: accessToken("t"),
    fetch: async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ name: "projects/x/regions/x/clusters/x" }), {
        headers: { "content-type": "application/json" },
      });
    },
  });

  const got = await new ClusterClient(client).getCluster({ name: "projects/x/regions/x/clusters/x" });
  assert.deepEqual(urls, ["https://kubernetes.origincloudapis.eu/v1beta1/projects/x/regions/x/clusters/x"]);
  assert.equal(got.name, "projects/x/regions/x/clusters/x");
});

test("createCluster answers with a regional operation, and waiting on it returns the cluster", async () => {
  const region = "projects/p/regions/eu-central1";
  const cluster = `${region}/clusters/k8s-1`;
  const op = `${region}/operations/op-1`;
  const calls: { method: string; url: string; body: unknown }[] = [];
  const client = new Client({
    credentials: accessToken("t"),
    fetch: async (url, init) => {
      calls.push({ method: init?.method ?? "GET", url: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const answer =
        calls.length === 1
          ? { name: op }
          : {
              name: op,
              done: true,
              response: { "@type": "type.googleapis.com/origincloud.kubernetes.v1beta1.Cluster", name: cluster },
            };
      return new Response(JSON.stringify(answer), { headers: { "content-type": "application/json" } });
    },
  });

  const operation = await new ClusterClient(client).createCluster({ parent: region, cluster: {}, requestId: "given" });
  assert.equal(operation.name, op);
  const created = await operation.wait();
  assert.equal(created.name, cluster);

  assert.deepEqual(
    calls.map((c) => `${c.method} ${c.url}`),
    [
      `POST https://kubernetes.origincloudapis.eu/v1beta1/${region}/clusters?requestId=given`,
      `POST https://kubernetes.origincloudapis.eu/v1beta1/${op}:wait`,
    ],
  );
  assert.deepEqual(calls[1]?.body, { timeout: "60s" });
});
