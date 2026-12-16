# Origin Cloud SDK for TypeScript

The TypeScript client for Origin Cloud's REST APIs, for Node and for
browsers. Its service packages are generated from the API definitions in
[origincloudhq/api](https://github.com/origincloudhq/api); `@origincloud/core`
is what they share: credentials, endpoints, retries, errors, long-running
operations and read-your-writes.

```sh
npm install @origincloud/core @origincloud/pvs
```

`@origincloud/core` is a peer dependency of every service package, so that
an application has one copy of it, which its errors and operations all come
from: install it next to them.

| Package | Import | API |
|---|---|---|
| `@origincloud/core` | `@origincloud/core` | The client every service package uses |
| `@origincloud/pvs` | `@origincloud/pvs/v1beta1` | Persistent volumes: volumes, snapshots, storage classes |
| | `@origincloud/pvs/longrunning/v1beta1` | PVS operations, for resuming one by name |
| `@origincloud/location` | `@origincloud/location/v1beta1` | Regions and zones, and the services each zone offers |
| `@origincloud/compute` | `@origincloud/compute/v1beta1` | Instances, images, key pairs, volume attachments and the instance catalog |
| | `@origincloud/compute/longrunning/v1beta1` | Compute operations, for resuming one by name |
| `@origincloud/network` | `@origincloud/network/v1beta1` | VPCs, subnets, routing, gateways, floating IPs, network interfaces, security groups, ACLs and DNS policies |
| | `@origincloud/network/longrunning/v1beta1` | Network operations, for resuming one by name |
| `@origincloud/resourcemanager` | `@origincloud/resourcemanager/v1beta1` | Organizations, projects and their quotas |
| `@origincloud/iam` | `@origincloud/iam/v1beta1` | Users, service accounts, roles, role bindings, permissions and the audit log |
| `@origincloud/billing` | `@origincloud/billing/v1beta1` | Billing accounts and the projects they pay for, payment methods, cost and usage, spend limits and the price list |
| `@origincloud/observability` | `@origincloud/observability/v1beta1` | The metrics the platform collects for a project's compute instances, volumes and network interfaces |
| `@origincloud/support` | `@origincloud/support/v1beta1` | Support cases, each a conversation between an organization and Origin Cloud support about a question or a problem |
| `@origincloud/dns` | `@origincloud/dns/v1beta1` | Hosted zones, their record sets, and private zones' VPC attachments |
| `@origincloud/sts` | `@origincloud/sts/v1beta1` | The security token service: it turns a token from an identity provider outside Origin Cloud, such as a CI job's OIDC token, into the access token of a WORKLOAD service account that trusts it through a federated credential |
| `@origincloud/kms` | `@origincloud/kms/v1beta1` | Grants: permission for one platform host to use one key for one operation and one encryption context, for at most an hour at a time |
| `@origincloud/secretmanager` | `@origincloud/secretmanager/v1beta1` | Secrets: small confidential values, such as a database password, an API key or a TLS private key, kept encrypted and versioned by the platform and read by the people and workloads you allow |
| `@origincloud/objectstorage` | `@origincloud/objectstorage/v1beta1` | Buckets: the containers of S3-compatible object storage, which S3 clients address by the bucket's name alone |
| `@origincloud/kubernetes` | `@origincloud/kubernetes/v1beta1` | Managed Kubernetes: clusters whose control plane Origin runs and keeps highly available, with worker nodes of your own |
| | `@origincloud/kubernetes/longrunning/v1beta1` | Kubernetes operations, for resuming one by name |

The packages are ES modules with type declarations, depend on nothing but
each other, and send their requests with the platform's `fetch`. They need
Node 20 or later, or a current browser.

## Example

```ts
import { Client } from "@origincloud/core";
import { VolumeClient } from "@origincloud/pvs/v1beta1";

const client = new Client();
const volumes = new VolumeClient(client);

let volume = await (
  await volumes.createVolume({
    parent: "projects/my-project-123/zones/eu-central1-az1",
    volume: { sizeGib: 10 },
  })
).wait();

volume = await (
  await volumes.updateVolume({
    volume: { name: volume.name, sizeGib: 20 },
    updateMask: "sizeGib",
  })
).wait();
console.log(`${volume.name} has ${volume.sizeGib} GiB`);

await (await volumes.deleteVolume({ name: volume.name })).wait();
```

Messages are plain objects in their JSON form, as the API sends them:
fields have their camelCase names, enums are their value names (such as
`"AVAILABLE"`, also available as `Volume_State.AVAILABLE`), 64-bit
integers, timestamps and durations are strings, and a field mask is a
comma-separated list of camelCase paths (`"sizeGib,tags"`). A date is a
`CalendarDate`, `{ year, month, day }`. A field at its default value may be
absent from a response: `volume.sizeGib ?? 0`.

## Credentials

### Node

`new Client()` takes the first of:

1. `ORIGINCLOUD_ACCESS_TOKEN`: an access token, sent as it is.
2. `ORIGINCLOUD_CREDENTIALS_FILE`: the path of an `EXTERNAL` service account
   key's credentials file, for software that has no OIDC token of its own to
   federate (step 3). The SDK signs an ES256 assertion with the key
   (RFC 7523) and exchanges it at the STS the file names for the account's
   access token, again a minute before that token expires. A file named here
   that can't be read or isn't a key's is an error, and the steps below
   aren't tried.
3. A CI job's OIDC token, exchanged at the security token service
   (`https://sts.origincloudapis.eu`, or `ORIGINCLOUD_STS_ENDPOINT`) for the
   access tokens of the workload service account whose federated credential
   trusts it: no secret is stored. The token is read from the file
   `ORIGINCLOUD_OIDC_TOKEN_FILE` names (any CI provider, or a Kubernetes
   projected token), or else taken from `ORIGINCLOUD_OIDC_TOKEN`, which holds
   the token itself, or else an HCP Terraform run's workload identity token,
   `TFC_WORKLOAD_IDENTITY_TOKEN` (for a workspace whose
   `TFC_WORKLOAD_IDENTITY_AUDIENCE` is `https://sts.origincloudapis.eu`), or
   `TFC_WORKLOAD_IDENTITY_TOKEN_<TAG>` when
   `ORIGINCLOUD_TFC_WORKLOAD_IDENTITY_TAG` names the tag of a tagged audience
   (the tagged variable is the only one read then; empty or unset, the call
   rejects naming it), or else, in GitHub Actions, requested from GitHub, which
   the workflow allows with `permissions: id-token: write`; its audience is
   `https://sts.origincloudapis.eu`, or `ORIGINCLOUD_OIDC_AUDIENCE`. A fresh
   job token is exchanged a minute before each access token expires. A job
   token found is the credential: when its exchange fails, the call rejects
   with why, and the steps below aren't tried. `ORIGINCLOUD_OIDC_DISABLED=true`
   leaves this step out, such as on a self-hosted runner that should use its
   instance's service account.

   In GitLab CI, `id_tokens` sets the variable, and the job needs no script:

   ```yaml
   deploy:
     id_tokens:
       ORIGINCLOUD_OIDC_TOKEN:
         aud: https://sts.origincloudapis.eu
   ```

   A token in a variable, this or HCP Terraform's, can't be renewed: each
   access token is exchanged for the same job token, which works until that token expires; the call
   then rejects saying so. A job that outlasts its token asks the CI provider
   for a longer-lived one, or names a file the provider rotates in
   `ORIGINCLOUD_OIDC_TOKEN_FILE`.
4. The session the `origin` CLI stored at its last login (`origin id login`),
   renewed in memory when it expires; the CLI's file is never written.
5. The instance's metadata service, at `http://169.254.169.254` or
   `ORIGINCLOUD_METADATA_ENDPOINT`: on an instance that runs as a service
   account, that account's access tokens, replaced a minute before they
   expire. Nothing is asked until the first call, which rejects with
   `NoCredentialsError` within about two seconds where no metadata service
   answers, or where another cloud's answers instead; a 503 is tried again
   twice. `ORIGINCLOUD_METADATA_DISABLED=true`
   leaves this step out, and `new Client()` then throws when none of the
   others is found.

`credentials` sets them explicitly instead:

```ts
import { Client, credentialsFile } from "@origincloud/core";

const client = new Client({ credentials: credentialsFile("/etc/myapp/origincloud-key.json") });
```

#### A service account key's credentials file

Creating a key for an `EXTERNAL` service account, in the console or with the
API, returns its private key once, as a credentials file (`credentialsFile`
in the response); no API returns it again. Save it as it is, readable only by the software that uses
it, or keep it in your secret manager:

```sh
(umask 077; curl -s -X POST \
  "https://iam.origincloudapis.eu/v1beta1/organizations/<org-id>/serviceAccounts/<service-account-id>/keys" \
  -H "Authorization: Bearer $(origin id token --raw)" \
  -H "Content-Type: application/json" -d '{}' \
  | jq -r .credentialsFile > origincloud-key.json)
export ORIGINCLOUD_CREDENTIALS_FILE="$PWD/origincloud-key.json"
```

```json
{
  "type": "service_account_key",
  "name": "//iam.origincloudapis.eu/organizations/<org-id>/serviceAccounts/<service-account-id>/keys/<key-id>",
  "service_account": "//iam.origincloudapis.eu/organizations/<org-id>/serviceAccounts/<service-account-id>",
  "algorithm": "ES256",
  "private_key": "-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n",
  "sts_endpoint": "https://sts.origincloudapis.eu"
}
```

`ServiceAccountKeyCredentials.fromJSON(json)` takes the file's content
instead, such as from a secret manager. The credentials never print the
private key, and their errors never quote the file. A key is the last
resort: a CI job federates its own OIDC token (step 3), and an instance runs
as its service account (step 5), with no key to keep.

`githubActions()`, `oidcTokenFile(path)`, `oidcToken(token)` and
`federated(getToken)` exchange a CI job's token the same way, from GitHub
Actions, a file, a token given as it is, or any function that returns a
fresh one.

#### Impersonating a service account

A person can act as a service account, with that account's roles alone,
such as to run a deployment script with a deploy account's narrow rights.
The client takes the token its credentials give (whichever of the steps
above found them, which must give a person's token, such as the
`origin id login` session: the STS refuses a service account's or a
workload's) and exchanges it
at the STS (`https://sts.origincloudapis.eu`, or `ORIGINCLOUD_STS_ENDPOINT`)
for the account's token, which every call is then sent with. The audit log
names the account as the principal and the person as the actor.

```ts
import { Client } from "@origincloud/core";

const client = new Client({
  impersonateServiceAccount: "//iam.origincloudapis.eu/organizations/<org-id>/serviceAccounts/<service-account-id>",
});
```

or, for every client the process creates:

```sh
export ORIGINCLOUD_IMPERSONATE_SERVICE_ACCOUNT="//iam.origincloudapis.eu/organizations/<org-id>/serviceAccounts/<service-account-id>"
```

- The account is named by its full name; anything else is refused when the
  client is created. The option overrides the variable, and an empty option
  turns impersonation off. The variable applies to credentials passed as
  `credentials` too.
- The caller must be a person holding
  `roles/iam.service-account-token-creator` on the account,
  its project or its organization, and the account must be active.
- The account's token lives five minutes at most. It is renewed a minute
  before it expires, from the caller's current token, and concurrent calls
  share one renewal. A 503 from the STS is tried again twice.
- A refused exchange rejects the call with an error naming the account. The
  call is never sent with the caller's own token instead.
- `impersonate(credentials, serviceAccount)` (`ImpersonatedCredentials`)
  wraps any credentials explicitly. Node only.

### Browser

A web application passes the access token of the user's session: any
function that returns the current token, such as an OIDC client's
access-token getter. It is asked before every call, so a renewed token is
picked up without creating a new client.

```ts
import { Client } from "@origincloud/core";
import { VolumeClient } from "@origincloud/pvs/v1beta1";

const client = new Client({ credentials: () => session.getAccessToken() });
const volumes = new VolumeClient(client);

for await (const volume of volumes.allVolumes({ parent: zone })) {
  console.log(volume.name, volume.state);
}
```

Bundlers pick the browser build through the `browser` export condition. It
reads no environment and no files and imports nothing of Node's, so a client
created without `credentials` there throws. The Node build is selected by
the `node` condition; `@origincloud/core/browser` and `@origincloud/core/node`
name either one explicitly.

### Node with TypeScript's `bundler` module resolution

TypeScript resolving modules as a bundler (`"moduleResolution": "bundler"`)
doesn't apply the `node` condition, so `@origincloud/core` gives it the
browser build's types, which lack the Node-only exports. A Node program
compiled that way imports those from `@origincloud/core/node`:

```ts
import { Client, defaultCredentials } from "@origincloud/core/node";
```

That entry point has everything `@origincloud/core` has, and also
`defaultCredentials`, `cliSession`, `CLISessionCredentials`,
`instanceMetadata`, `InstanceMetadataCredentials`, `METADATA_ENDPOINT`,
`impersonate`, `ImpersonatedCredentials` and `NoCredentialsError`.

## Behaviour

- **Endpoints.** Every service answers at `{service}.origincloudapis.eu`,
  which serves every resource wherever it lives. The `region` option, or
  `ORIGINCLOUD_REGION` in Node, picks a region's front door instead,
  `{service}.{region}.origincloudapis.eu`, for the services that have one.
  `endpoint` sends every call to one base URL, such as a test server's.
- **Names.** A resource's `name` is its relative name; its full resource
  name, `//{service}.origincloudapis.eu/{name}`, is what references carry.
  `FullName.parse` parses one (refusing a URN, a relative name, a regional
  or zonal host, a version), `FullName.fromRelative` builds one, and a
  `FullName` gives its `service`, `host`, `relative` name and `url()`;
  principals and roles are iam names (`principal()`, `role()`). A
  request's `name` or `parent` takes either form. A full name is checked
  against the type the field refers to: the client's own service for its
  own resources, the referenced type's service otherwise (a billing
  account's `parent` takes `//resourcemanager.origincloudapis.eu/organizations/o`).
  It is sent as its relative name, in the path and the body alike, and a
  full name on any other host is refused, with a `FullNameError`, before
  anything is sent.
- **Operations.** A create, update or delete returns an `Operation`; its
  `wait()` resolves to the resource once the change is complete, or rejects
  with the error the change failed with. `name`, `done` and `metadata`
  describe it meanwhile.
- **Retries.** A call answered as retryable (an error carrying `RetryInfo`,
  or a gateway's 502, 503 or 504 without an error body), or one that got no
  answer, is sent again with a growing delay, up to five attempts in all
  (`maxAttempts`), when sending it again is safe: a read, or a mutation with
  a request id. The client fills in an empty request id with a UUID, so a
  retried create never creates twice.
- **Read-your-writes.** The client keeps the consistency token each write
  answers with (the `Origin-Consistency-Token` header) and sends it with
  later calls, waiting on operations included, so a read right after a
  write, or after waiting on an operation, always sees it. `consistencyToken`
  reads and sets it, to hand it to another client.
- **Pages.** Each list method has an `all...` counterpart, an async iterator
  over every page.
- **Downloads.** A method that answers with a file rather than JSON, such as
  `downloadLegalDocumentVersion`, resolves to an `HttpBody`: the file's bytes
  (`data`, a `Uint8Array`) and its `contentType`, such as `application/pdf`.
  `new Blob([file.data], { type: file.contentType })` makes it a `Blob`. It is
  retried, and fails with an `OriginCloudError`, as any other call.
- **Errors.** A refused call rejects with an `OriginCloudError`: branch on
  its `reason`, the platform's error code. `metadata` names what the error
  is about, by key, such as `serviceAccount` on a `CONFLICT`, and is empty
  when the API names nothing. It also carries `httpStatus`, `status`,
  `message`, `requestId` and `fieldViolations`.
- **Cancelling.** Every method takes `{ signal }`, an `AbortSignal` that stops
  the call and its retries.

## Versions

A service's import path carries its API's version: `@origincloud/pvs/v1beta1`
is the preview version of the PVS API and may change in incompatible ways,
like the API itself.

## Contributing

Issues and pull requests are welcome. The service packages are generated from
the API definitions, so a change to what a service offers starts as an issue;
see [CONTRIBUTING.md](CONTRIBUTING.md) for how the SDK is built and checked.

## License

Apache License 2.0; see [LICENSE](LICENSE).
