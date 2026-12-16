# @origincloud/kubernetes

The client of Origin Cloud's kubernetes service: managed Kubernetes: clusters
whose control plane Origin runs and keeps highly available, with worker nodes of
your own. Part of the [Origin Cloud SDK for
TypeScript](https://github.com/origincloudhq/sdk-typescript), generated from the
API definitions in [origincloudhq/api](https://github.com/origincloudhq/api).

```ts
import { Client } from "@origincloud/core";
import { ClusterClient } from "@origincloud/kubernetes/v1beta1";

const clusters = new ClusterClient(new Client());
```

| Import | API |
|---|---|
| `@origincloud/kubernetes/v1beta1` | Managed Kubernetes: clusters whose control plane Origin runs and keeps highly available, with worker nodes of your own |
| `@origincloud/kubernetes/longrunning/v1beta1` | Kubernetes operations, for resuming one by name |

`v1beta1` is a preview version and may change in incompatible ways, like the API
itself. See the [repository's
README](https://github.com/origincloudhq/sdk-typescript#readme) for credentials
and behaviour.

Apache License 2.0.
