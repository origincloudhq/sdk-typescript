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
