import assert from "node:assert/strict";
import { test } from "node:test";

import { Client, accessToken } from "@origincloud/core";
import { ObjectStorageClient } from "@origincloud/objectstorage/v1beta1";

test("getBucket gets a resource by its name from objectstorage.origincloudapis.eu", async () => {
  const urls: string[] = [];
  const client = new Client({
    credentials: accessToken("t"),
    fetch: async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ name: "projects/x/regions/x/buckets/x" }), {
        headers: { "content-type": "application/json" },
      });
    },
  });

  const got = await new ObjectStorageClient(client).getBucket({ name: "projects/x/regions/x/buckets/x" });
  assert.deepEqual(urls, ["https://objectstorage.origincloudapis.eu/v1beta1/projects/x/regions/x/buckets/x"]);
  assert.equal(got.name, "projects/x/regions/x/buckets/x");
});
