# @origincloud/objectstorage

The client of Origin Cloud's objectstorage service: buckets: the containers of
S3-compatible object storage, which S3 clients address by the bucket's name
alone. Part of the [Origin Cloud SDK for
TypeScript](https://github.com/origincloudhq/sdk-typescript), generated from the
API definitions in [origincloudhq/api](https://github.com/origincloudhq/api).

```ts
import { Client } from "@origincloud/core";
import { ObjectStorageClient } from "@origincloud/objectstorage/v1beta1";

const objectStorages = new ObjectStorageClient(new Client());
```

| Import | API |
|---|---|
| `@origincloud/objectstorage/v1beta1` | Buckets: the containers of S3-compatible object storage, which S3 clients address by the bucket's name alone |

`v1beta1` is a preview version and may change in incompatible ways, like the API
itself. See the [repository's
README](https://github.com/origincloudhq/sdk-typescript#readme) for credentials
and behaviour.

Apache License 2.0.
